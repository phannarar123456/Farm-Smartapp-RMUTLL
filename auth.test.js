// รัน: node auth.test.js
const assert = require('assert'), Auth = require('./auth.js');
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), dump: () => [...m.values()].join() }; };
const MIN = 60e3, DAY = 864e5;
(async () => {
  for (const p of ['1234', '0000', '1111', '987654', '7890', '123', '1234567', '12a4', '']) assert(Auth.pinError(p), p);
  for (const p of ['2580', '1357', '12345'.replace('5', '9'), '112233']) assert.strictEqual(Auth.pinError(p), '', p);
  for (let i = 0; i < 500; i++) { const p = Auth.newPin(); assert(/^\d{6}$/.test(p) && !Auth.pinError(p)); }

  let t = 1e12; const disk = store(), tab = () => Auth.create(disk, store(), () => t), A = tab();
  assert(A.empty() && !A.current());
  assert(await A.setup({ name: 'ก', user: 'ab' }, '2580')); assert(await A.setup({ name: 'ก', user: 'admin' }, '1234'));
  assert.strictEqual(await A.setup({ name: 'หัวหน้า', user: 'admin' }, '2580'), '');
  assert(await A.setup({ name: 'แทรก', user: 'evil' }, '2580'), 'ตั้งผู้ดูแลซ้ำไม่ได้');
  assert.strictEqual(A.current().role, 'admin'); assert(!('hash' in A.current()));

  // สร้างบัญชีพร้อม PIN → เข้าได้เลย
  const pin = Auth.newPin(), som = { name: 'สมชาย', user: 'somchai', pos: 'คนเลี้ยง', role: 'keeper' };
  assert.match((await A.add(som, '1234')).error, /เรียง/); assert.strictEqual((await A.add(som, pin)).pin, pin);
  assert(/^\d{6}$/.test(pin)); assert(!disk.dump().includes(`"${pin}"`), 'ไม่เก็บ PIN เป็นข้อความธรรมดา');
  assert((await A.add({ name: 'ซ้ำ', user: 'SomChai' }, pin)).error);
  const id = A.list().find(u => u.user === 'somchai').id;
  A.logout();
  const B = tab();
  assert.strictEqual(await B.login('SOMCHAI', pin, false), ''); assert.strictEqual(B.current().user, 'somchai');
  assert.match(await B.changePin(pin, pin), /ซ้ำกับ/); assert.match(await B.changePin(pin, '4321'), /เรียง/);
  assert.strictEqual(await B.changePin(pin, '2468'), ''); assert(B.current());

  // ผู้ดูแลโคจัดการบัญชีไม่ได้
  assert.deepStrictEqual(B.list(), []); assert((await B.add({ name: 'x', user: 'xxx' }, '2580')).error); assert((await B.resetPin(id)).error); assert(B.update(id, { name: 'x', user: 'somchai', role: 'admin' }));

  // ไม่จดจำ: หลุดเมื่อไม่ใช้งาน 30 นาที หรือปิดเบราว์เซอร์
  t += 29 * MIN; assert(B.touch()); t += 29 * MIN; assert(B.current()); assert(!tab().current()); t += 2 * MIN; assert(!B.touch()); assert(!B.current());
  // จดจำ: 30 วันนับจากการใช้งานล่าสุด
  assert.strictEqual(await B.login('somchai', '2468', true), ''); t += 29 * DAY; assert(tab().touch()); t += 29 * DAY; assert(tab().current()); t += 2 * DAY; assert(!tab().current());

  // ผิด 5 ครั้ง → ล็อก 15 นาที แม้ PIN ถูก
  for (const left of [4, 3, 2, 1]) assert((await B.login('somchai', '9999', true)).includes(`เหลืออีก ${left} ครั้ง`));
  assert((await B.login('somchai', '9999', true)).includes('15 นาที')); assert((await B.login('somchai', '2468', true)).includes('ล็อก'));
  t += 15 * MIN; assert((await B.login('somchai', '9999', true)).includes('เหลืออีก 4')); assert.strictEqual(await B.login('somchai', '2468', true), '');
  assert((await B.login('nobody', '9999', true)).includes('เหลืออีก 4'), 'ชื่อที่ไม่มีได้ข้อความเหมือนกัน'); assert(B.current(), 'ล็อกอินผิดไม่ทำให้คนเดิมหลุด');
  // ยิงพร้อมกันก็ไม่เกินโควตา
  await Promise.all(Array.from({ length: 8 }, () => tab().login('somchai', '9999', true))); assert((await tab().login('somchai', '2468', true)).includes('ล็อก'));

  // ผู้ดูแลระบบ: ปลดล็อก ยกเลิกการจดจำ ปิดบัญชี รีเซ็ต PIN (คนละเครื่อง จึงใช้ session แยก)
  B.logout(); const C = tab(); assert.strictEqual(await C.login('admin', '2580', false), '');
  assert(C.list().find(u => u.id === id).locked); assert.strictEqual(C.unlock(id), '');
  const D = tab(); assert.strictEqual(await D.login('somchai', '2468', false), ''); assert.strictEqual(C.revoke(id), ''); assert(!D.current());
  assert.strictEqual(await D.login('somchai', '2468', false), ''); assert.strictEqual(C.setOff(id, true), ''); assert(!D.current()); assert.match(await D.login('somchai', '2468', false), /ปิดใช้งาน/);
  C.setOff(id, false); const r = await C.resetPin(id); assert.match(await D.login('somchai', '2468', false), /ไม่ถูกต้อง/); assert.strictEqual(await D.login('somchai', r.pin, false), ''); assert(D.current());
  const me = C.current().id; assert(C.setOff(me, true)); assert((await C.resetPin(me)).error); assert.strictEqual(C.update(me, { name: 'หัวหน้า', user: 'admin', role: 'keeper' }), ''); assert.strictEqual(C.current().role, 'admin');
  assert.match(await C.changePin('1111', '8642'), /PIN ปัจจุบัน/); assert.strictEqual(await C.changePin('2580', '8642'), ''); assert(C.current());
  console.log('auth: ผ่านทั้งหมด');
})().catch(e => { console.error(e); process.exit(1); });
