/* บัญชีผู้ใช้และการล็อกอิน ตาม "แนวทางการออกแบบระบบล็อกอิน"
   ต้นแบบนี้ไม่มีเซิร์ฟเวอร์ บัญชีจึงอยู่ในเบราว์เซอร์เครื่องนี้ และคนที่เปิดเครื่องมือนักพัฒนาได้จะข้ามการตรวจสิทธิ์ได้
   ระบบจริงต้องย้ายการตรวจ PIN การล็อกบัญชี และการตรวจสิทธิ์ไปไว้ที่เซิร์ฟเวอร์ */
const Auth = (() => {
  const KEY = 'dairy-feed-dss-auth-v1', SES = 'dairy-feed-dss-session-v1';
  const MAX = 5, LOCK = 15 * 60e3, IDLE = 30 * 60e3, KEEP = 30 * 864e5, ITER = 300000;
  const ROLES = { admin: 'ผู้ดูแลระบบ', keeper: 'ผู้ดูแลโค' };
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  const rand = n => hex(crypto.getRandomValues(new Uint8Array(n)));
  const okName = s => /^[a-z0-9]{3,20}$/i.test(s);

  function pinError(pin) {
    if (!/^\d{4,6}$/.test(pin)) return 'PIN ต้องเป็นตัวเลข 4–6 หลัก';
    const step = [...pin].slice(1).map((c, i) => (+c - +pin[i] + 10) % 10);
    return step.every(s => s === step[0]) && [0, 1, 9].includes(step[0]) ? 'ห้ามใช้เลขเรียงหรือเลขซ้ำ' : '';
  }
  function tempPin() {
    for (;;) {
      const n = crypto.getRandomValues(new Uint32Array(1))[0];
      const pin = String(n % 1e6).padStart(6, '0');
      if (n < 4294e6 && !pinError(pin)) return pin;
    }
  }
  async function derive(pin, salt) {
    const enc = new TextEncoder(), key = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveBits']);
    return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: ITER }, key, 256));
  }
  async function secret(pin) { const salt = rand(16); return { salt, hash: await derive(pin, salt) }; }

  // local, session: ที่เก็บแบบ Storage / now: นาฬิกา (เปลี่ยนได้ตอนทดสอบ)
  function create(local, session, now = Date.now) {
    const box = (store, key) => { // ถ้าเบราว์เซอร์ไม่ให้บันทึก ใช้หน่วยความจำแทน
      let mem = null, broken = !store;
      return {
        get() { if (!broken) try { return JSON.parse(store.getItem(key)); } catch { return null; } return mem; },
        set(v) { mem = v; if (!broken) try { if (v) store.setItem(key, JSON.stringify(v)); else store.removeItem(key); } catch { broken = true; } }
      };
    };
    const data = box(local, KEY), short = box(session, SES), long = box(local, SES);
    const read = () => { const a = data.get(); return a && Array.isArray(a.users) ? a : { users: [], miss: {} }; };
    const byName = (a, name) => a.users.find(u => u.user.toLowerCase() === name.toLowerCase());
    const missKey = name => '$' + name.toLowerCase().slice(0, 20);

    function find() {
      for (const [st, limit] of [[short, IDLE], [long, KEEP]]) {
        const s = st.get(); if (!s) continue;
        const u = read().users.find(x => x.id === s.uid);
        if (u && !u.off && u.epoch === s.epoch && now() - s.last <= limit) return { u, s, st };
        st.set(null);
      }
      return null;
    }
    const current = () => { const f = find(); return f ? f.u : null; };
    const boss = () => { const u = current(); return u && !u.first && u.role === 'admin' ? u : null; };
    function touch() { const f = find(); if (f && now() - f.s.last > 15e3) f.st.set({ ...f.s, last: now() }); return !!f; }
    function logout() { short.set(null); long.set(null); }
    function open(u, remember) { logout(); (remember ? long : short).set({ uid: u.id, epoch: u.epoch, last: now() }); }

    const lockLeft = (a, name) => { const m = a.miss[missKey(name)]; return m && m.until > now() ? Math.ceil((m.until - now()) / 60e3) : 0; };
    async function verify(name, pin) {
      let a = read(), u = byName(a, name), wait = lockLeft(a, name); if (wait) return { locked: wait };
      const hash = await derive(pin, u ? u.salt : 'ไม่มีบัญชีนี้'); // ชื่อที่ไม่มีอยู่ก็ใช้เวลาและนับครั้งเท่ากัน
      a = read(); u = byName(a, name); wait = lockLeft(a, name); if (wait) return { locked: wait };
      const k = missKey(name);
      if (u && u.hash === hash) { delete a.miss[k]; data.set(a); return { user: u }; }
      const n = (a.miss[k] && !a.miss[k].until ? a.miss[k].n : 0) + 1;
      a.miss[k] = n >= MAX ? { n, until: now() + LOCK } : { n };
      const stray = Object.keys(a.miss).filter(x => x !== k && !byName(a, x.slice(1))); if (stray.length > 50) delete a.miss[stray[0]];
      data.set(a);
      return n >= MAX ? { locked: LOCK / 60e3 } : { left: MAX - n };
    }
    const failText = r => r.locked ? `บัญชีถูกล็อกชั่วคราว กรุณาลองใหม่ใน ${r.locked} นาที` : `ชื่อผู้ใช้หรือ PIN ไม่ถูกต้อง (เหลืออีก ${r.left} ครั้ง)`;

    async function login(name, pin, remember) {
      const r = await verify(name.trim(), pin);
      if (!r.user) return failText(r);
      if (r.user.off) return 'บัญชีนี้ถูกปิดใช้งาน กรุณาติดต่อผู้ดูแลระบบ';
      open(r.user, remember); return '';
    }

    function profileError(a, d, id) {
      if (!d.name) return 'กรอกชื่อ-นามสกุล';
      if (!okName(d.user)) return 'ชื่อผู้ใช้ต้องเป็นภาษาอังกฤษหรือตัวเลข 3–20 ตัว';
      const same = byName(a, d.user); return same && same.id !== id ? `มีชื่อผู้ใช้ ${d.user} อยู่แล้ว` : '';
    }
    const clean = d => ({ name: d.name.trim().slice(0, 80), user: d.user.trim(), pos: (d.pos || '').trim().slice(0, 60), role: d.role === 'admin' ? 'admin' : 'keeper' });

    async function setup(d, pin) { // ผู้ดูแลระบบคนแรก ทำได้เฉพาะตอนยังไม่มีบัญชี
      const p = { ...clean(d), role: 'admin' }, err = profileError(read(), p) || pinError(pin); if (err) return err;
      const s = await secret(pin); if (read().users.length) return 'มีผู้ดูแลระบบอยู่แล้ว';
      const u = { id: rand(8), ...p, ...s, first: false, off: false, epoch: 1 };
      data.set({ users: [u], miss: {} }); open(u, true); return '';
    }
    async function changePin(old, pin) {
      const me = current(); if (!me) return 'กรุณาเข้าสู่ระบบใหม่';
      if (!me.first) { const r = await verify(me.user, old); if (!r.user) return r.locked ? failText(r) : `PIN ปัจจุบันไม่ถูกต้อง (เหลืออีก ${r.left} ครั้ง)`; }
      const err = pinError(pin); if (err) return err;
      if (await derive(pin, me.salt) === me.hash) return 'PIN ใหม่ต้องไม่ซ้ำกับ PIN เดิม';
      const s = await secret(pin), f = find(), a = read(), u = a.users.find(x => x.id === me.id);
      if (!f || !u || u.hash !== me.hash) return 'กรุณาเข้าสู่ระบบใหม่';
      Object.assign(u, s, { first: false, epoch: u.epoch + 1 }); data.set(a); open(u, f.st === long); return ''; // เครื่องอื่นต้องล็อกอินใหม่
    }

    /* ---------- เฉพาะผู้ดูแลระบบ ---------- */
    const DENY = 'เฉพาะผู้ดูแลระบบ';
    async function add(d) {
      const p = clean(d), err = boss() ? profileError(read(), p) : DENY; if (err) return { error: err };
      const pin = tempPin(), s = await secret(pin), a = read(), again = boss() ? profileError(a, p) : DENY; if (again) return { error: again };
      delete a.miss[missKey(p.user)];
      a.users.push({ id: rand(8), ...p, ...s, first: true, off: false, epoch: 1 }); data.set(a); return { pin };
    }
    function change(id, fn) { // แก้บัญชีหนึ่งบัญชี คืนข้อความผิดพลาดหรือค่าว่าง
      const me = boss(); if (!me) return DENY;
      const a = read(), u = a.users.find(x => x.id === id); if (!u) return 'ไม่พบบัญชี';
      const err = fn(u, a, me) || ''; if (!err) data.set(a); return err;
    }
    const update = (id, d) => change(id, (u, a, me) => {
      const p = clean(d); if (id === me.id) p.role = u.role; // กันระบบเหลือแต่คนที่จัดการบัญชีไม่ได้
      const err = profileError(a, p, id); if (err) return err;
      const k = missKey(u.user), k2 = missKey(p.user); if (k !== k2) { delete a.miss[k2]; if (a.miss[k]) { a.miss[k2] = a.miss[k]; delete a.miss[k]; } }
      Object.assign(u, p);
    });
    const setOff = (id, off) => change(id, (u, a, me) => { if (id === me.id) return 'ปิดบัญชีของตนเองไม่ได้'; u.off = off; u.epoch++; });
    const unlock = id => change(id, (u, a) => { delete a.miss[missKey(u.user)]; });
    const revoke = id => change(id, u => { u.epoch++; });
    async function resetPin(id) {
      const pin = tempPin(), s = await secret(pin);
      const error = change(id, (u, a, me) => { if (id === me.id) return 'ใช้ปุ่มเปลี่ยน PIN ในหน้าโปรไฟล์'; Object.assign(u, s, { first: true, epoch: u.epoch + 1 }); delete a.miss[missKey(u.user)]; });
      return error ? { error } : { pin };
    }
    const pub = (u, a) => ({ id: u.id, name: u.name, user: u.user, pos: u.pos, role: u.role, first: u.first, off: u.off, locked: lockLeft(a, u.user) });
    const list = () => { const a = read(); return boss() ? a.users.map(u => pub(u, a)) : []; };
    const nameOf = id => { const u = read().users.find(x => x.id === id); return u ? u.name : ''; };

    return { empty: () => !read().users.length, current: () => { const u = current(); return u && pub(u, read()); }, touch, login, logout, setup, changePin, add, update, setOff, unlock, revoke, resetPin, list, nameOf };
  }
  return { create, pinError, tempPin, ROLES, KEYS: [KEY, SES] };
})();
if (typeof module !== 'undefined') module.exports = Auth;
