{
const F = Feed, $ = id => document.getElementById(id);
const KEY = 'dairy-feed-dss-v1';
const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const fmt = (n, d = 2) => n.toLocaleString('th-TH-u-nu-latn', { minimumFractionDigits: d, maximumFractionDigits: d });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const month = () => new Date().getMonth();

function birthFor(age) { // อายุ (เดือน) → วันเกิด สำหรับโคตัวอย่าง
  const t = new Date(), whole = Math.floor(age), d = new Date(t.getFullYear(), t.getMonth() - whole, 1);
  d.setDate(Math.min(t.getDate(), new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  d.setDate(d.getDate() - Math.round((age - whole) * 30));
  return iso(d);
}
function ageOf(birth) {
  const [y, m, d] = birth.split('-').map(Number), t = new Date();
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  let a = (t.getFullYear() - y) * 12 + t.getMonth() + 1 - m, days = t.getDate() - Math.min(d, last);
  if (days < 0) { a--; days += 30; }
  return Math.max(0, a + Math.max(0, Math.min(days, 29)) / 30);
}

function sample() {
  const cows = [
    ['N-014', 'มะลิ', 52, 540, 'milking', 22, 3.8], ['N-009', 'ทองดี', 74, 565, 'milking', 17, 4.0], ['N-021', 'ดอกแก้ว', 41, 500, 'milking', 14, 4.1],
    ['N-017', 'น้ำผึ้ง', 47, 520, 'milking', 25, 3.6], ['N-005', 'บัวขาว', 88, 580, 'milking', 9, 4.3], ['N-011', 'จำปา', 66, 570, 'dry'],
    ['N-028', 'ฟ้าใส', 25, 430, 'pregnant'], ['N-030', 'ใบเตย', 23, 410, 'pregnant'], ['N-033', 'ข้าวหอม', 16, 310, 'open'],
    ['N-036', 'ชบา', 8, 180, 'open'], ['N-038', 'ถั่วแปบ', 4, 105, 'open'], ['N-040', 'น้ำนิ่ง', 1.5, 55, 'open']
  ].map(([tag, name, age, weight, status, milk = 0, fat = 0]) => ({ id: tag, tag, name, birth: birthFor(age), weight, status, milk, fat }));
  const towns = ['เมืองลำปาง', 'ห้างฉัตร', 'เกาะคา', 'แจ้ห่ม'], factor = [1, 0.95, 1.08, 1.03];
  const suppliers = F.INGREDIENTS.flatMap((g, i) => [0, 1, 2].map(k => {
    const s = (i + k) % 4;
    return { id: g.id + k, name: 'ร้านตัวอย่าง ' + 'กขคง'[s], district: towns[s], ing: g.id, price: Math.round(g.price * factor[s] * 100) / 100 };
  }));
  return { cows, suppliers, ings: F.INGREDIENTS.map(g => ({ ...g, months: g.months.slice() })), sel: 'N-014', log: [], prices: [], milkPrice: null, fed: {}, bag: newBag(), plan: 'ratio', strat: 'cheap', rough: 'silage', hStrat: 'cheap', hRough: 'silage' };
}

function newBag() { return { name: 'เบทาโกร 004 เอสเอ็ม', cp: 18, kg: 30, cost: '' }; }
const store = k => { try { return window[k]; } catch { return null; } }; // เบราว์เซอร์อาจปิดที่เก็บข้อมูล
let db, canSave = true;
try { db = JSON.parse(localStorage.getItem(KEY)); } catch { db = null; }
if (!db || !Array.isArray(db.cows) || !Array.isArray(db.ings) || !Array.isArray(db.suppliers)) db = sample();
if (!Array.isArray(db.log)) db.log = []; // ข้อมูลที่บันทึกก่อนมีหน้ารีดนม
if (!Array.isArray(db.prices)) db.prices = [];
if (!(db.milkPrice > 0)) db.milkPrice = null;
// วัตถุดิบที่ติ๊กในหน้าสูตร: roughs แบบปกติ lowRoughs แบบทุนต่ำ (null = ให้ระบบเลือกถูกสุด) noConc อาหารข้นที่ไม่ใช้
if (!Array.isArray(db.roughs) || !db.roughs.length) db.roughs = [db.rough || 'silage'];
if (!Array.isArray(db.lowRoughs)) db.lowRoughs = null;
if (!Array.isArray(db.noConc)) db.noConc = [];
if (![25, 50, 75].includes(db.grazePct)) db.grazePct = null; // หญ้าที่กินเองเป็น % ของอาหารหยาบ (null = ตามเดือน)
if (!db.fed || typeof db.fed !== 'object') db.fed = {}; // อาหารที่ให้จริงของโคแต่ละตัว { รหัสโค: { วัตถุดิบ: กก./วัน } }
// อาหารข้นสำเร็จรูป: cp โปรตีนข้างถุง % kg น้ำหนักต่อกระสอบ cost บาทต่อกระสอบ ค่าเริ่มต้นอ่านจากรูปกระสอบที่ผู้วิจัยส่งมา
if (!db.bag || typeof db.bag !== 'object') db.bag = newBag();
if (!('kg' in db.bag)) db.bag = db.bag.cp === 16 && !db.bag.price ? newBag() : { name: '', cp: db.bag.cp, kg: 30, cost: db.bag.price ? Math.round(db.bag.price * 3000) / 100 : '' };
if (db.concBy !== 'bag') db.concBy = 'mix'; // mix = ผสมเอง, bag = สำเร็จรูป
if (db.plan !== 'manual' && db.plan !== 'low') db.plan = 'ratio'; // ratio = หยาบ 60 : ข้น 40, manual = ตามน้ำนมจากคู่มือ, low = 60:40 แบบกินหญ้าเองและเสริมหยาบถูกสุด
// ประวัติราคา: หนึ่งค่าต่อวัตถุดิบต่อวัน เริ่มเก็บจากราคาปัจจุบัน
const pxOf = id => db.prices.filter(p => p.ing === id).sort((a, b) => a.d < b.d ? -1 : 1);
const pxStart = () => db.ings.forEach(g => { if (!db.prices.some(p => p.ing === g.id)) db.prices.push({ ing: g.id, d: iso(new Date()), price: g.price }); });
function setPrice(id, price, d = iso(new Date())) {
  const x = db.prices.find(p => p.ing === id && p.d === d);
  if (x) x.price = price; else db.prices.push({ ing: id, d, price });
  ing(id).price = pxOf(id).pop().price; // ราคาที่ใช้คำนวณคือวันล่าสุดเสมอ
}
pxStart();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { if (canSave) toast('เบราว์เซอร์ไม่ยอมให้บันทึก ข้อมูลจะหายเมื่อปิดหน้า'); canSave = false; }
}
let timer;
function toast(msg, undo) {
  clearTimeout(timer); $('toast').textContent = msg;
  if (undo) { const b = document.createElement('button'); b.textContent = 'เลิกทำ'; b.onclick = () => { undo(); $('toast').textContent = ''; }; $('toast').append(b); }
  timer = setTimeout(() => $('toast').textContent = '', undo ? 8000 : 3500);
}

const opts = (list, val) => list.map(o => `<option value="${esc(o.id)}"${o.id === val ? ' selected' : ''}>${esc(o.name)}</option>`).join('');
const rows = o => Object.entries(o).map(([id, name]) => ({ id, name }));
const ing = id => db.ings.find(i => i.id === id), isLow = () => db.plan === 'low';
const strat = id => ({ ...F.STRATEGIES.find(s => s.id === id), ...(isLow() ? { plan: 'ratio', graze: F.grazeShare(month()), lowRough: F.cheapRough(db.ings, month()) } : { plan: db.plan }) });
const concs = () => db.ings.filter(i => i.type === 'conc' && i.on), onlyConc = () => concs().map(i => i.id).filter(id => !db.noConc.includes(id));
const byBag = () => db.concBy === 'bag', bagPrice = () => db.bag.cost > 0 ? db.bag.cost / db.bag.kg : 0;
const lowPick = () => isLow() && F.stageOf(trial) !== 'calf', isCalf = () => F.stageOf(trial) === 'calf';
// 'grass' = กินหญ้าเอง แบบทุนต่ำมีเสมอ ลูกโคไม่มี
const roughTicks = () => lowPick() ? ['grass', ...(db.lowRoughs || [F.cheapRough(db.ings, month())]).filter(x => x !== 'grass')] : isCalf() ? (l => l.length ? l : [db.hRough])(db.roughs.filter(x => x !== 'grass')) : db.roughs;
const roughSel = () => roughTicks().filter(x => x !== 'grass'), grazeNow = () => db.grazePct || F.grazeShare(month()) * 100;
const myGraze = () => !roughTicks().includes('grass') ? 0 : roughSel().length ? grazeNow() / 100 : 1;
const myStrat = id => ({ ...strat(id), lowRough: null, graze: myGraze(), only: onlyConc(), bag: byBag() ? bagIng() : null }), myRation = id => F.ration(trial, db.ings, roughSel(), myStrat(id)); // ใช้เฉพาะหน้าสูตร ตามที่ติ๊ก
const roughs = () => db.ings.filter(i => i.type === 'rough');
const milkAvg = c => c.status === 'milking' ? F.milkAverage(db.log, c.id, iso(new Date())) : null;
const milkOf = c => { const a = milkAvg(c); return a ? a.kg : c.milk; }; // ใช้น้ำนมจริงที่บันทึกก่อน ถ้าไม่มีจึงใช้ค่าในทะเบียน
const engineCow = c => ({ ...c, age: ageOf(c.birth), milk: milkOf(c) });
const herd = (cows = db.cows) => F.herd(cows.map(engineCow), db.ings, db.hRough, strat(db.hStrat));
const NOFORMULA = 'ไม่มีสูตรที่ผ่านเกณฑ์ ลองเปิดวัตถุดิบเพิ่มหรือตรวจค่าโภชนะ';
const ageText = a => a >= 24 ? `${Math.floor(a / 12)} ปี ${Math.floor(a % 12)} เดือน` : `${fmt(a, a % 1 ? 1 : 0)} เดือน`;

const checkFed = el => { const ok = el.validity.valid; el.setAttribute('aria-invalid', !ok); return ok; };
function checkInput(el) { const ok = el.value !== '' && el.validity.valid; el.setAttribute('aria-invalid', !ok); return ok; }
let trial = null, base = '', heads = 1, days = 30, cowQ = '', cowStage = '', feedTab = 'cal', calM = month(), supF = '', pxSel = 'napier', pxDays = 90, manTab = 'price', stdPick = 4, editId = null, draft = null, milkDay = iso(new Date());
const I = n => `<svg class="i" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const topBar = (t, back, right = '<span></span>') => `<div class="top"><a class="round" href="#${back}" aria-label="กลับ">${I('back')}</a><h1>${t}</h1>${right}</div>`;
const press = (act, list, val) => list.map(o => `<button type="button" data-act="${act}" data-v="${esc(o.id)}" id="${act}-${esc(o.id)}" aria-pressed="${String(o.id) === String(val)}">${esc(o.name)}</button>`).join('');
const seg = (...a) => `<div class="seg">${press(...a)}</div>`, chips = (...a) => `<div class="chips">${press(...a)}</div>`;
const alertBox = w => w.length ? `<div class="alert">${I('warn')}<div>${w.map(x => `<p>${esc(x)}</p>`).join('')}</div></div>` : '';
const meter = p => `<span class="meter"><i style="width:${Math.max(0, Math.min(100, p))}%"></i></span>`;
const isNote = w => w.startsWith('ลูกโคต้องได้'); // ข้อมูลประกอบ ไม่ใช่ปัญหา
const issues = ({ cow, r }) => [...(r.ok ? [] : [NOFORMULA]), ...F.warnings(cow, r).filter(w => !isNote(w))];
const milkOn = c => c.status === 'milking';
const match = (c, q) => `${c.tag} ${c.name} ${c.rfid || ''}`.toLowerCase().includes(q);
const FULL = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const STD = [['ลูกโคต่ำกว่า 3 เดือน', 18, 70], ['ลูกโค 3–12 เดือน', 16, 70], ['โครุ่น–โคสาว', 16, 70], ['โคสาวท้อง', 16, 70], ['รีดนมไม่เกิน 20 กก.', 19, 72], ['รีดนมเกิน 20 กก.', 21, 72], ['แห้งนม', 12, 65]].map(([name, cp, tdn]) => ({ name, cp, tdn, note: `เกณฑ์ CP ${cp}% TDN ${tdn}%` }));
const TABLE = [['ลูกโค ต่ำกว่า 0.5 เดือน', '0.10', 18, 70], ['ลูกโค 0.5 ถึงต่ำกว่า 1 เดือน', '0.50', 18, 70], ['ลูกโค 1 ถึงต่ำกว่า 2 เดือน', '1.25', 18, 70], ['ลูกโค 2 ถึงต่ำกว่า 3 เดือน', '1.75', 18, 70], ['ลูกโค 3 ถึงต่ำกว่า 6 เดือน', '2.50', 16, 70], ['ลูกโค 6 ถึงต่ำกว่า 12 เดือน', '2.25', 16, 70], ['โครุ่น–โคสาว', '3.50', 16, 70], ['โคสาวท้อง', '3.50', 16, 70], ['โครีดนม น้ำนมไม่เกิน 20 กก.', 'FCM ÷ 2', 19, 72], ['โครีดนม น้ำนมเกิน 20 กก.', 'FCM ÷ 2.3', 21, 72], ['โคแห้งนม', '3.50', 12, 65]];

function loadTrial() {
  const c = db.cows.find(x => x.id === db.sel) || db.cows[0];
  db.sel = c ? c.id : null;
  trial = c ? { status: c.status, age: Math.round(ageOf(c.birth) * 10) / 10, weight: c.weight, milk: milkOf(c) || 15, fat: c.fat || 4 } : { status: 'milking', age: 48, weight: 500, milk: 15, fat: 4 };
  base = JSON.stringify(trial); heads = 1; days = 30;
}
const LIMIT = { age: [0, 300, 'อายุ'], weight: [20, 1200, 'น้ำหนัก'], milk: [0.1, 80, 'น้ำนม'], fat: [1, 10, 'ไขมันนม'] };
const badTrial = () => Object.keys(LIMIT).filter(k => (k !== 'milk' && k !== 'fat' || milkOn(trial)) && !(trial[k] !== '' && trial[k] >= LIMIT[k][0] && trial[k] <= LIMIT[k][1]));

/* ---------- รูปและป้ายสั้น ---------- */
const P = (id, size = 48) => `<svg class="p" width="${size}" height="${size}" aria-hidden="true"><use href="#p-${id}"/></svg>`;
const S = (stage, size = 48) => `<svg class="p" width="${size}" height="${size}" aria-hidden="true"><use href="#s-${stage}"/></svg>`;
const PSTAT = { milking: ['milking', 'รีดนม'], dry: ['dry', 'แห้งนม'], pregnant: ['pregnant', 'ท้อง'], open: ['heifer', 'ไม่ท้อง'] };
const PSTAGE = { calf: 'ลูกโค', heifer: 'รุ่น–สาว', pregnant: 'สาวท้อง', milking: 'รีดนม', dry: 'แห้งนม' };
const PSTRAT = { cheap: ['coin', 'ถูกสุด'], easy: ['mix', 'ผสมง่าย'], protein: ['shield', 'โปรตีน +1%'] };
const PSTD = [['calf', '<3 ด.'], ['calf', '3–12 ด.'], ['heifer', 'รุ่น–สาว'], ['pregnant', 'สาวท้อง'], ['milking', 'นม ≤20'], ['milking', 'นม >20'], ['dry', 'แห้งนม']];
// ปุ่มรูป: [id, รูป, ป้ายสั้น, ชื่อเต็ม]
const tiles = (act, list, val) => `<div class="pics">${list.map(([id, pic, short, full = short]) => `<button type="button" class="pic" data-act="${act}" data-v="${esc(id)}" id="${act}-${esc(id)}" aria-pressed="${String(id) === String(val)}" aria-label="${esc(full)}" title="${esc(full)}">${pic}<span>${esc(short)}</span></button>`).join('')}</div>`;
const statTiles = (act, val) => tiles(act, Object.keys(PSTAT).map(k => [k, S(PSTAT[k][0]), PSTAT[k][1], F.STATUS[k]]), val);
const roughTiles = (act, val) => tiles(act, roughs().map(g => [g.id, P(g.id) + (g.months[month()] ? '' : `<i class="no">${I('x')}</i>`), g.name.replace('หญ้าเนเปียร์สด', 'เนเปียร์'), g.name + (g.months[month()] ? '' : ' หายากเดือนนี้')]), val);
const stratTiles = (act, val, sub) => `<div class="strat">${F.STRATEGIES.map(s => `<button data-act="${act}" id="${act}-${s.id}" data-v="${s.id}" aria-pressed="${s.id === val}" aria-label="${s.name} ${s.note}" title="${s.note}">${I(PSTRAT[s.id][0])}${PSTRAT[s.id][1]}${sub ? sub(s) : ''}</button>`).join('')}</div>`;
const info = t => `<details class="info"><summary aria-label="คำอธิบาย">${I('info')}</summary><p>${t}</p></details>`;
const lab = (ic, t) => `<span class="il">${I(ic)}${t}</span>`;
const val = (ic, v, t) => `<div title="${t}"><span class="vh">${t}</span>${I(ic)}<b>${v}</b></div>`;
const shortW = w => w.startsWith('น้ำนมเกิน') ? 'นมเกิน 30 กก. ปรึกษาผู้เชี่ยวชาญ' : w.startsWith('น้ำนมต่ำ') ? 'นมต่ำกว่า 10 กก.' : w.startsWith('อาหารข้น') ? `อาหารข้น ${w.match(/\d+/)[0]}% เสี่ยงกรดในกระเพาะ` : w.startsWith('อายุ') ? 'อายุไม่ตรงสถานะ' : isNote(w) ? 'ให้นม 4 กก./วันด้วย' : 'ไม่มีสูตรที่ผ่าน';
const warnBox = w => w.length ? `<details class="alert"><summary>${I('warn')}<span>${w.map(x => `<b>${esc(shortW(x))}</b>`).join('')}</span>${I('info')}</summary>${w.map(x => `<p>${esc(x)}</p>`).join('')}</details>` : '';
const rareBox = l => l.length ? `<div class="alert rare">${I('warn')}<b>หายากเดือนนี้</b>${l.map(g => `<span title="${g.name}">${P(g.id, 36)}<span class="vh">${g.name}</span></span>`).join('')}</div>` : '';
const ring = (name, v, min) => `<div class="ring"><svg width="92" height="92" viewBox="0 0 92 92" role="img" aria-label="${name} ${fmt(v, 1)}% เกณฑ์ ${min}%"><circle cx="46" cy="46" r="39" fill="none" stroke="#ddf3c7" stroke-width="9"/><circle cx="46" cy="46" r="39" fill="none" stroke="#1d7d55" stroke-width="9" pathLength="100" stroke-dasharray="${Math.min(100, v / min * 100)} 100" transform="rotate(-90 46 46)"/><text x="46" y="52" text-anchor="middle" font-size="18" font-weight="600" fill="#1c2a22">${fmt(v, 1)}%</text></svg><span>${I(v >= min - 1e-6 ? 'ok' : 'warn')} ${name} ≥${min}</span></div>`;
const barRow = (pic, name, v, p) => `<div class="barrow">${pic}<div class="grow"><div class="between"><span>${name}</span><b>${v}</b></div>${meter(p)}</div></div>`;
const PLANS = { ratio: 'หยาบ 60 : ข้น 40', manual: 'ตามน้ำนม (คู่มือ)', low: 'ทุนต่ำ กินหญ้าเอง' };
const planSeg = (act, milking = true) => seg(act, milking ? rows(PLANS) : [{ id: isLow() ? 'ratio' : db.plan, name: 'ปกติ' }, { id: 'low', name: PLANS.low }], db.plan);
const grazePct = () => fmt(F.grazeShare(month()) * 100, 0);
const tickTiles = (act, list, on) => `<div class="pics">${list.map(g => { const yes = on.includes(g.id), rare = !g.months[month()]; return `<button type="button" class="pic" data-act="${act}" data-v="${g.id}" id="${act}-${g.id}" aria-pressed="${yes}" title="${g.name}${rare ? ' หายากเดือนนี้' : ''}">${FP(g.id)}<i class="tick">${yes ? I('ok') : ''}</i>${rare ? `<i class="no" title="หายากเดือนนี้">${I('warn')}</i>` : ''}<span>${g.name.replace('หญ้าเนเปียร์สด', 'เนเปียร์')}${rare ? '<span class="vh"> หายากเดือนนี้</span>' : ''}</span></button>`; }).join('')}</div>`;
// ข้อความเมื่อของที่ติ๊กไว้ทำสูตรไม่ได้
function lackBox() {
  const add = F.unlock(trial, db.ings, myStrat(db.strat)); if (!add) return '';
  return `<div class="card err"><p class="il">${I('warn')}ที่ติ๊กไว้ยังทำสูตรให้ผ่านเกณฑ์ไม่ได้</p><div class="sings">${add.map(g => P(g.id, 40)).join('')}</div><button class="ghost" id="addconc" data-act="addconc" data-v="${add.map(g => g.id).join()}">${I('plus')}เพิ่ม${add.map(g => g.name).join(' + ')}</button></div>`;
}
// ข้อควรดูของอาหารข้นสำเร็จรูป และเทียบราคากับสูตรผสมเองที่ถูกที่สุด
const bagNotes = (r, stage) => [r.f.cp < r.std.cp - 1e-6 && `โปรตีนต่ำกว่าเกณฑ์โคตัวนี้ (ได้ ${fmt(r.f.cp, 1)}% ต้องการ ${r.std.cp}% ของวัตถุแห้ง)`, (stage === 'calf' || stage === 'heifer') && 'ดูข้างถุงก่อนว่าใช้กับโคระยะนี้ได้'].filter(Boolean).map(t => `<p class="il short">${I('warn')}${t}</p>`).join('');
function versus(r) {
  const x = F.ration(trial, db.ings, roughSel(), { ...myStrat('cheap'), bag: null }); if (!x.ok) return '';
  const d = r.cost - x.cost;
  return `<p class="mute">ผสมเองถูกสุด ${fmt(x.cost)} ฿ · สำเร็จรูป${Math.abs(d) < 0.005 ? 'เท่ากัน' : `${d > 0 ? 'แพงกว่า' : 'ถูกกว่า'} ${fmt(Math.abs(d))} ฿/วัน`}</p>`;
}
// แบบทุนต่ำเลือกอาหารหยาบให้เอง จึงแสดงผลแทนปุ่มเลือก
const roughPick = (act, val) => { if (!isLow()) return roughTiles(act, val); const g = ing(F.cheapRough(db.ings, month())); return `<div class="rough">${P(g.id, 56)}<span class="grow">เสริม${g.name}<br><small>ถูกสุดเดือนนี้ ลูกโคใช้${ing(val).name}</small></span><b>${fmt(g.price)} ฿/กก.</b></div>`; };
const NOTE = { stratAll: F.STRATEGIES.map(s => `<b>${s.name}</b> ${s.note}`).join('<br>') };

/* ---------- เช็กอาหารที่ให้จริง ---------- */
// ฉลากกระสอบบอกโปรตีนต่อน้ำหนักที่ตัก จึงแปลงเป็นต่อวัตถุแห้ง (สมมติ DM 88% TDN 70%)
const GRAZE = { id: 'grass', name: 'หญ้าในแปลง', type: 'rough', price: 0, dm: 25, cp: 8, tdn: 55, fixed: true };
const bagIng = () => ({ id: 'bag', name: esc(db.bag.name.trim()) || 'อาหารข้นสำเร็จรูป', type: 'conc', price: bagPrice(), dm: 88, cp: db.bag.cp / 0.88, tdn: 70, months: Array(12).fill(true) });
const bagFields = () => `<div class="two bagset"><label style="grid-column:1/-1">${lab('tag', 'ยี่ห้อ / รุ่น')}<input id="bagName" data-bag="name" maxlength="40" autocomplete="off" value="${esc(db.bag.name)}"></label>${[['cp', 'shield', 'โปรตีนข้างถุง %', 5, 45], ['kg', 'weight', 'กก./กระสอบ', 1, 1000], ['cost', 'coin', 'บาท/กระสอบ', 1, 100000]].map(([k, ic, t, a, b]) => `<label>${lab(ic, t)}<input id="bag-${k}" data-bag="${k}" type="number" min="${a}" max="${b}" step="any" inputmode="decimal"${k === 'cost' ? ' placeholder="ใส่ราคา"' : ''} value="${db.bag[k]}"></label>`).join('')}</div>`;
const NOPRICE = () => `<p class="il short">${I('warn')}ยังไม่รวมค่าอาหารข้น ใส่ราคากระสอบก่อน</p>`;
const fedIngs = () => [GRAZE, ...roughs(), bagIng(), ...db.ings.filter(g => g.type !== 'rough')];
const FP = (id, size = 48) => id === 'bag' ? `<span class="bagpic" style="width:${size}px;height:${size}px">${I('bag')}</span>` : P(id === 'grass' ? 'napier' : id, size);
const fedOf = id => db.fed[id] || (db.fed[id] = {});
const fedCow = () => db.cows.find(c => c.id === db.sel) || db.cows[0];
const fedList = id => { const f = fedOf(id); return fedIngs().filter(g => g.id in f).map(ing => ({ ing, kg: +f[ing.id] || 0 })); };
const REASON = i => i.type === 'rough' ? ['leaf', 'อาหารหยาบ'] : F.kindOf(i) === 'พลังงาน' ? ['sun', 'พลังงาน'] : ['shield', 'โปรตีน'];
function fedOut() {
  const c = fedCow(), list = fedList(c.id), r = F.advise(engineCow(c), list, db.ings, month());
  if (!r) return `<div class="card row">${I('info')}<span>ลูกโคต่ำกว่า 3 เดือนกินนมเป็นหลัก หน้านี้ยังไม่รองรับ</span></div>`;
  if (!list.some(x => x.kg > 0)) return `<div class="card row">${I('check')}<span>ติ๊กอาหารที่ให้ แล้วใส่ กก./วัน</span></div>`;
  const { need: n, sum: s, state: st, plan: p } = r, m = milkOn(c), rough = s.dm ? s.rough / s.dm * 100 : 0;
  const say = [st.energy && 'พลังงาน', st.protein && 'โปรตีน'].filter(Boolean), rest = [st.less && 'กินยังไม่อิ่ม', st.more && 'ให้มากเกินที่กินได้', st.acid && 'อาหารข้นมากไป เสี่ยงกรดในกระเพาะ'].filter(Boolean);
  const bar = (ic, t, v, need, bad) => `<div class="barrow"><span class="ico${bad ? ' low' : ''}">${I(bad ? 'warn' : ic)}</span><div class="grow"><div class="between"><span>${t}</span><b>${fmt(v / need * 100, 0)}%</b></div>${meter(v / need * 100)}<small>ได้ ${fmt(v, need < 5 ? 2 : 1)} จาก ${fmt(need, need < 5 ? 2 : 1)} กก.</small></div></div>`;
  const f = fedOf(c.id), noBag = 'bag' in f && !bagPrice(), row = (g, big, sub, end = '') => `<div class="rough">${FP(g.id, 52)}<span class="grow">${big}<br><small>${sub}</small></span>${end}</div>`;
  return `<div class="card hero row"><span class="face">${I(r.ok ? 'ok' : 'warn')}</span><div class="grow"><strong>${r.ok ? 'พอแล้ว' : say.length ? 'ควรเพิ่ม' + say.join('และ') : rest[0]}</strong>${say.length && rest.length ? `<br>${rest.join('<br>')}` : ''}</div></div>
    <div class="card">${bar('sun', 'พลังงาน (TDN)', s.tdn, n.tdn, st.energy)}${bar('shield', 'โปรตีน (CP)', s.cp, n.cp, st.protein)}${bar('bag', 'ปริมาณที่กิน (วัตถุแห้ง)', s.dm, n.dmi, st.less || st.more)}
      <div class="between"><span class="il">${I('leaf')}หยาบ <b>${fmt(rough, 0)}%</b></span><span class="il">${I('mix')}ข้น <b>${fmt(100 - rough, 0)}%</b></span></div>
      <div class="total"><span class="il">${I('coin')}ต่อวัน</span><b>${fmt(s.cost)} ฿</b></div>${m && !noBag ? `<p class="mute">${fmt(s.cost / milkOf(c))} ฿ ต่อนม 1 กก.</p>` : ''}${noBag ? `<p class="il short">${I('warn')}ยังไม่รวมราคากระสอบ</p>` : ''}
      ${info('คิดเป็นวัตถุแห้ง คือไม่นับน้ำในอาหาร พอ = ได้ตั้งแต่ 97% ของที่ต้องการ<br>ความต้องการของโครีดนมคิดจากน้ำหนักตัวและน้ำนม ดูวิธีคิดที่หน้าเกณฑ์ เป็นค่าประมาณ รอผู้เชี่ยวชาญยืนยัน')}</div>
    ${'bag' in f || +f.mineral > 0 ? '' : `<div class="alert rare">${I('warn')}<b>ยังไม่มีแร่ธาตุ</b>${P('mineral', 36)}</div>`}
    ${r.ok ? '' : p ? `<div class="card"><h2>${lab('bulb', 'แนะนำ')}</h2>${p.cuts.map(x => row(x.ing, `${x.left ? 'ลด' : 'งด'}${x.ing.name} <b>−${fmt(x.kg, 1)} กก.</b>`, x.left ? `เหลือ ${fmt(x.left, 1)} กก./วัน` : 'เปลี่ยนเป็นอย่างอื่น')).join('')}${p.add.map(x => { const [ic, t] = REASON(x.ing); return row(x.ing, `เพิ่ม${x.ing.name} <b>+${fmt(x.kg, 1)} กก.</b>`, `${lab(ic, t)}<br>มื้อละ ${fmt(x.kg / 2, 1)} กก.${x.ing.months[month()] ? '' : ' · หายากเดือนนี้'}`, `<b>${fmt(x.kg * x.ing.price, 0)} ฿</b>`); }).join('')}
      <div class="total"><span class="il">${I('coin')}รวมใหม่</span><b>${fmt(p.after.cost)} ฿</b></div>
      <button class="cta" id="fedApply" data-act="fedapply">ใส่ให้เลย${I('ok')}</button>${info('เลือกของราคาถูกที่เติมแล้วครบ ใช้ของที่หาง่ายเดือนนี้ก่อน ถ้าวัวกินเต็มที่แล้วจึงแนะนำให้ลดของเดิมบางอย่าง ควรค่อย ๆ เปลี่ยนอาหาร ไม่เปลี่ยนทันที')}</div>`
      : `<div class="card err">${m && n.tdn / n.dmi > 0.72 ? 'น้ำนมสูงมาก วัตถุดิบในระบบให้พลังงานไม่พอในปริมาณที่กินได้ ควรปรึกษาผู้เชี่ยวชาญ' : 'ปรับจากของที่ให้อยู่ไม่ได้ ลองดูสูตรเต็ม'}</div><button class="ghost" data-act="use" data-v="${esc(c.id)}">${I('mix')}ดูสูตรเต็ม</button>`}`;
}

/* ---------- ผู้ใช้และสิทธิ์ ---------- */
const auth = Auth.create(store('localStorage'), store('sessionStorage'));
const me = () => auth.current(), isAdmin = () => { const u = me(); return !!u && u.role === 'admin'; };
const ADMIN_PAGES = ['manage', 'userform'];
const ADMIN_ACTS = ['cell', 'pxdel', 'mtab', 'useprice', 'delsup', 'reset', 'uedit', 'unew', 'uoff', 'ureset', 'uunlock', 'urevoke', 'pinok'];
const mine = () => { const u = me(); return u.role === 'admin' ? db.cows : db.cows.filter(c => c.by === u.id || c.ed === u.id || db.log.some(x => x.cow === c.id && x.by === u.id)); }; // ผู้ดูแลโคเห็นรายงานเฉพาะโคที่ตนบันทึก
let editUser = null, newPin = null, busy = false, who = '';
const ART = `<svg class="art" viewBox="0 0 320 300" role="img" aria-label="โคนม"><circle cx="160" cy="150" r="140" fill="#ddf3c7"/><circle cx="160" cy="150" r="110" fill="#f3fbea"/>
    <g stroke="#1c502d" stroke-width="5" stroke-linejoin="round"><path d="M112 82C92 70 88 50 96 36c8 18 20 28 34 34zM208 82c20-12 24-32 16-46-8 18-20 28-34 34z" fill="#b0cf5e"/><path d="M92 108c-24-6-44 4-48 22 18 12 40 10 52-2zM228 108c24-6 44 4 48 22-18 12-40 10-52-2z" fill="#74e4a9"/>
    <path d="M108 78h104c14 0 24 10 22 24l-12 84c-4 28-22 40-62 40s-58-12-62-40L86 102c-2-14 8-24 22-24z" fill="#fff"/></g><path d="M108 81h23c4 34-8 58-36 66L88 102c-1-12 7-21 20-21z" fill="#1d7d55"/><path d="M196 81h16c13 0 21 9 20 21l-6 38c-22-6-34-28-30-59z" fill="#1d7d55"/>
    <rect x="102" y="170" width="116" height="66" rx="33" fill="#ddf3c7" stroke="#1c502d" stroke-width="5"/><g fill="#1c502d"><ellipse cx="140" cy="202" rx="7" ry="10"/><ellipse cx="180" cy="202" rx="7" ry="10"/><circle cx="124" cy="142" r="12" fill="#fff"/><circle cx="196" cy="142" r="12" fill="#fff"/><circle cx="124" cy="142" r="8.5"/><circle cx="196" cy="142" r="8.5"/></g><circle cx="127" cy="139" r="3" fill="#fff"/><circle cx="199" cy="139" r="3" fill="#fff"/>
    <circle cx="248" cy="226" r="34" fill="#1d7d55" stroke="#fff" stroke-width="6"/><path d="M248 206c-9 13-13 19-13 26a13 13 0 0026 0c0-7-4-13-13-26z" fill="#fff"/></svg>`;
const gate = (t, body) => `<div class="gate">${ART}<div style="text-align:center"><span class="tag">มทร.ล้านนา ลำปาง</span><h1>${t}</h1></div>${body}</div>`;
const userField = () => `<label>${lab('user', 'ชื่อผู้ใช้')}<input id="gUser" maxlength="20" autocomplete="username" autocapitalize="none" spellcheck="false"></label>`;
const pinField = (id, t, ac = 'new-password') => `<div><label for="${id}">${lab('lock', t)}</label><div class="pin"><input id="${id}" data-pin type="password" inputmode="numeric" maxlength="6" autocomplete="${ac}"><button type="button" data-act="eye" data-v="${id}" aria-pressed="false" aria-label="แสดง ${t}" title="แสดง PIN">${I('eye')}</button></div></div>`;
function usersTab() {
  const list = auth.list(), my = me().id;
  return `${newPin ? `<div class="card hero d newpin"><span class="il">${I('key')}PIN ของ ${esc(newPin.user)}</span><p class="big">${newPin.pin}</p><small>แจ้งผู้ใช้ตอนนี้ ใช้เข้าระบบได้เลย ปิดแล้วดูซ้ำไม่ได้</small><button class="ghost" data-act="pinok">${I('ok')}แจ้งแล้ว</button></div>` : ''}
    <button class="cta" data-act="unew">เพิ่มผู้ใช้${I('plus')}</button>
    ${list.map(u => `<button class="card row urow${u.off ? ' off' : ''}" data-act="uedit" data-v="${u.id}" aria-label="แก้ไข ${esc(u.name)}"><span class="ico">${I(u.role === 'admin' ? 'shield' : 'cow')}</span><span class="grow"><strong>${esc(u.name)}</strong><small>${esc(u.user)} · ${Auth.ROLES[u.role]}${u.pos ? ' · ' + esc(u.pos) : ''}</small></span>${u.id === my ? '<span class="tag">ฉัน</span>' : u.off ? '<span class="tag b">ปิดใช้งาน</span>' : u.locked ? '<span class="tag a">ถูกล็อก</span>' : ''}${I('go')}</button>`).join('')}
    ${info('บัญชีเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น ยังใช้ข้ามเครื่องไม่ได้ ควรมีผู้ดูแลระบบอย่างน้อย 2 คน เผื่อคนหนึ่งลืม PIN')}`;
}

/* ---------- หน้าจอ ---------- */
const PAGES = {
  login: () => gate('เข้าสู่ระบบ', `<form id="loginForm" class="card" novalidate>${userField()}${pinField('gPin', 'PIN', 'current-password')}
    <label class="ck"><input type="checkbox" id="gKeep" checked><span>จดจำฉันไว้ในเครื่องนี้<small>ไม่ควรเลือกถ้าใช้เครื่องร่วมกับผู้อื่น</small></span></label>
    <p class="err" id="gErr" role="alert"></p><button class="cta">เข้าสู่ระบบ${I('next')}</button>
    <button type="button" class="link" data-act="forgot">ลืม PIN?</button></form>`),

  setup: () => gate('ตั้งผู้ดูแลระบบ', `<form id="setupForm" class="card" novalidate><p class="mute">ใช้ครั้งแรก ยังไม่มีบัญชีในเครื่องนี้</p>
    <label>${lab('user', 'ชื่อ-นามสกุล')}<input id="gName" maxlength="80" autocomplete="name"></label>${userField()}${pinField('gPin', 'PIN 4–6 หลัก')}${pinField('gPin2', 'ยืนยัน PIN')}
    <p class="err" id="gErr" role="alert"></p><button class="cta">เริ่มใช้งาน${I('next')}</button></form>`),

  newpin: () => `<div class="narrow">${topBar('เปลี่ยน PIN', 'profile')}<form id="pinForm" class="card" style="margin-top:16px" novalidate>${pinField('gOld', 'PIN ปัจจุบัน', 'current-password')}${pinField('gPin', 'PIN ใหม่ 4–6 หลัก')}${pinField('gPin2', 'ยืนยัน PIN ใหม่')}
    <p class="mute">ห้ามใช้เลขเรียงหรือเลขซ้ำ เช่น 1234, 0000</p><p class="err" id="gErr" role="alert"></p><button class="cta">บันทึก${I('ok')}</button></form></div>`,

  home() {
    const h = herd(), bad = h.rows.filter(x => issues(x).length), good = db.cows.length - bad.length, pct = db.cows.length ? Math.round(good / db.cows.length * 100) : 0;
    const t = bad[0], s = STD[stdPick], f = F.formulate(db.ings, s, strat(db.strat));
    return `<h1>ฟาร์มโคนม</h1>
    <form class="search" id="homeSearch">${I('search')}<input id="hq" type="search" placeholder="ค้นหาโค หรือสแกน RFID" aria-label="ค้นหาเลขหู ชื่อ หรือรหัส RFID" autocomplete="off"></form>
    <div class="cols"><div>
    <div class="quick"><a href="#milk"><span>${I('pail')}</span>รีดนม</a><a href="#cows"><span>${S('milking', 40)}</span>โค</a><a href="#feeds"><span>${I('cal')}</span>ปฏิทิน</a><a href="#report"><span>${I('bars')}</span>ต้นทุน</a></div>
    ${t ? `<button class="card hero row" data-act="use" data-v="${esc(t.cow.id)}"><span class="face">${S(F.stageOf(t.cow), 64)}</span><span class="grow"><strong>${esc(t.cow.tag)} ${esc(t.cow.name)}</strong><span class="il">${I('warn')}${esc(shortW(issues(t)[0]))}</span></span>${I('go')}</button>` : db.cows.length ? `<div class="card hero row"><span class="face">${S('milking', 64)}</span><strong>${I('ok')} ปกติทุกตัว</strong></div>` : `<a class="card hero row" href="#cowform"><span class="face">${S('milking', 64)}</span><strong class="grow">เพิ่มโคตัวแรก</strong>${I('plus')}</a>`}
    <div class="card sum"><svg width="92" height="92" viewBox="0 0 84 84" role="img" aria-label="โคที่ไม่มีคำเตือน ${pct}%"><circle cx="42" cy="42" r="35" fill="none" stroke="#fbe9c8" stroke-width="9"/><circle cx="42" cy="42" r="35" fill="none" stroke="#1d7d55" stroke-width="9" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 42 42)"/><use href="#s-heifer" x="22" y="22" width="40" height="40"/></svg>
      <div class="vals"><div class="ok">${I('ok')}<b>${good}</b><small>ปกติ</small></div><div class="wa">${I('warn')}<b>${bad.length}</b><small>ควรตรวจ</small></div>${isAdmin() ? `<div>${I('coin')}<b>${fmt(h.cost * 30, 0)}</b><small>฿/30 วัน</small></div>` : ''}</div></div></div>
    <div><div class="card"><h2>${lab('mix', 'ผสม 100 กก.')}</h2>${tiles('std', PSTD.map((x, i) => [i, S(x[0], 40), x[1], STD[i].name]), stdPick)}
    ${f ? `<div class="mixgrid">${f.items.map(x => mixTile(x.ing, fmt(x.pct, 1), fmt(x.pct * x.ing.price, 0))).join('')}</div>
    <div class="total"><span>${I('coin')}</span><b>${fmt(f.price * 100, 0)} ฿</b></div>` : `<p class="err">${NOFORMULA}</p>`}</div></div></div>`;
  },

  cows() {
    const q = cowQ.trim().toLowerCase(), list = herd().rows.filter(({ cow: c }) => (!cowStage || F.stageOf(c) === cowStage) && match(c, q));
    return `<div class="between"><h1>โค ${db.cows.length} ตัว</h1><a class="round g" href="#cowform" aria-label="เพิ่มโค" title="เพิ่มโค">${I('plus')}</a></div>
    <div class="search">${I('search')}<input id="cq" type="search" value="${esc(cowQ)}" placeholder="ค้นหา" aria-label="ค้นหาเลขหูหรือชื่อ" autocomplete="off"></div>
    ${tiles('stage', [['', I('all'), 'ทั้งหมด'], ...Object.keys(F.STAGES).map(k => [k, S(k, 40), PSTAGE[k], F.STAGES[k]])], cowStage)}
    <div id="cowList">${cowList(list)}</div>`;
  },

  cowform() {
    const av = editId && milkOn(draft) ? milkAvg({ ...draft, id: editId }) : null, d = draft, num = (k, ic, t) => `<label>${lab(ic, t)}<input id="f-${k}" data-f="${k}" type="number" step="any" inputmode="decimal" value="${esc(d[k])}"></label>`;
    return `<form id="cowForm" class="narrow" novalidate>${topBar(editId ? 'แก้ไขโค' : 'เพิ่มโค', 'cows', editId ? `<button type="button" class="round bad" data-act="del" aria-label="ลบโคตัวนี้" title="ลบ">${I('trash')}</button>` : undefined)}
    <div class="stagepic" id="autoStage">${stageText()}</div>
    <div class="card" style="margin-block:16px">${statTiles('fstatus', d.status)}
    <div class="two"><label>${lab('tag', 'เลขหู')}<input id="f-tag" data-f="tag" maxlength="12" autocomplete="off" value="${esc(d.tag)}"></label><label>${lab('cow', 'ชื่อ')}<input id="f-name" data-f="name" maxlength="40" autocomplete="off" value="${esc(d.name)}"></label>
    <label style="grid-column:1/-1">${lab('rfid', 'RFID (ไม่บังคับ)')}<input id="f-rfid" data-f="rfid" maxlength="40" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="แตะช่องนี้แล้วสแกน" value="${esc(d.rfid || '')}"></label>
    <label>${lab('cal', 'วันเกิด')}<input id="f-birth" data-f="birth" type="date" max="${iso(new Date())}" value="${esc(d.birth)}"></label>${num('weight', 'weight', 'น้ำหนัก กก.')}
    ${milkOn(d) ? num('milk', 'drop', 'นม กก./วัน') + num('fat', 'pct', 'ไขมันนม %') : ''}</div>${av ? `<p class="mute">ต้นทุนใช้น้ำนมจากบันทึก ${fmt(av.kg, 1)} กก./วัน แทนค่าในช่องนี้</p>` : ''}</div>
    ${editId && d.ed ? `<p class="mute il" style="margin-bottom:8px">${I('user')}บันทึกโดย ${esc(auth.nameOf(d.ed) || 'ไม่ทราบ')} ${new Date(d.at).toLocaleDateString('th-TH', { dateStyle: 'medium' })}</p>` : ''}<p class="err" id="fErr" role="alert"></p>
    <div class="two" style="margin-top:12px"><button class="ghost" value="save">${I('ok')}บันทึก</button><button class="cta" value="use">ดูสูตร${I('next')}</button></div></form>`;
  },

  assess() {
    if (!trial) loadTrial();
    const f = (k, ic, t) => `<label>${lab(ic, t)}<input id="t-${k}" data-t="${k}" type="number" step="any" inputmode="decimal" value="${trial[k]}"></label>`;
    return `<div class="narrow">${topBar('หาสูตร', 'home', `<button class="round" id="tReset" data-act="treset" aria-label="คืนค่าจากทะเบียน" title="คืนค่าจากทะเบียน">${I('reset')}</button>`)}
    <div class="card" style="margin-top:16px"><select id="tCow" aria-label="เลือกโค">${db.cows.length ? opts(db.cows.map(c => ({ id: c.id, name: `${c.tag} ${c.name}` })), db.sel) : '<option>ยังไม่มีโค</option>'}</select>
    ${statTiles('tstatus', trial.status)}
    <div class="two">${f('weight', 'weight', 'น้ำหนัก กก.')}${f('age', 'cal', 'อายุ เดือน')}${milkOn(trial) ? f('milk', 'drop', 'นม กก./วัน') + f('fat', 'pct', 'ไขมันนม %') : ''}</div><p class="err" id="tErr" role="alert"></p></div>
    <div class="card" style="margin-top:16px"><h2>${lab('leaf', 'อาหารหยาบ')}</h2>${tickTiles('rough', [...(isCalf() ? [] : [{ ...GRAZE, name: 'กินหญ้าเอง', months: Array(12).fill(true) }]), ...roughs()], roughTicks())}${!roughTicks().includes('grass') ? '' : roughSel().length ? `<p class="mute" style="margin-top:12px">วัวกินหญ้าเองได้กี่ส่วนของอาหารหยาบ</p>${seg('grazepct', [[25, 'น้อย 25%'], [50, 'ครึ่ง 50%'], [75, 'มาก 75%']].map(([id, name]) => ({ id, name })), grazeNow())}` : `<p class="il short">${I('warn')}คิดว่าวัวได้หญ้าเองจนอิ่ม ถ้าไม่อิ่มให้ติ๊กของเสริม</p>`}
    <div class="between" style="margin-top:18px"><h2 style="margin:0">${lab('mix', 'อาหารข้น')}</h2>${!byBag() && db.noConc.length ? '<button type="button" class="link" id="concall" data-act="concall">ใช้ทั้งหมด</button>' : ''}</div>${seg('concby', [{ id: 'mix', name: 'ผสมเอง' }, { id: 'bag', name: 'สำเร็จรูป' }], db.concBy)}${byBag() ? `<div class="bagcard">${FP('bag', 72)}${bagFields()}</div>` : tickTiles('conc', concs(), onlyConc())}
    ${info('ติ๊กได้หลายอย่าง อาหารหยาบหลายชนิดแบ่งเท่ากันตามวัตถุแห้ง<br>กินหญ้าเอง คิดค่าหญ้า 0 บาท ถ้ายังไม่เลือกสัดส่วน ใช้ค่าตามเดือน (มิ.ย.–พ.ย. 50% ธ.ค.–พ.ค. 25%) เป็นค่าประมาณ<br>อาหารข้น ระบบเลือกสัดส่วนที่ถูกที่สุดจากของที่ติ๊กและผ่านเกณฑ์ บางอย่างที่ติ๊กอาจไม่ถูกใช้เพราะแพงกว่า แร่ธาตุใส่ให้ 2% เสมอ<br>อาหารข้นสำเร็จรูป ใส่โปรตีน น้ำหนัก และราคาตามกระสอบ ระบบสมมติความชื้น 12% และพลังงาน TDN 70% เพราะข้างถุงไม่ได้บอก<br>เครื่องหมายเตือนคือหายากเดือนนี้ การเลือกนี้ใช้กับหน้าสูตรเท่านั้น หน้าต้นทุนเลือกแยก')}</div><div id="tLack"></div>
    <div class="need" id="tStage"></div><p class="mute" id="tNote" style="text-align:center"></p>
    <button class="cta" style="margin-top:12px" data-act="result">ดูสูตร${I('next')}</button><a class="ghost" id="toCheck" style="margin-top:12px" href="#check">${I('check')}เช็กอาหารที่ให้อยู่</a></div>`;
  },

  result() {
    if (!trial) loadTrial();
    if (badTrial().length) { location.replace('#assess'); return ''; }
    const c = db.cows.find(x => x.id === db.sel), all = Object.fromEntries(F.STRATEGIES.map(s => [s.id, myRation(s.id)])), r = all[db.strat], m = milkOn(trial), stage = F.stageOf(trial);
    const noPx = byBag() && !bagPrice(), rare = r.ok ? [...r.items, ...r.roughs].map(i => i.ing).filter(i => !i.months[month()]) : [];
    return `${topBar(c ? `${esc(c.tag)} ${esc(c.name)}` : 'โคทดลอง', 'assess')}
    <div class="cols"><div><div class="card hero row"><span class="face">${S(stage, 72)}</span><div class="grow"><strong>${F.STAGES[stage]}</strong>${JSON.stringify(trial) !== base ? ' <span class="tag a">ทดลอง</span>' : ''}
      <div class="meta">${val('weight', fmt(trial.weight, 0) + ' กก.', 'น้ำหนัก')}${val('cal', fmt(trial.age, trial.age % 1 ? 1 : 0) + ' ด.', 'อายุ')}${m ? val('drop', fmt(trial.milk, 1) + ' กก.', 'น้ำนมต่อวัน') : ''}</div></div></div>
      ${warnBox(F.warnings(trial, r))}${rareBox(rare)}
      ${stage === 'calf' ? '' : planSeg('plan', m)}${byBag() ? '' : stratTiles('strat', db.strat, s => `<b>${all[s.id].ok ? fmt(all[s.id].cost) + ' ฿' : '–'}</b>`)}
    ${r.ok ? `<div class="card"><div class="between"><h2>${lab('mix', `อาหารข้น ${fmt(r.std.kg)} กก.`)}</h2><b>${noPx ? '–' : fmt(r.concCost) + ' ฿'}</b></div>${byBag() ? `<div class="rough">${FP('bag', 56)}<span class="grow">${bagIng().name}<br><b>${fmt(r.std.kg)} กก.</b><br><small>เดือนละ ${fmt(r.std.kg * 30 / db.bag.kg, 1)} กระสอบ/ตัว</small></span></div>${bagNotes(r, stage)}` : `<div class="mixgrid">${r.items.map(i => mixTile(i.ing, fmt(i.kg), fmt(i.cost), i.pct)).join('')}</div>`}
      ${r.graze ? `<div class="rough">${P('napier', 56)}<span class="grow">แทะเล็มเอง<br><b>ราว ${fmt(r.grazeKg, 0)} กก.สด</b></span><b>0 ฿</b></div>` : ''}
      ${r.roughs.map(x => `<div class="rough">${P(x.ing.id, 56)}<span class="grow">${r.graze ? 'เสริม' : ''}${x.ing.name}<br><b>${fmt(x.kg)} กก.</b></span><b>${fmt(x.cost)} ฿</b></div>`).join('')}
      <div class="total"><span class="il">${I('coin')}${noPx ? 'เฉพาะหยาบ' : 'ต่อวัน'}</span><b>${fmt(r.cost)} ฿</b></div>${noPx ? NOPRICE() : ''}${byBag() && !noPx ? versus(r) : ''}
      ${m ? `<div class="meal"><b>ต่อมื้อ</b>${r.roughs.length ? `<span class="il">${I('leaf')}${r.graze ? 'เสริมหยาบ' : 'หยาบ'} <b>${fmt(r.roughKg / 2, 1)} กก.</b></span>` : ''}<span class="il">${I('mix')}ข้น <b>${fmt(r.std.kg / 2, 1)} กก.</b></span></div>` : ''}${r.graze ? `<p class="il short">${I('warn')}ถ้าหญ้าในแปลงน้อย ต้องเสริมเพิ่ม</p>` : ''}${info((r.graze ? `คิดว่าวัวแทะเล็มเองได้ ${fmt(r.graze * 100, 0)}% ของอาหารหยาบ เป็นค่าประมาณ รอผู้เชี่ยวชาญยืนยัน ค่าหญ้าคิด 0 บาท ยังไม่รวมค่าแรงและค่าแปลงหญ้า<br>` : '') + 'ต่อมื้อคิดจากวันละ 2 มื้อ เป็นน้ำหนักที่ตักจริง ไม่ใช่วัตถุแห้ง<br>' + NOTE.stratAll + '<br>ปริมาณและราคาคิดต่อตัวต่อวัน ยอดรวมอาจต่างเล็กน้อยเพราะการปัดเศษ')}</div></div>
    <div><div class="card rings">${ring('CP', r.f.cp, r.std.cp)}${ring('TDN', r.f.tdn, r.std.tdn)}<div class="ring"><span class="disc">${I('bag')}<b>${fmt(r.totalDm, 1)}</b>กก.</span><span>กินได้ ${fmt(r.dmPctBw, 1)}%</span></div>${info('CP คือโปรตีน TDN คือพลังงาน คิดเป็นร้อยละของวัตถุแห้งในอาหารข้น วงขวาคือวัตถุแห้งที่กินต่อวัน และเทียบเป็นร้อยละของน้ำหนักตัว' + (byBag() ? '<br>โปรตีนข้างถุงคิดต่อน้ำหนักที่ตัก จึงแปลงเป็นต่อวัตถุแห้งก่อนเทียบเกณฑ์ ส่วน TDN 70% เป็นค่าสมมติ' : ''))}</div>
      ${m ? `<div class="card"><div class="between"><span class="il">${I('leaf')}หยาบ <b>${fmt(100 - r.concShare, 0)}%</b></span><span class="il">${I('mix')}ข้น <b>${fmt(r.concShare, 0)}%</b></span></div><div class="ratio" role="img" aria-label="อาหารหยาบ ${fmt(100 - r.concShare, 0)}% อาหารข้น ${fmt(r.concShare, 0)}% เป้าหมาย 60 ต่อ 40"><i style="width:${100 - r.concShare}%"></i><em></em></div><div class="between"><small>เป้า 60:40</small><small>โปรตีนรวมทั้งมื้อ ${fmt(r.cpAll, 1)}%</small></div><p class="mute">คู่มือแนะนำอาหารข้น ${fmt(r.manualKg, 1)} กก. สูตรนี้ให้ ${fmt(r.std.kg, 1)} กก.</p>${db.plan !== 'manual' && r.std.kg < r.manualKg * .9 ? `<p class="il short">${I('warn')}น้อยกว่าคู่มือ อาจไม่พอกับน้ำนมที่ให้</p>` : ''}${info('วัตถุแห้งที่กินคิด 3% ของน้ำหนักตัว โค 500 กก. กิน 15 กก./วัน เป็นหยาบ 9 กก. ข้น 6 กก. น้ำหนักที่ตักจริงมากกว่านี้เพราะอาหารมีน้ำอยู่ด้วย<br>แบบ 60:40 มาจากข้อมูลภาคสนาม ใช้กับโครีดนมเท่านั้น ระยะอื่นใช้ปริมาณตามคู่มือ')}</div>` : ''}
      ${noPx ? '' : `<div class="card"><div class="between">${S(stage, 48)}<div class="count"><button class="round" id="less" data-act="heads" data-v="-1" aria-label="ลดจำนวนโค"${heads < 2 ? ' disabled' : ''}>−</button><b>${heads} ตัว</b><button class="round g" id="more" data-act="heads" data-v="1" aria-label="เพิ่มจำนวนโค">+</button></div></div>
      <div class="row">${I('cal')}<div class="grow">${seg('days', [30, 60, 90, 180, ...(m ? [305] : [])].map(d => ({ id: d, name: d })), days)}</div>วัน</div>
      <div class="total deep"><span>${I('coin')}</span><b id="sumCost">${fmt(r.cost * heads * days, 0)} ฿</b></div>
      ${m ? `<div class="vals"><div>${I('drop')}<b>${fmt(r.perMilk)} ฿</b><small>ต่อนม 1 กก.</small></div><div>${I('cal')}<b>${fmt(r.perLactation, 0)} ฿</b><small>รอบ 305 วัน</small></div></div>${info('ต้นทุนต่อรอบ 305 วันต่อตัว ยังไม่ปรับตามน้ำนมที่ลดลงช่วงปลายรอบ')}` : ''}</div>`}
      <button class="ghost" data-act="gosup">${I('store')}เทียบราคา</button></div>` : lackBox() || (isAdmin() ? `<a class="card err row" href="#manage">${I('warn')}<span class="grow">${NOFORMULA}</span>${I('go')}</a>` : `<p class="card err">ไม่มีสูตรที่ผ่านเกณฑ์ กรุณาแจ้งผู้ดูแลระบบ</p>`) + '</div>'}</div>`;
  },

  check() {
    const c = fedCow(); if (!c) return `${topBar('เช็กอาหาร', 'assess')}<a class="card row" href="#cowform">${S('milking', 48)}<span class="grow">เพิ่มโคก่อน</span>${I('plus')}</a>`;
    const f = fedOf(c.id), m = milkOn(c), tile = g => `<button type="button" class="pic" data-act="fed" data-v="${g.id}" id="fed-${g.id}" aria-pressed="${g.id in f}">${FP(g.id)}<span>${{ napier: 'เนเปียร์', bag: 'สำเร็จรูป', mineral: 'แร่ธาตุ' }[g.id] || g.name}</span></button>`, all = fedIngs();
    return `${topBar('เช็กอาหาร', 'assess', Object.keys(f).length ? `<button class="round" id="fedClear" data-act="fedclear" aria-label="ล้างรายการ" title="ล้างรายการ">${I('reset')}</button>` : undefined)}
    <div class="cols"><div><div class="card"><select id="cCow" aria-label="เลือกโค" style="margin:0">${opts(db.cows.map(x => ({ id: x.id, name: `${x.tag} ${x.name}` })), c.id)}</select>
      <div class="meta">${val('weight', fmt(c.weight, 0) + ' กก.', 'น้ำหนัก')}${m ? val('drop', fmt(milkOf(c), 1) + ' กก.', 'น้ำนมต่อวัน') : `<div>${F.STAGES[F.stageOf(engineCow(c))]}</div>`}</div></div>
      <div class="card"><h2>${lab('leaf', 'อาหารหยาบ')}</h2><div class="pics">${all.filter(g => g.type === 'rough').map(tile).join('')}</div><h2>${lab('mix', 'อาหารข้น')}</h2><div class="pics">${all.filter(g => g.type !== 'rough').map(tile).join('')}</div></div>
      ${Object.keys(f).length ? `<div class="card lines">${all.filter(g => g.id in f).map(g => `<div>${FP(g.id, 40)}<label class="grow" for="fk-${g.id}">${g.name}<br><small>กก./วัน${g.id === 'grass' ? ' โดยประมาณ' : ''}</small></label><span class="num"><input id="fk-${g.id}" data-fed="${g.id}" type="number" min="0" max="150" step="any" inputmode="decimal" placeholder="กก." value="${f[g.id]}"></span></div>`).join('')}
        ${'bag' in f ? bagFields() : ''}</div>` : ''}
      ${info('ใส่น้ำหนักที่ตักให้จริงต่อตัวต่อวัน รวมทุกมื้อ<br>หญ้าในแปลงชั่งไม่ได้ ระบบใส่ค่าประมาณให้ แก้ได้<br>อาหารข้นกระสอบใช้โปรตีนตามข้างถุง และสมมติพลังงาน TDN 70%')}</div>
    <div id="fedOut">${fedOut()}</div></div>`;
  },

  milk() {
    const today = iso(new Date()), list = milkCows();
    return `${topBar('บันทึกรีดนม', 'profile')}
    <div class="card row"><button class="round" id="mdprev" data-act="mday" data-v="-1" aria-label="วันก่อน">${I('back')}</button><input id="mDate" type="date" max="${today}" value="${milkDay}" aria-label="วันที่รีดนม" style="margin:0;text-align:center"><button class="round" id="mdnext" data-act="mday" data-v="1" aria-label="วันถัดไป"${milkDay >= today ? ' disabled' : ''}>${I('go')}</button></div>
    <div class="card hero d" id="milkSum">${milkSum()}</div>
    ${isAdmin() ? `<label class="card row" for="milkPrice"><span class="grow">${lab('coin', 'ราคาขายนม บาท/กก.')}</span><span class="num"><input id="milkPrice" type="number" min="0.01" max="1000" step="any" inputmode="decimal" placeholder="ใส่ราคา" value="${db.milkPrice || ''}"></span></label>` : ''}
    ${list.length ? `<div class="card lines"><div class="mrow nh"><span></span><b class="il">${I('sun')}เช้า</b><b class="il">${I('moon')}เย็น</b></div>${list.map(c => { const x = logOf(c.id) || {}, f = (k, t) => `<input id="m-${k}-${esc(c.id)}" data-milk="${esc(c.id)}" data-k2="${k}" type="number" min="0" max="60" step="any" inputmode="decimal" placeholder="กก." value="${x[k] ?? ''}" aria-label="น้ำนม${t} ${esc(c.tag)} กก.">`;
      return `<div class="mrow"><span><strong>${esc(c.tag)}</strong><small>${esc(c.name)}</small></span>${f('am', 'เช้า')}${f('pm', 'เย็น')}<span class="mcost" id="mc-${esc(c.id)}">${milkCost(c)}</span></div>`; }).join('')}</div>` : `<a class="card row" href="#cowform">${S('milking', 48)}<span class="grow">ยังไม่มีโคที่กำลังรีดนม</span>${I('plus')}</a>`}
    ${info('บันทึกให้อัตโนมัติ ถ้ารอบไหนไม่ได้รีดให้ใส่ 0<br>ต้นทุนต่อนม 1 กก. = ค่าอาหารต่อวัน ÷ น้ำนมที่รีดได้ในวันนั้น นับเฉพาะโคที่กรอกครบทั้งเช้าและเย็น วันย้อนหลังใช้สูตรและราคาปัจจุบัน จึงเป็นค่าประมาณ<br>เงินที่เหลือ = น้ำนม × ราคาขาย − ค่าอาหาร เฉพาะโคที่กรอกครบ ยังไม่หักค่าแรง ค่ายา ค่าไฟ และค่าอาหารโคที่ไม่ได้รีดนม<br>หน้าสูตรและหน้าต้นทุนใช้น้ำนมเฉลี่ยจากบันทึก 7 วันล่าสุดแทนค่าในทะเบียน')}`;
  },

  feeds() {
    const adm = isAdmin(), nm = (calM + 1) % 12, stock = db.ings.filter(g => g.months[calM] && !g.months[nm]), rare = db.ings.filter(g => !g.months[month()]);
    const head = `<h1>วัตถุดิบ</h1><div class="seg four">${[['cal', 'cal', 'ปฏิทิน'], ['season', 'sun', 'ฤดูกาล'], ['px', 'trend', 'กราฟราคา'], ['sup', 'store', 'ร้าน']].map(x => `<button data-act="ftab" data-v="${x[0]}" id="ftab-${x[0]}" aria-pressed="${feedTab === x[0]}">${lab(x[1], x[2])}</button>`).join('')}</div>`;
    if (feedTab === 'season') return head + seasonTab();
    if (feedTab === 'px') return head + priceTab(adm);
    if (feedTab === 'cal') return head + `<div class="cols"><div><div class="card"><div class="row" style="justify-content:space-between"><button class="round" id="mprev" data-act="mon" data-v="11" aria-label="เดือนก่อน">${I('back')}</button><h2>${FULL[calM]}</h2><button class="round" id="mnext" data-act="mon" data-v="1" aria-label="เดือนถัดไป">${I('go')}</button></div>
      <table class="cal"><thead><tr><th><span class="vh">วัตถุดิบ</span></th>${MONTHS.map((_, i) => `<th class="${i === calM ? 'now' : ''}">${i + 1}</th>`).join('')}</tr></thead><tbody>${db.ings.map(g => `<tr><th scope="row" title="${g.name}">${P(g.id, 32)}<span class="vh">${g.name}</span></th>${g.months.map((y, i) => `<td class="${i === calM ? 'now' : ''}"><button data-act="cell" id="c-${g.id}-${i}" data-v="${g.id}" data-m="${i}" aria-pressed="${y}" aria-label="${g.name} ${MONTHS[i]} หาซื้อง่าย"${adm ? '' : ' disabled'}><i></i></button></td>`).join('')}</tr>`).join('')}</tbody></table>
      <p class="key"><span><i class="y"></i>หาง่าย</span><span><i></i>หายาก</span></p>${info((adm ? 'แตะช่องเพื่อสลับหาง่ายหรือหายาก ' : '') + 'ข้อมูลในตารางเป็นตัวอย่าง<br>วัตถุดิบข้นที่โปรตีนไม่ถึง 20% ของวัตถุแห้ง จัดเป็นอาหารพลังงาน')}</div>
      ${stock.length ? `<div class="card lime row">${I('bag')}<b>ควรตุน</b>${stock.map(g => `<span title="${g.name}">${P(g.id, 40)}<span class="vh">${g.name}</span></span>`).join('')}</div>` : ''}</div>
      <div>${rareBox(rare)}<div class="between"><h2>${lab('coin', 'บาท/กก.')}</h2>${adm ? `<a class="round" href="#manage" aria-label="แก้ราคา" title="แก้ราคา">${I('edit')}</a>` : ''}</div>
      <div class="mixgrid prices">${db.ings.map(g => `<div class="mixt">${P(g.id, 52)}<i class="${g.months[calM] ? 'yes' : 'no'}" title="${g.months[calM] ? 'หาง่าย' : 'หายาก'}">${I(g.months[calM] ? 'ok' : 'x')}</i><span>${g.name}</span><b>${fmt(g.price)}</b><small>${F.kindOf(g)}</small></div>`).join('')}</div></div></div>`;
    return head + tiles('supf', [['', I('all'), 'ทั้งหมด'], ...db.ings.map(g => [g.id, P(g.id, 40), g.name])], supF) + '<div class="list">' +
      db.ings.filter(g => !supF || g.id === supF).map(g => {
        const l = db.suppliers.filter(x => x.ing === g.id).sort((a, b) => a.price - b.price);
        return `<div class="card"><div class="row">${P(g.id, 48)}<h3 class="grow">${g.name}</h3></div><div class="lines">${l.map(x => `<div><span class="grow">${esc(x.name)}${x.district ? `<br><small>${esc(x.district)}</small>` : ''}</span><b class="r">${fmt(x.price)} ฿</b>${adm ? `<button class="round s ${x.price === g.price ? 'g' : ''}" data-act="useprice" data-v="${esc(x.id)}"${x.price === g.price ? ' disabled' : ''} aria-label="${x.price === g.price ? 'กำลังใช้ราคานี้' : 'ใช้ราคาของ ' + esc(x.name)}" title="ใช้ราคานี้">${I('ok')}</button><button class="round s bad" data-act="delsup" data-v="${esc(x.id)}" aria-label="ลบ ${esc(x.name)}" title="ลบ">${I('trash')}</button>` : x.price === g.price ? `<span title="กำลังใช้ราคานี้">${I('ok')}</span>` : ''}</div>`).join('') || '<p class="mute">ยังไม่มีร้าน</p>'}</div></div>`;
      }).join('') +
      `</div>${info('ร้านและราคาเป็นข้อมูลสมมติ เรียงจากราคาต่ำไปสูง' + (adm ? ' แตะเครื่องหมายถูกเพื่อใช้ราคาของร้านนั้นคำนวณ' : ''))}${adm ? `<details class="card"><summary>${I('plus')}${I('store')}เพิ่มร้าน</summary><form id="supForm"><div class="two"><label>${lab('store', 'ร้าน')}<input id="sName" required maxlength="60"></label><label>${lab('home', 'อำเภอ')}<input id="sDistrict" maxlength="40"></label><label>${lab('leaf', 'วัตถุดิบ')}<select id="sIng">${opts(db.ings, supF)}</select></label><label>${lab('coin', 'บาท/กก.')}<input id="sPrice" type="number" min="0.01" max="1000" step="any" inputmode="decimal" required></label></div><button class="ghost" style="margin-top:14px">${I('ok')}บันทึก</button></form></details>` : ''}`;
  },

  report() {
    const all = isAdmin(), own = mine(), h = herd(own), st = Object.keys(F.STAGES).filter(k => h.stages[k]).map(k => ({ k, ...h.stages[k] })), mx = Math.max(...st.map(x => x.cost)), nd = needRows(h).sort((a, b) => b.cost - a.cost), rank = h.rows.filter(x => x.r.ok).sort((a, b) => b.r.cost - a.r.cost).slice(0, 5);
    const pick = `<div class="card">${planSeg('hplan')}${stratTiles('hstrat', db.hStrat)}${roughPick('hrough', db.hRough)}</div>`;
    if (!h.counted) return topBar('ต้นทุน', 'profile') + pick + `<p class="card">${own.length ? NOFORMULA : all ? 'ยังไม่มีโค' : 'ยังไม่มีโคที่คุณบันทึก รายงานจะแสดงเมื่อคุณเพิ่มหรือแก้ไขข้อมูลโค'}</p>`;
    return topBar('ต้นทุน', 'profile', `<button class="round g" id="copyBtn" data-act="copy" aria-label="คัดลอกรายงาน" title="คัดลอกรายงาน">${I('copy')}</button>`) + `<div class="cols"><div>
    <div class="card hero d">${all ? '' : `<span class="il">${I('user')}โคที่คุณบันทึก</span>`}<p class="big">${fmt(h.cost)}<small>฿/วัน</small></p><div class="vals"><div>${I('cow')}<b>${h.counted}</b><small>ตัว</small></div><div>${I('coin')}<b>${fmt(h.cost / h.counted)}</b><small>฿/ตัว</small></div><div>${I('drop')}<b>${h.milk ? fmt(h.cost / h.milk) : '–'}</b><small>฿/นม 1 กก.</small></div></div>${h.milk ? info(`ต่อนม 1 กก. รวมค่าอาหารโคทั้งฝูง ถ้าคิดเฉพาะโครีดนม ${fmt(h.milkingCost / h.milk)} บาท`) : ''}</div>
    ${db.milkPrice && h.milk ? `<div class="card hero">${incomeBox(h.milk, h.cost)}${info(`ต่อวัน คิดจากราคาขายนม ${fmt(db.milkPrice)} บาท/กก. หักค่าอาหารของโคทุกตัวในรายงานนี้ ยังไม่หักค่าแรง ค่ายา และค่าไฟ จึงยังไม่ใช่กำไรสุทธิ`)}</div>` : ''}
    ${alertBox(h.failed ? [`ไม่รวมโค ${h.failed} ตัวที่ไม่มีสูตร`] : [])}${pick}
    <div class="card">${st.map(x => barRow(S(x.k, 44), `${F.STAGES[x.k]} ×${x.n}`, `${fmt(x.cost, 0)} ฿`, x.cost / mx * 100)).join('')}</div></div>
    <div><div class="card"><h2>${lab('bag', 'เตรียม 30 วัน')}</h2>${nd.map(n => barRow(P(n.ing.id, 44), `${n.ing.name} <small>${fmt(n.kg * 30, 0)} กก.</small>${n.ing.months[month()] ? '' : ' <i class="mini" title="หายากเดือนนี้">' + I('warn') + '</i>'}`, `${fmt(n.cost * 30, 0)} ฿`, n.cost / nd[0].cost * 100)).join('')}<div class="total"><span>${I('coin')}</span><b>${fmt(h.cost * 30, 0)} ฿</b></div></div>
    <div class="card"><h2>${lab('bars', 'สูงสุด')}</h2>${rank.map(({ cow: c, r }) => barRow(S(r.std.stage, 44), `${esc(c.tag)} ${esc(c.name)}`, `${fmt(r.cost, 0)} ฿`, r.cost / rank[0].r.cost * 100)).join('')}</div></div></div>`;
  },

  profile() {
    const u = me(), adm = isAdmin(), milk = db.cows.filter(milkOn), item = (href, ic, t) => `<a class="card" href="#${href}">${I(ic)}${t}</a>`;
    return `<div class="narrow"><div class="card"><div class="row"><span class="ico">${I(adm ? 'shield' : 'user')}</span><div class="grow"><strong>${esc(u.name)}</strong><br><small>${esc(u.user)} · ${Auth.ROLES[u.role]}</small></div></div><div class="two"><a class="ghost" href="#newpin">${I('key')}เปลี่ยน PIN</a><button class="ghost bad" data-act="logout">${I('out')}ออกจากระบบ</button></div></div>
    <div class="card hero" style="margin-top:16px"><div class="row"><span class="face">${S('milking', 64)}</span><div><strong>ฟาร์มโคนม</strong><br><small>มทร.ล้านนา ลำปาง</small></div></div><div class="vals"><div>${I('cow')}<b>${db.cows.length}</b><small>ตัว</small></div><div>${S('milking', 28)}<b>${milk.length}</b><small>รีดนม</small></div><div>${I('drop')}<b>${fmt(milk.reduce((a, c) => a + milkOf(c), 0), 1)}</b><small>กก./วัน</small></div></div></div>
    <div class="menu">${item('milk', 'pail', 'บันทึกรีดนม')}${item('check', 'check', 'เช็กอาหาร')}${item('report', 'bars', 'ต้นทุน')}${adm ? item('manage', 'db', 'จัดการระบบ') : ''}<button class="card" data-act="gosup">${I('store')}ร้าน</button>${item('basis', 'book', 'เกณฑ์')}${adm ? `<button class="card" data-act="reset">${I('reset')}คืนค่าตัวอย่าง</button>` : ''}</div>
    <footer style="margin-top:20px">ผู้จัดทำ นางสาวพรรณนารา พอใจ</footer>${info('ข้อมูลเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น' + (adm ? ' ปุ่มคืนค่าตัวอย่างจะแทนข้อมูลที่แก้ไว้ทั้งหมด ยกเว้นบัญชีผู้ใช้' : ''))}</div>`;
  },

  manage() {
    const inp = (g, k) => `<input id="${g.id}-${k}" data-ing="${g.id}" data-k="${k}" type="number" min="${k === 'price' ? 0.01 : k === 'dm' ? 1 : 0}" max="${k === 'price' ? 1000 : 100}" step="any" inputmode="decimal" value="${g[k]}" aria-label="${{ price: 'ราคา', dm: 'DM', cp: 'CP', tdn: 'TDN' }[k]} ${g.name}">`;
    const body = {
      price: g => `<div>${P(g.id)}<span class="grow">${g.name}</span><span class="num">${inp(g, 'price')}</span></div>`,
      nut: g => `<div>${P(g.id)}<div class="nut" role="group" aria-label="${g.name}">${inp(g, 'dm')}${inp(g, 'cp')}${inp(g, 'tdn')}</div></div>`,
      use: g => g.type === 'conc' ? `<div>${P(g.id)}<label class="grow" for="${g.id}-on">${g.name}</label><input class="sw" type="checkbox" role="switch" id="${g.id}-on" data-ing="${g.id}" data-k="on"${g.on ? ' checked' : ''}></div>` : ''
    }[manTab] || (() => '');
    const caps = db.ings.filter(g => g.type === 'conc').map(g => `${g.name} ${g.cap}%`).join(', ');
    return `<div class="narrow">${topBar('จัดการระบบ', 'profile')}<div class="seg four" style="margin-block:16px">${[['price', 'coin', 'บาท/กก.'], ['nut', 'flask', 'โภชนะ'], ['use', 'ok', 'เปิดใช้'], ['users', 'user', 'ผู้ใช้งาน']].map(x => `<button data-act="mtab" data-v="${x[0]}" id="mtab-${x[0]}" aria-pressed="${manTab === x[0]}">${lab(x[1], x[2])}</button>`).join('')}</div>${manTab === 'users' ? `<div class="ulist">${usersTab()}</div></div>` : `
    <div class="card lines">${manTab === 'nut' ? '<div><span style="width:48px"></span><div class="nut nh"><b>DM %</b><b>CP %</b><b>TDN %</b></div></div>' : ''}${db.ings.map(body).join('')}</div>${info({ price: 'บันทึกให้อัตโนมัติ', nut: 'CP และ TDN คิดต่อวัตถุแห้ง บันทึกให้อัตโนมัติ', use: `ปิดวัตถุดิบที่ไม่มีใช้ เพดานของส่วนที่ไม่ใช่แร่ธาตุ: ${caps} แร่ธาตุ/พรีมิกซ์คงที่ 2%` }[manTab])}</div>`}`;
  },

  userform() {
    const u = editUser ? auth.list().find(x => x.id === editUser) : null, self = u && u.id === me().id, role = u ? u.role : 'keeper';
    const r = (id, ic) => `<label class="pic"><input class="vh" type="radio" name="role" value="${id}"${id === role ? ' checked' : ''}${self ? ' disabled' : ''}>${I(ic)}<span>${Auth.ROLES[id]}</span></label>`;
    return `<div class="narrow">${topBar(u ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้', 'manage')}<form id="userForm" class="card" style="margin-top:16px" novalidate>
    <label>${lab('user', 'ชื่อ-นามสกุล')}<input id="uName" maxlength="80" autocomplete="off" value="${u ? esc(u.name) : ''}"></label>
    <label>${lab('tag', 'ชื่อผู้ใช้')}<input id="uUser" maxlength="20" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="เช่น staff01" value="${u ? esc(u.user) : ''}"></label>
    <label>${lab('store', 'ตำแหน่ง')}<input id="uPos" maxlength="60" autocomplete="off" value="${u ? esc(u.pos) : ''}"></label>
    ${u ? '' : `<label>${lab('lock', 'PIN 4–6 หลัก')}<input id="uPin" data-pin inputmode="numeric" maxlength="6" autocomplete="off" value="${Auth.newPin()}"></label><small>ระบบสุ่มให้แล้ว แก้เป็นเลขที่จำง่ายได้ แต่ห้ามเลขเรียงหรือเลขซ้ำ</small>`}
    <div class="pics role" role="radiogroup" aria-label="บทบาท">${r('keeper', 'cow')}${r('admin', 'shield')}</div>
    ${info('ผู้ดูแลระบบ จัดการบัญชี สูตร และราคา ดูรายงานทั้งหมด<br>ผู้ดูแลโค จัดการทะเบียนโค คำนวณสูตร ดูรายงานของตนเอง')}
    <p class="err" id="gErr" role="alert"></p><button class="cta">บันทึก${I('ok')}</button></form>
    ${u ? `<div class="menu">${u.locked ? `<button class="card" data-act="uunlock" data-v="${u.id}">${I('lock')}ปลดล็อก</button>` : ''}${self ? '' : `<button class="card" data-act="ureset" data-v="${u.id}">${I('key')}รีเซ็ต PIN</button>`}<button class="card" data-act="urevoke" data-v="${u.id}">${I('out')}ยกเลิกการจดจำทุกเครื่อง</button>${self ? '' : `<button class="card" data-act="uoff" data-v="${u.id}" data-off="${u.off ? '' : 1}">${I('power')}${u.off ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</button>`}</div>` : ''}</div>`;
  },

  basis: () => `${topBar('เกณฑ์และแหล่งอ้างอิง', 'profile')}<div class="cols"><div><div class="card"><h2>อาหารข้นตามระยะโค</h2><table class="t"><thead><tr><th>ระยะ</th><th>กก./วัน</th><th>CP ขั้นต่ำ</th><th>TDN ขั้นต่ำ</th></tr></thead><tbody>${TABLE.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}%</td><td>${r[3]}%</td></tr>`).join('')}</tbody></table><small>CP และ TDN คิดเป็นร้อยละของวัตถุแห้ง</small></div></div>
    <div><div class="card"><h2>วิธีคำนวณ</h2><p><b>FCM 4%</b><br>0.4 × น้ำนม + 15 × (น้ำนม × ไขมันนม% ÷ 100)</p><p><b>วัตถุแห้งที่กิน (DMI)</b><br>น้ำหนักตัว × 3%</p><p><b>แบบหยาบ 60 : ข้น 40 (ข้อมูลภาคสนาม)</b><br>โครีดนมได้อาหารข้น 40% และอาหารหยาบ 60% ของ DMI ส่วนแบบตามน้ำนมใช้ปริมาณในตาราง เกณฑ์ CP และ TDN ของอาหารข้นเหมือนกันทั้งสองแบบ</p><p><b>แบบทุนต่ำ กินหญ้าเอง</b><br>อาหารข้นเท่าแบบ 60:40 อาหารหยาบส่วนหนึ่งวัวแทะเล็มเอง (มิ.ย.–พ.ย. 50% ธ.ค.–พ.ค. 25%) คิด 0 บาท ที่เหลือเสริมด้วยอาหารหยาบที่ถูกที่สุดต่อวัตถุแห้งในเดือนนั้น ไม่ใช้กับลูกโค</p><p><b>วัตถุแห้งอาหารหยาบ</b><br>DMI − วัตถุแห้งอาหารข้น − วัตถุแห้งจากนม ไม่ต่ำกว่า 40% ของ DMI ในโครีดนม และ 0.1 กก. ในระยะอื่น วัตถุแห้งจากนมคิด 0.5 กก./วัน เฉพาะลูกโคต่ำกว่า 3 เดือน</p><p><b>เช็กอาหารที่ให้อยู่</b><br>โครีดนม: พลังงานที่ต้องการ NE<sub>L</sub> = 0.08 × น้ำหนักตัว<sup>0.75</sup> + 0.749 × FCM แล้วแปลงเป็น TDN ด้วย NE<sub>L</sub> = 0.0245 × TDN% − 0.12 (NRC, 2001) โปรตีน = 3.44 กรัม × น้ำหนักตัว<sup>0.75</sup> + 90 กรัม × FCM<br>ระยะอื่นใช้ CP/TDN ของอาหารทั้งมื้อ: ลูกโค 3–6 เดือน 16/66% 6–12 เดือน 13/62% โคสาวและโคท้อง 12.5/62% โคแห้งนม 12/57% ประมาณจากตาราง NRC (2001)<br>ถือว่าพอเมื่อได้ตั้งแต่ 97% กินได้ 95–105% ของ DMI และอาหารข้นไม่เกิน 55% (ลูกโค 75%)</p><p><b>การหาสูตร</b><br>แร่ธาตุคงที่ 2% ส่วนที่เหลือแบ่งทีละ 5% ของส่วนนี้ ตัดสูตรที่เกินเพดาน แล้วเลือกสูตรถูกที่สุดที่ผ่าน CP และ TDN ขั้นต่ำ โดย CP เกินเกณฑ์ไม่เกิน 5 จุด</p></div>
    <div class="card"><h2>รอผู้เชี่ยวชาญยืนยัน</h2><ul><li>ค่าโภชนะและเพดานการใช้วัตถุดิบแต่ละชนิด</li><li>การคิดเกณฑ์ CP และ TDN ต่อวัตถุแห้ง</li><li>TDN 65% ของโคแห้งนม (คู่มือระบุเพียงต่ำกว่า 70%)</li><li>อาหารหยาบขั้นต่ำ 40% ของ DMI ในโครีดนม</li><li>การใช้ค่ากลางของช่วงปริมาณอาหารข้นในคู่มือ</li><li>การใช้ FCM แทนน้ำนมจริงในการคำนวณอาหารข้น</li><li>เกณฑ์เตือนอาหารข้นเกิน 55%</li><li>สัดส่วนหญ้าที่แทะเล็มเอง และค่าโภชนะของหญ้าในแปลง (สมมติ DM 25% CP 8%)</li><li>เกณฑ์ของหน้าเช็กอาหาร โดยเฉพาะโปรตีนและค่าของโคที่ไม่ได้รีดนม และค่าอาหารข้นกระสอบ (สมมติ DM 88% TDN 70%)</li></ul></div>
    <div class="card"><h2>แหล่งอ้างอิง</h2><p>กรมปศุสัตว์. (2567). <a href="https://breeding.dld.go.th/images/Manual/2567/Manual_Dairycattle_67.pdf" target="_blank" rel="noopener">คู่มือปฏิบัติงานโคนม</a></p><p>National Research Council. (2001). <i>Nutrient Requirements of Dairy Cattle</i> (7th rev. ed.). <a href="https://docs.ufpr.br/~freitasjaf/artigos/nrc2001/energia.pdf" target="_blank" rel="noopener">บทพลังงาน</a></p></div></div></div>`
};

/* ---------- ฤดูกาลและกราฟราคา ---------- */
const SEASONS = [['cool', 'moon', 'หนาว', [10, 11, 0, 1]], ['hot', 'sun', 'ร้อน', [2, 3, 4]], ['rain', 'drop', 'ฝน', [5, 6, 7, 8, 9]]];
function seasonTab() {
  const c = db.cows.find(x => x.id === db.sel) || db.cows[0]; if (!c) return '<p class="card">ยังไม่มีโค</p>';
  const plan = F.seasonPlan(engineCow(c), db.ings, strat(db.strat)), top = Math.max(1, ...plan.map(p => p.r ? p.r.cost : 0)), now = month();
  return `<div class="card"><select id="sCow" aria-label="เลือกโค" style="margin:0">${opts(db.cows.map(x => ({ id: x.id, name: `${x.tag} ${x.name}` })), c.id)}</select>${stratTiles('strat', db.strat)}</div>
    <div class="season">${SEASONS.map(([, ic, name, ms]) => { const ok = ms.filter(m => plan[m].r), avg = ok.length ? ok.reduce((a, m) => a + plan[m].r.cost, 0) / ok.length : null;
      return `<div class="card"><div class="between"><h2>${lab(ic, name)}</h2><b>${avg ? 'เฉลี่ย ' + fmt(avg, 0) + ' ฿/วัน' : '–'}</b></div>${ms.map(m => { const p = plan[m];
        return `<div class="smonth${m === now ? ' now' : ''}"><div class="between"><b>${FULL[m]}</b><b>${p.r ? fmt(p.r.cost) + ' ฿' : 'ไม่มีสูตร'}</b></div>${p.r ? meter(p.r.cost / top * 100) + `<div class="sings">${[p.r.rough, ...p.r.items.map(x => x.ing)].map(g => `<span title="${g.name}">${P(g.id, 34)}${p.stock.includes(g) ? `<i class="no">${I('bag')}</i>` : ''}<span class="vh">${g.name}${p.stock.includes(g) ? ' ต้องตุน' : ''}</span></span>`).join('')}</div>` : ''}</div>`; }).join('')}</div>`; }).join('')}</div>
    <p class="key"><span class="il"><i class="no" style="position:static">${I('bag')}</i>ต้องตุนไว้ก่อน เพราะเดือนนั้นหายาก</span></p>
    ${info('เลือกอาหารหยาบและสูตรที่ถูกที่สุดของแต่ละเดือน จากวัตถุดิบที่ปฏิทินระบุว่าหาง่าย ใช้ราคาปัจจุบันทุกเดือน ต้นทุนจึงต่างกันเพราะชนิดวัตถุดิบ ยังไม่รวมราคาที่ขึ้นลงตามฤดู<br>แบ่งฤดูโดยประมาณ: หนาว พ.ย.–ก.พ. ร้อน มี.ค.–พ.ค. ฝน มิ.ย.–ต.ค.')}`;
}
const dayNo = d => Math.round(Date.parse(d) / 864e5), dText = d => { const [y, m, n] = d.split('-').map(Number); return `${n} ${MONTHS[m - 1]} ${(y + 543) % 100}`; };
let pxPlot = null;
function priceTab(adm) {
  const g = ing(pxSel) || db.ings[0], all = pxOf(g.id), last = all[all.length - 1], prev = all[all.length - 2], diff = prev ? last.price - prev.price : 0;
  return tiles('pxsel', db.ings.map(x => [x.id, P(x.id, 40), x.name]), g.id) + `<div class="cols" style="margin-top:16px"><div><div class="card"><div class="between"><h2>${g.name}</h2><span><b class="pxnow">${fmt(last.price)}</b> ฿/กก.</span></div>
    ${prev ? `<p class="il">${diff ? I(diff > 0 ? 'up' : 'down') : ''}${diff ? (diff > 0 ? 'ขึ้น ' : 'ลง ') + fmt(Math.abs(diff)) + ' ฿' : 'ราคาเท่าเดิม'} จาก ${dText(prev.d)}</p>` : ''}
    ${seg('pxdays', [[30, '30 วัน'], [90, '90 วัน'], [365, '1 ปี']].map(([id, name]) => ({ id, name })), pxDays)}${priceChart(all, g)}</div></div>
    <div>${adm ? `<form id="pxForm" class="card"><div class="two"><label>${lab('cal', 'วันที่')}<input id="pxD" type="date" required max="${iso(new Date())}" value="${iso(new Date())}"></label><label>${lab('coin', 'บาท/กก.')}<input id="pxP" type="number" min="0.01" max="1000" step="any" inputmode="decimal" required></label></div><button class="ghost">${I('ok')}บันทึกราคา</button></form>` : ''}
    <div class="card lines">${all.slice(-10).reverse().map(p => { const i = all.indexOf(p), d = i ? p.price - all[i - 1].price : 0; return `<div><span class="grow">${dText(p.d)}</span>${d ? `<span class="il"><span class="vh">${d > 0 ? 'ขึ้น' : 'ลง'}</span>${I(d > 0 ? 'up' : 'down')}${fmt(Math.abs(d))}</span>` : ''}<b class="r">${fmt(p.price)} ฿</b>${adm && all.length > 1 ? `<button class="round s bad" data-act="pxdel" data-v="${p.d}" aria-label="ลบราคาวันที่ ${dText(p.d)}" title="ลบ">${I('trash')}</button>` : ''}</div>`; }).join('')}</div>
    ${info('ระบบเก็บราคาให้ทุกครั้งที่แก้ราคาหรือเลือกราคาร้าน กรอกราคาย้อนหลังได้ วันที่ไม่ได้กรอกถือว่าราคาเท่าครั้งก่อน ราคาที่ใช้คำนวณคือราคาของวันล่าสุด รายการแสดง 10 ครั้งล่าสุด')}</div></div>`;
}
function priceChart(all, g) {
  const end = dayNo(iso(new Date())), from = Math.max(end - pxDays, dayNo(all[0].d)); pxPlot = null;
  if (from >= end || all.length < 2) return '<p class="mute" style="padding:28px 0;text-align:center">ต้องมีราคาอย่างน้อย 2 วัน กราฟจึงจะแสดง</p>';
  const at = n => { let v = all[0].price; for (const p of all) if (dayNo(p.d) <= n) v = p.price; return v; };
  const inside = all.filter(p => dayNo(p.d) > from), vs = [at(from), ...inside.map(p => p.price)], lo0 = Math.min(...vs), hi0 = Math.max(...vs), pad = (hi0 - lo0) * .15 || hi0 * .1, lo = Math.max(0, lo0 - pad), hi = hi0 + pad;
  const X = n => 44 + (n - from) / (end - from) * 264, Y = v => 150 - (v - lo) / (hi - lo) * 136, day = n => dText(new Date(n * 864e5).toISOString().slice(0, 10));
  let path = `M${X(from)} ${Y(vs[0])}`; inside.forEach(p => path += `H${X(dayNo(p.d)).toFixed(1)}V${Y(p.price).toFixed(1)}`); path += `H${X(end)}`;
  pxPlot = { from, end, at, X, Y, day };
  return `<p class="mute" id="pxRead" aria-live="off">แตะกราฟเพื่อดูราคาแต่ละวัน</p><svg id="pxSvg" class="plot" viewBox="0 0 320 178" role="img" aria-label="กราฟราคา${g.name} ${day(from)} ถึง ${day(end)} ต่ำสุด ${fmt(lo0)} สูงสุด ${fmt(hi0)} บาทต่อกิโลกรัม">
    ${[lo, (lo + hi) / 2, hi].map(v => `<path d="M44 ${Y(v)}H308" stroke="#e1eadc"/><text x="38" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('')}
    <path d="${path}" fill="none" stroke="#1d7d55" stroke-width="2" stroke-linejoin="round"/>${inside.length <= 40 ? inside.map(p => `<circle cx="${X(dayNo(p.d))}" cy="${Y(p.price)}" r="4" fill="#1d7d55" stroke="#fff" stroke-width="2"/>`).join('') : ''}
    <g id="pxCross" visibility="hidden"><path d="M0 14V150" stroke="#5a6b61"/><circle r="5" fill="#1c502d" stroke="#fff" stroke-width="2"/></g>
    <text x="44" y="172">${day(from)}</text><text x="308" y="172" text-anchor="end">${day(end)}</text></svg>`;
}
function pxHover(e) {
  const svg = $('pxSvg'); if (!svg || !pxPlot || !svg.contains(e.target)) return;
  const r = svg.getBoundingClientRect(), p = pxPlot, n = Math.round(p.from + Math.max(0, Math.min(1, ((e.clientX - r.left) / r.width * 320 - 44) / 264)) * (p.end - p.from)), v = p.at(n), g = $('pxCross');
  g.setAttribute('visibility', 'visible'); g.firstElementChild.setAttribute('transform', `translate(${p.X(n)} 0)`); g.lastElementChild.setAttribute('transform', `translate(${p.X(n)} ${p.Y(v)})`);
  $('pxRead').innerHTML = `<b>${p.day(n)}</b> ${fmt(v)} ฿/กก.`;
}

/* ---------- รีดนม ---------- */
// เงินที่เหลือหลังหักค่าอาหาร ยังไม่ใช่กำไรสุทธิ
const incomeBox = (kg, cost) => { const inc = kg * db.milkPrice, left = inc - cost; return `<div class="vals income"><div>${I('drop')}<b>${fmt(inc, 0)}</b><small>ขายนม ฿</small></div><div>${I('bag')}<b>${fmt(cost, 0)}</b><small>ค่าอาหาร ฿</small></div><div>${I(left >= 0 ? 'up' : 'down')}<b>${left < 0 ? '−' : ''}${fmt(Math.abs(left), 0)}</b><small>${left >= 0 ? 'เหลือ ฿' : 'ขาดทุน ฿'}</small></div></div>`; };
const logOf = id => db.log.find(x => x.cow === id && x.d === milkDay), full = x => !!x && x.am != null && x.pm != null;
const milkCows = () => db.cows.filter(c => milkOn(c) || logOf(c.id));
const dayRation = c => F.ration(engineCow(c), db.ings, db.hRough, strat(db.hStrat));
function milkCost(c) {
  const x = logOf(c.id); if (!x) return '';
  const t = (x.am || 0) + (x.pm || 0), r = full(x) && t > 0 && milkOn(c) ? dayRation(c) : null;
  return `${lab('drop', fmt(t, 1) + ' กก.')}${r && r.ok ? lab('coin', fmt(r.cost / t) + ' ฿/กก.') : full(x) ? '' : `<small>รอ${x.am == null ? 'เช้า' : 'เย็น'}</small>`}`;
}
function milkSum() {
  let kg = 0, paid = 0, cost = 0, n = 0; const list = milkCows();
  list.forEach(c => { const x = logOf(c.id); if (!x) return; const t = (x.am || 0) + (x.pm || 0); kg += t; if (!full(x)) return; n++; if (!milkOn(c)) return; const r = dayRation(c); if (r.ok) { paid += t; cost += r.cost; } });
  return `<div class="vals"><div>${I('drop')}<b>${fmt(kg, 1)}</b><small>กก.</small></div><div>${I('coin')}<b>${paid ? fmt(cost / paid) : '–'}</b><small>฿/นม 1 กก.</small></div><div>${I('ok')}<b>${n}/${list.length}</b><small>ตัวครบ</small></div></div>${db.milkPrice && paid ? incomeBox(paid, cost) : ''}`;
}
function saveMilk(el) {
  const id = el.dataset.milk, k = el.dataset.k2, v = el.value === '' ? null : +el.value; let x = logOf(id);
  const bad = !el.validity.valid || (v || 0) + (x ? x[k === 'am' ? 'pm' : 'am'] || 0 : 0) > 80;
  el.setAttribute('aria-invalid', bad); if (bad) return false;
  if (!x) { if (v == null) return true; x = { cow: id, d: milkDay, am: null, pm: null }; db.log.push(x); }
  x[k] = v; x.by = me().id; if (x.am == null && x.pm == null) db.log.splice(db.log.indexOf(x), 1);
  trial = null; save(); $('milkSum').innerHTML = milkSum(); milkCows().forEach(c => { const e = $('mc-' + c.id); if (e) e.innerHTML = milkCost(c); });
  return true;
}

function mixTile(g, kg, cost, pct) {
  return `<div class="mixt">${pct ? `<em>${fmt(pct, 1)}%</em>` : ''}${P(g.id, 52)}<span>${g.name}</span><b>${kg} กก.</b><small>${cost} ฿</small></div>`;
}
function cowList(list) {
  if (!list.length) return `<p class="card">${db.cows.length ? 'ไม่พบโค' : 'ยังไม่มีโค กด + เพื่อเพิ่ม'}</p>`;
  return `<div class="list">${list.map(x => {
    const c = x.cow, st = F.stageOf(c), bad = issues(x);
    return `<div class="card row"><button class="cowbtn" data-act="use" data-v="${esc(c.id)}" aria-label="ดูสูตรของ ${esc(c.tag)} ${F.STAGES[st]}${bad.length ? ' ควรตรวจ' : ''}"><span class="face">${S(st, 60)}${bad.length ? `<i class="no" title="${esc(shortW(bad[0]))}">${I('warn')}</i>` : ''}</span><span class="grow"><strong>${esc(c.tag)} ${esc(c.name)}</strong>
      <span class="meta">${val('weight', fmt(c.weight, 0), 'น้ำหนัก กก.')}${milkOn(c) ? val('drop', fmt(c.milk, 1), 'น้ำนม กก./วัน') : ''}${val('coin', x.r.ok ? fmt(x.r.cost, 0) + ' ฿' : '–', 'ค่าอาหารต่อวัน')}</span></span></button>
      <button class="round s" data-act="edit" data-v="${esc(c.id)}" aria-label="แก้ไข ${esc(c.tag)}" title="แก้ไข">${I('edit')}</button></div>`;
  }).join('')}</div>${info(`ค่าอาหารต่อวันคิดจากสูตร${strat(db.hStrat).name} กับ${isLow() ? 'แบบทุนต่ำ กินหญ้าเองและเสริมอาหารหยาบ' : ing(db.hRough).name} เปลี่ยนได้ที่หน้าต้นทุน`)}`;
}
const tidyTag = v => String(v || '').replace(/[\s-]/g, '').toUpperCase(); // รหัสจากเครื่องอ่านอาจมีช่องว่างหรือขีด
const stageRows = h => Object.keys(F.STAGES).filter(s => h.stages[s]).map(s => ({ name: F.STAGES[s], ...h.stages[s] }));
const needRows = h => db.ings.filter(g => h.need[g.id]).map(g => h.need[g.id]);
const validBirth = b => b && b <= iso(new Date()) && ageOf(b) <= 300;
function stageText() {
  const ok = validBirth(draft.birth);
  if (draft.status === 'open' && !ok) return S('heifer', 88) + '<strong>ใส่วันเกิด</strong>';
  const age = ok ? ageOf(draft.birth) : 0;
  const st = F.stageOf({ status: draft.status, age });
  return S(st, 88) + `<span><strong>${F.STAGES[st]}</strong>${ok ? `<br>${ageText(age)}` : ''}</span>`;
}

/* ---------- ฟอร์ม ---------- */
function syncAssess() {
  const bad = badTrial(); if (!$('tStage')) return;
  Object.keys(LIMIT).forEach(k => $('t-' + k) && $('t-' + k).setAttribute('aria-invalid', bad.includes(k)));
  $('tErr').textContent = bad.map(k => `${LIMIT[k][2]}ต้องอยู่ระหว่าง ${LIMIT[k][0]}–${LIMIT[k][1]}`).join(', ');
  const fr = bad.length ? null : myRation(db.strat), s = fr && fr.std, ch = JSON.stringify(trial) !== base, reg = db.cows.find(x => x.id === db.sel), av = reg && milkOn(trial) ? milkAvg(reg) : null;
  $('tStage').innerHTML = s ? `${S(s.stage, 48)}<span><b>${F.STAGES[s.stage]}</b><br>${lab('mix', fmt(s.kg) + ' กก./วัน')}</span><small>CP ≥${s.cp}%<br>TDN ≥${s.tdn}%</small>` : I('warn');
  $('tLack').innerHTML = !fr ? '' : fr.ok ? `<div class="card"><div class="total" style="margin:0"><span class="il">${I('coin')}${byBag() && !bagPrice() ? 'เฉพาะหยาบ' : 'ต่อวัน'}</span><b>${fmt(fr.cost)} ฿</b></div>${byBag() && !bagPrice() ? NOPRICE() : fr.perMilk ? `<p class="mute">${fmt(fr.perMilk)} ฿ ต่อนม 1 กก.</p>` : ''}</div>` : lackBox();
  $('tNote').textContent = ch ? 'ทดลองอยู่ ทะเบียนไม่เปลี่ยน' : av ? `น้ำนมเฉลี่ยจากบันทึก ${av.days} วัน` : ''; $('tReset').style.visibility = ch ? 'visible' : 'hidden';
}
function startForm(id) {
  const c = db.cows.find(x => x.id === id); editId = c ? id : null;
  draft = c ? { ...c, milk: c.milk || '', fat: c.fat || '' } : { tag: '', name: '', birth: '', weight: '', status: 'milking', milk: '', fat: '' };
}
function saveCow(then) {
  const n = k => draft[k] === '' ? NaN : +draft[k], within = (k, a, b) => n(k) >= a && n(k) <= b, m = milkOn(draft), tag = draft.tag.trim(), rfid = tidyTag(draft.rfid), twin = rfid && db.cows.find(x => x.id !== editId && x.rfid === rfid);
  const err = !tag ? 'กรอกเลขหู' : db.cows.some(x => x.id !== editId && x.tag.toLowerCase() === tag.toLowerCase()) ? `มีเลขหู ${tag} อยู่แล้ว`
    : rfid && !/^[0-9A-Z]{4,24}$/.test(rfid) ? 'RFID ต้องเป็นตัวเลขหรือภาษาอังกฤษ 4–24 ตัว' : twin ? `RFID นี้เป็นของ ${twin.tag} อยู่แล้ว`
    : !validBirth(draft.birth) ? 'ตรวจวันเกิด ต้องไม่เป็นวันในอนาคตและอายุไม่เกิน 25 ปี' : !within('weight', 20, 1200) ? 'น้ำหนักต้องอยู่ระหว่าง 20–1200 กก.'
    : m && !within('milk', 0.1, 80) ? 'น้ำนมต้องอยู่ระหว่าง 0.1–80 กก./วัน' : m && !within('fat', 1, 10) ? 'ไขมันนมต้องอยู่ระหว่าง 1–10%' : '';
  $('fErr').textContent = err; if (err) return;
  const c = { id: editId || uid(), tag, rfid, name: draft.name.trim(), birth: draft.birth, weight: n('weight'), status: draft.status, milk: m ? n('milk') : 0, fat: m ? n('fat') : 0, by: draft.by || (editId ? undefined : me().id), ed: me().id, at: iso(new Date()) };
  const i = db.cows.findIndex(x => x.id === editId); if (i < 0) db.cows.push(c); else db.cows[i] = c;
  if (then === 'use') db.sel = c.id;
  trial = null; save(); toast(`บันทึก ${c.tag} แล้ว`); go(then === 'use' ? 'result' : 'cows');
}
function report() {
  const h = herd(mine()), u = me();
  return ['รายงานต้นทุนอาหารโคนม', new Date().toLocaleDateString('th-TH', { dateStyle: 'long' }), `ผู้จัดทำ: ${u.name}${u.role === 'admin' ? '' : ' (เฉพาะโคที่ตนบันทึก)'}`, `${isLow() ? 'วิธีให้อาหาร' : 'ปริมาณอาหารโครีดนม'}: ${PLANS[db.plan]}`, `สูตร: ${strat(db.hStrat).name} / อาหารหยาบ: ${isLow() ? `แทะเล็มเอง ${grazePct()}% (ค่าสมมติ คิด 0 บาท) เสริม${ing(F.cheapRough(db.ings, month())).name} ลูกโคใช้${ing(db.hRough).name}` : ing(db.hRough).name}`, '',
    `ต้นทุน${u.role === 'admin' ? 'ทั้งฝูง' : 'รวม'} ${fmt(h.cost)} บาท/วัน (${h.counted} ตัว)`, `เฉลี่ยต่อตัว ${fmt(h.cost / h.counted)} บาท/วัน`, ...(h.milk ? [`ต่อน้ำนม 1 กก. ${fmt(h.cost / h.milk)} บาท (รวมค่าอาหารทั้งฝูง)`] : []), ...(h.milk && db.milkPrice ? [`ขายนม ${fmt(h.milk * db.milkPrice)} บาท/วัน เหลือหลังหักค่าอาหาร ${fmt(h.milk * db.milkPrice - h.cost)} บาท/วัน (ยังไม่หักต้นทุนอื่น)`] : []),
    ...(h.failed ? [`ไม่รวมโค ${h.failed} ตัวที่ไม่มีสูตรผ่านเกณฑ์`] : []), '', 'ค่าอาหารแยกตามระยะ', ...stageRows(h).map(s => `- ${s.name} ${s.n} ตัว: ${fmt(s.cost)} บาท/วัน`),
    '', 'วัตถุดิบที่ต้องเตรียมใน 30 วัน', ...needRows(h).map(n => `- ${n.ing.name}: ${fmt(n.kg * 30, 1)} กก. (${fmt(n.cost * 30, 0)} บาท)`),
    '', 'คำเตือน: ผลจากต้นแบบที่ใช้ข้อมูลตัวอย่าง ยังไม่ผ่านการตรวจจากผู้เชี่ยวชาญ ห้ามนำสูตรไปให้โคจริง'].join('\n');
}
async function copyReport() {
  const text = report(); let ok = true;
  try { await navigator.clipboard.writeText(text); }
  catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); }
  toast(ok ? 'คัดลอกรายงานแล้ว' : 'คัดลอกไม่สำเร็จ เบราว์เซอร์ไม่อนุญาต');
}

/* ---------- ปุ่มทั้งหมด: คืน true เมื่อต้องวาดหน้าใหม่ ---------- */
const go = h => { if (location.hash === '#' + h) draw(); else location.hash = h; };
const ACT = {
  eye(v, b) { const p = $(v), show = p.type === 'password'; p.type = show ? 'text' : 'password'; b.setAttribute('aria-pressed', show); p.focus(); },
  forgot() { $('gErr').textContent = 'กรุณาติดต่อผู้ดูแลระบบเพื่อรีเซ็ต PIN'; },
  logout() { auth.logout(); draw(); },
  unew() { editUser = null; go('userform'); }, uedit(v) { editUser = v; go('userform'); }, pinok() { newPin = null; return true; },
  uunlock(v) { return done(auth.unlock(v), 'ปลดล็อกแล้ว'); },
  urevoke(v) { return done(auth.revoke(v), 'ทุกเครื่องต้องเข้าสู่ระบบใหม่'); },
  uoff(v, b) { return done(auth.setOff(v, !!b.dataset.off), b.dataset.off ? 'ปิดใช้งานแล้ว ประวัติยังอยู่' : 'เปิดใช้งานแล้ว'); },
  ureset(v) { const u = auth.list().find(x => x.id === v); if (u && confirm(`รีเซ็ต PIN ของ ${u.name}? PIN เดิมจะใช้ไม่ได้ทันที`)) wait(async () => { const r = await auth.resetPin(v); if (r.error) return r.error; newPin = { user: u.user, pin: r.pin }; go('manage'); }); },
  std(v) { stdPick = +v; return true; }, stage(v) { cowStage = v; return true; },
  use(v) { db.sel = v; trial = null; save(); go('result'); },
  edit(v) { startForm(v); go('cowform'); },
  fstatus(v) { draft.status = v; return true; },
  tstatus(v) { trial.status = v; if (v !== 'milking' && days === 305) days = 30; return true; }, treset() { loadTrial(); return true; },
  plan(v) { db.plan = v; save(); return true; }, hplan(v) { db.plan = v; save(); return true; },
  rough(v) {
    if (v === 'grass' && lowPick()) { toast('แบบทุนต่ำรวมกินหญ้าเองไว้แล้ว ถ้าไม่ปล่อยหญ้าให้เปลี่ยนแบบในหน้าดูสูตร'); return; }
    const a = roughTicks(), next = a.includes(v) ? a.filter(x => x !== v) : [...a, v];
    if (!next.length) { toast('ต้องมีอาหารหยาบอย่างน้อย 1 ชนิด'); return; }
    if (lowPick()) db.lowRoughs = next; else db.roughs = isCalf() && db.roughs.includes('grass') ? ['grass', ...next] : next; save(); return true;
  },
  grazepct(v) { db.grazePct = +v; save(); return true; },
  conc(v) { db.noConc = db.noConc.includes(v) ? db.noConc.filter(x => x !== v) : [...db.noConc, v]; save(); return true; },
  concby(v) { db.concBy = v; save(); return true; },
  concall() { db.noConc = []; save(); return true; },
  addconc(v) { db.noConc = db.noConc.filter(x => !v.split(',').includes(x)); save(); return true; }, strat(v) { db.strat = v; save(); return true; },
  result() { const b = badTrial(); if (b.length) $('t-' + b[0]).focus(); else go('result'); },
  heads(v) { heads = Math.max(1, Math.min(999, heads + +v)); return true; }, days(v) { days = +v; return true; },
  ftab(v) { feedTab = v; return true; }, gosup() { feedTab = 'sup'; go('feeds'); }, supf(v) { supF = v; return true; },
  pxsel(v) { pxSel = v; return true; }, pxdays(v) { pxDays = +v; return true; },
  pxdel(v) { const id = ing(pxSel).id, old = db.prices.find(p => p.ing === id && p.d === v); if (!old || pxOf(id).length < 2) return; db.prices.splice(db.prices.indexOf(old), 1); ing(id).price = pxOf(id).pop().price; save(); toast('ลบราคาแล้ว', () => { setPrice(id, old.price, old.d); save(); draw(); }); return true; },
  mday(v) { const [y, m, d] = milkDay.split('-').map(Number), n = iso(new Date(y, m - 1, d + +v)); if (n <= iso(new Date())) milkDay = n; return true; },
  fed(v) {
    const c = fedCow(), f = fedOf(c.id), on = !(v in f);
    if (on) f[v] = v === 'grass' ? Math.round(c.weight * 0.03 * 0.6 * F.grazeShare(month()) / 0.25) : ''; else delete f[v];
    save(); draw(); const el = $(on ? 'fk-' + v : 'fed-' + v); if (el) el.focus({ preventScroll: !on });
  },
  fedclear() { const c = fedCow(), old = db.fed[c.id]; db.fed[c.id] = {}; save(); toast('ล้างรายการแล้ว', () => { db.fed[c.id] = old; save(); draw(); }); return true; },
  fedapply() {
    const c = fedCow(), old = { ...fedOf(c.id) }, r = F.advise(engineCow(c), fedList(c.id), db.ings, month()); if (!r || !r.plan) return;
    const f = fedOf(c.id), add = (id, kg) => { f[id] = Math.round(((+f[id] || 0) + kg) * 100) / 100; };
    r.plan.cuts.forEach(x => { if (x.left) f[x.ing.id] = x.left; else delete f[x.ing.id]; }); r.plan.add.forEach(x => add(x.ing.id, x.kg));
    save(); toast('ปรับรายการแล้ว', () => { db.fed[c.id] = old; save(); draw(); }); return true;
  },
  mon(v) { calM = (calM + +v) % 12; return true; },
  cell(v, b) { const m = ing(v).months, i = +b.dataset.m; m[i] = !m[i]; save(); return true; },
  hstrat(v) { db.hStrat = v; save(); return true; }, hrough(v) { db.hRough = v; save(); return true; },
  mtab(v) { manTab = v; return true; }, copy() { copyReport(); },
  del() { const i = db.cows.findIndex(c => c.id === editId), c = db.cows[i]; db.cows.splice(i, 1); trial = null; save(); go('cows'); toast(`ลบ ${c.tag} แล้ว`, () => { db.cows.splice(i, 0, c); trial = null; save(); draw(); }); },
  useprice(v) { const s = db.suppliers.find(x => x.id === v), g = ing(s.ing), old = g.price; setPrice(g.id, s.price); save(); toast(`ใช้ราคา${g.name} ${fmt(s.price)} บาท/กก.`, () => { setPrice(g.id, old); save(); draw(); }); return true; },
  delsup(v) { const i = db.suppliers.findIndex(x => x.id === v), s = db.suppliers[i]; db.suppliers.splice(i, 1); save(); toast(`ลบ ${s.name} แล้ว`, () => { db.suppliers.splice(i, 0, s); save(); draw(); }); return true; },
  reset() { const old = db; db = sample(); pxStart(); trial = null; save(); toast('คืนข้อมูลตัวอย่างทั้งหมดแล้ว', () => { db = old; trial = null; save(); draw(); }); return true; }
};
const done = (err, ok) => { toast(err || ok); return true; };
// งานที่ต้องคำนวณ PIN ใช้เวลาสั้น ๆ กันกดซ้ำระหว่างรอ
async function wait(fn) {
  if (busy) return; busy = true; app.setAttribute('aria-busy', 'true');
  const show = t => { if ($('gErr')) $('gErr').textContent = t; else if (t) toast(t); }; show('');
  try { const err = await fn(); if (err) show(err); }
  catch { show(window.crypto && crypto.subtle ? 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง' : 'เบราว์เซอร์นี้เข้ารหัส PIN ไม่ได้ กรุณาเปิดเว็บผ่าน https'); }
  busy = false; app.removeAttribute('aria-busy');
}
const twoPins = () => $('gPin').value === $('gPin2').value ? '' : 'PIN ทั้งสองช่องไม่ตรงกัน';
const FORMS = {
  loginForm: () => wait(async () => { if (!$('gUser').value.trim() || !$('gPin').value) return 'กรอกชื่อผู้ใช้และ PIN'; const err = await auth.login($('gUser').value, $('gPin').value, $('gKeep').checked); if (err) { if ($('gPin')) { $('gPin').value = ''; $('gPin').focus(); } return err; } go('home'); }),
  setupForm: () => wait(async () => { const err = Auth.pinError($('gPin').value) || twoPins() || await auth.setup({ name: $('gName').value, user: $('gUser').value }, $('gPin').value); if (err) return err; go('home'); }),
  pinForm: () => wait(async () => { const err = twoPins() || await auth.changePin($('gOld').value, $('gPin').value); if (err) return err; go('profile'); toast('ตั้ง PIN ใหม่แล้ว'); }),
  userForm: () => wait(async () => {
    const pick = document.querySelector('[name=role]:checked'), d = { name: $('uName').value, user: $('uUser').value, pos: $('uPos').value, role: pick.value };
    if (editUser) { const err = auth.update(editUser, d); if (err) return err; toast('บันทึกแล้ว'); }
    else { const r = await auth.add(d, $('uPin').value); if (r.error) return r.error; newPin = { user: d.user.trim(), pin: r.pin }; }
    manTab = 'users'; go('manage');
  })
};
const app = $('app');
// ก่อนทำอะไรทุกครั้ง: ยังล็อกอินอยู่ และเป็นคนเดิมกับที่หน้าจอแสดง
function alive() { auth.touch(); const u = me(); if ((u ? u.id : '') === who) return true; if (who && !u) { draw(); toast('กรุณาเข้าสู่ระบบใหม่'); } else draw(); return false; }
for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, alive, true);
addEventListener('storage', alive); setInterval(() => { const u = me(); if ((u ? u.id : '') !== who) alive(); }, 20e3);
app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]'); if (!b || !alive() || ADMIN_ACTS.includes(b.dataset.act) && !isAdmin()) return;
  const id = b.id; if (ACT[b.dataset.act](b.dataset.v, b)) { draw(); if (id && $(id)) $(id).focus({ preventScroll: true }); }
});
app.addEventListener('input', e => {
  const el = e.target, d = el.dataset; if ('pin' in d) { el.value = el.value.replace(/\D/g, ''); return; }
  if (!alive() || d.k && !isAdmin()) return;
  if (d.milk) saveMilk(el);
  else if (el.id === 'milkPrice') { if (!isAdmin()) return; const ok = el.validity.valid; el.setAttribute('aria-invalid', !ok); if (ok) { db.milkPrice = el.value === '' ? null : +el.value; save(); $('milkSum').innerHTML = milkSum(); } }
  else if (d.fed) { if (checkFed(el)) { fedOf(fedCow().id)[d.fed] = el.value === '' ? '' : +el.value; save(); $('fedOut').innerHTML = fedOut(); } }
  else if (d.bag) {
    if (d.bag === 'name') db.bag.name = el.value; else if (checkFed(el) && (d.bag === 'cost' || el.value !== '')) db.bag[d.bag] = el.value === '' ? '' : +el.value; else return;
    save(); if ($('fedOut')) $('fedOut').innerHTML = fedOut(); else syncAssess();
  }
  else if (el.id === 'cCow') { db.sel = el.value; trial = null; save(); draw(); $('cCow').focus({ preventScroll: true }); }
  else if (el.id === 'sCow') { db.sel = el.value; trial = null; save(); draw(); $('sCow').focus({ preventScroll: true }); }
  else if (d.t) { trial[d.t] = el.value === '' ? '' : +el.value; syncAssess(); }
  else if (d.f) { draft[d.f] = el.value; $('autoStage').innerHTML = stageText(); }
  else if (d.k === 'on') { ing(d.ing).on = el.checked; save(); }
  else if (d.k) { if (checkInput(el)) { if (d.k === 'price') setPrice(d.ing, +el.value); else ing(d.ing)[d.k] = +el.value; save(); } }
  else if (el.id === 'tCow') { db.sel = el.value; loadTrial(); save(); draw(); $('tCow').focus({ preventScroll: true }); }
  else if (el.id === 'cq') {
    cowQ = el.value; const q = cowQ.trim().toLowerCase();
    $('cowList').innerHTML = cowList(herd().rows.filter(({ cow: c }) => (!cowStage || F.stageOf(c) === cowStage) && match(c, q)));
  }
});
app.addEventListener('keydown', e => { if (e.target.id === 'f-rfid' && e.key === 'Enter') e.preventDefault(); }); // เครื่องอ่านส่ง Enter ต่อท้าย อย่าเพิ่งบันทึก
app.addEventListener('change', e => {
  const el = e.target, d = el.dataset;
  if (el.id === 'mDate') { if (el.value && el.validity.valid) milkDay = el.value; draw(); $('mDate').focus({ preventScroll: true }); return; }
  if ((d.fed || d.bag) && (!el.validity.valid || (d.bag === 'cp' || d.bag === 'kg') && el.value === '')) { toast(`ค่าต้องอยู่ระหว่าง ${el.min}–${el.max} จึงใช้ค่าเดิม`); if (alive()) draw(); return; }
  if (d.milk) { if (alive() && !saveMilk(el)) { const x = logOf(d.milk); el.value = x && x[d.k2] != null ? x[d.k2] : ''; el.setAttribute('aria-invalid', false); toast('น้ำนมต้องอยู่ระหว่าง 0–60 กก./รอบ และรวมไม่เกิน 80 กก./วัน จึงใช้ค่าเดิม'); } return; }
  if (!d.k || d.k === 'on' || checkInput(el)) return;
  toast(`ค่าต้องอยู่ระหว่าง ${el.min}–${el.max} จึงใช้ค่าเดิม`); el.value = ing(d.ing)[d.k]; checkInput(el);
});
for (const t of ['pointermove', 'pointerdown']) app.addEventListener(t, pxHover);
app.addEventListener('submit', e => {
  e.preventDefault(); if (!alive()) return;
  if (Object.hasOwn(FORMS, e.target.id)) FORMS[e.target.id]();
  if (e.target.id === 'homeSearch') { const v = tidyTag($('hq').value), hit = v && db.cows.find(c => c.rfid && c.rfid === v); if (hit) { ACT.use(hit.id); return; } cowQ = $('hq').value; cowStage = ''; go('cows'); }
  if (e.target.id === 'cowForm') saveCow(e.submitter ? e.submitter.value : 'save');
  if (e.target.id === 'pxForm' && isAdmin()) { setPrice(pxSel, +$('pxP').value, $('pxD').value); save(); draw(); toast('บันทึกราคาแล้ว'); }
  if (e.target.id === 'supForm' && isAdmin()) {
    const name = $('sName').value.trim(); if (!name) { toast('กรอกชื่อร้าน'); return; }
    db.suppliers.push({ id: uid(), name, district: $('sDistrict').value.trim(), ing: $('sIng').value, price: +$('sPrice').value }); supF = $('sIng').value; save(); draw(); toast(`เพิ่ม ${name} แล้ว`);
  }
});

const NAV = [['home', 'home', 'หน้าหลัก'], ['cows', 'cow', 'โค'], ['assess', 'check', 'สูตร'], ['feeds', 'leaf', 'วัตถุดิบ'], ['profile', 'user', 'ฟาร์ม']];
const PARENT = { check: 'assess', milk: 'profile', cowform: 'cows', result: 'assess', report: 'profile', manage: 'profile', basis: 'profile', userform: 'profile', newpin: 'profile' };
let shown = '';
function draw() {
  const u = me(), uid = u ? u.id : '';
  if (uid !== who) { who = uid; trial = null; draft = null; newPin = null; cowQ = ''; cowStage = ''; manTab = 'price'; $('toast').textContent = ''; } // เปลี่ยนคน ล้างของค้างและปุ่มเลิกทำ
  let id = location.hash.slice(1); if (!Object.hasOwn(PAGES, id)) id = 'home';
  if (!u) id = auth.empty() ? 'setup' : 'login'; else if (id === 'login' || id === 'setup' || ADMIN_PAGES.includes(id) && u.role !== 'admin') id = 'home';
  if (id === 'milk' && shown !== 'milk') milkDay = iso(new Date());
  if (id !== 'manage' && id !== 'userform') newPin = null;
  if (id === 'cowform') { if (!draft) startForm(); } else { draft = null; editId = null; }
  app.innerHTML = PAGES[id]();
  if (id === 'assess') syncAssess();
  const on = PARENT[id] || id, first = !u;
  document.body.classList.toggle('first', first); $('nav').hidden = first;
  $('nav').innerHTML = NAV.map(([h, ic, t]) => `<a href="#${h}" class="${h === 'assess' ? 'mid' : ''}"${h === on ? ' aria-current="page"' : ''}>${I(ic)}${t}</a>`).join('');
  if (shown !== id) scrollTo(0, 0); shown = id;
}
addEventListener('hashchange', draw);
draw();
}