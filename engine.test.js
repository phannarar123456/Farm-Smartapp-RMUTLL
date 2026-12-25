// รัน: node engine.test.js
const assert = require('assert'), F = require('./engine.js');
const near = (a, b, tol = 0.0051) => assert(Math.abs(a - b) <= tol, `${a} != ${b}`);
const cow = { status: 'milking', age: 52, weight: 540, milk: 22, fat: 3.8 };

// ตัวอย่างหัวข้อ 8
const r = F.ration(cow, F.INGREDIENTS, 'silage', F.STRATEGIES[0]);
const want = { cassava: [29.4, 2.73, 21.82], corn: [4.9, 0.45, 5.00], soy: [24.5, 2.27, 43.19], palm: [24.5, 2.27, 14.78], ddgs: [14.7, 1.36, 16.37], mineral: [2, 0.19, 5.57] };
assert.deepStrictEqual(r.items.map(i => i.ing.id).sort(), Object.keys(want).sort());
r.items.forEach(i => { const w = want[i.ing.id]; near(i.pct, w[0]); near(i.kg, w[1]); near(i.cost, w[2]); });
near(r.std.kg, 9.28); near(r.concCost, 106.72); near(r.roughKg, 28.10); near(r.roughCost, 70.25);
near(r.cost, 176.98); near(r.perMilk, 8.04); near(r.f.cp, 21.1, .051); near(r.f.tdn, 74, .051); near(r.totalDm, 16.2);

// ขอบเขตเกณฑ์
const kg = age => F.standard({ status: 'open', age }).kg;
assert.deepStrictEqual([0.4, 0.5, 1, 2, 3, 6, 11.9, 12].map(kg), [0.1, 0.5, 1.25, 1.75, 2.5, 2.25, 2.25, 3.5]);
assert.strictEqual(F.standard({ ...cow, milk: 20 }).cp, 19);
assert.strictEqual(F.standard({ ...cow, milk: 20.1 }).cp, 21);

// ทุกระยะ × ทุกสูตร ต้องผ่านข้อจำกัด
for (const c of [cow, { ...cow, milk: 15 }, { ...cow, status: 'dry' }, { ...cow, status: 'pregnant' }, { ...cow, status: 'open', age: 2 }, { ...cow, status: 'open', age: 8 }])
  for (const s of F.STRATEGIES) {
    const x = F.ration(c, F.INGREDIENTS, 'silage', s);
    assert(x.ok, s.id);
    near(x.items.reduce((a, i) => a + i.pct, 0), 100, 1e-6);
    assert(x.f.cp >= x.std.cp + (s.extraCp || 0) - 1e-6 && x.f.cp <= x.std.cp + 5 + 1e-6 && x.f.tdn >= x.std.tdn - 1e-6);
    x.items.forEach(i => i.ing.cap && assert(i.pct <= i.ing.cap * .98 + 1e-6));
    if (s.maxItems) assert(x.items.length <= s.maxItems + 1);
  }
// ปิดกากถั่วเหลือง: ต้องไม่มีสูตรสำหรับน้ำนมสูง และไม่ล้ม
assert.strictEqual(F.ration(cow, F.INGREDIENTS.map(i => i.id === 'soy' ? { ...i, on: false } : i), 'silage', F.STRATEGIES[0]).ok, false);
assert.strictEqual(F.warnings({ ...cow, milk: 31 }, r).length, 1);
// น้ำนมเฉลี่ยจากบันทึก: 7 วันล่าสุด เฉพาะวันที่ครบสองรอบ
const log = [['a', '2026-03-02', 12, 10], ['a', '2026-02-24', 10, 8], ['a', '2026-02-23', 40, 40], ['a', '2026-03-01', 13, null], ['a', '2026-03-03', 40, 40], ['b', '2026-03-02', 5, 5], ['c', '2026-03-02', 0, 0]].map(([cow, d, am, pm]) => ({ cow, d, am, pm }));
assert.deepStrictEqual(F.milkAverage(log, 'a', '2026-03-02'), { days: 2, kg: 20 });
assert.strictEqual(F.milkAverage(log, 'c', '2026-03-02'), null);
// สัดส่วนรวมของ N-014 และแผนรายเดือน
near(r.cpAll, (r.concShare * r.f.cp + (100 - r.concShare) * r.rough.cp) / 100, 1e-6);
assert.deepStrictEqual(['corn', 'soy', 'ddgs', 'mineral', 'hay'].map(id => F.kindOf(F.INGREDIENTS.find(i => i.id === id))), ['พลังงาน', 'โปรตีน', 'โปรตีน', 'แร่ธาตุ', 'หยาบ']);
const plan = F.seasonPlan(cow, F.INGREDIENTS, F.STRATEGIES[0]);
assert.strictEqual(plan.length, 12);
plan.forEach(p => { assert(p.r); [...p.r.items.map(x => x.ing), p.r.rough].forEach(i => assert(i.months[p.m] || p.stock.includes(i))); });
assert.strictEqual(plan[11].stock.length, 0); assert(plan[6].stock.length > 0);
// แบบ 60:40: โค 500 กก. กินวัตถุแห้ง 15 กก. = หยาบ 9 + ข้น 6
const half = F.ration({ ...cow, weight: 500 }, F.INGREDIENTS, 'silage', { ...F.STRATEGIES[0], plan: 'ratio' });
near(half.totalDm, 15, 1e-9); near(half.concShare, 40, 1e-9); near(half.roughKg * .28, 9, 1e-9); near(half.std.kg * half.f.dm / 100, 6, 1e-9);
near(half.items.reduce((a, i) => a + i.kg, 0), half.std.kg, 1e-9);
const dryCow = { status: 'dry', age: 60, weight: 550, milk: 0, fat: 0 };
near(F.ration(dryCow, F.INGREDIENTS, 'silage', { ...F.STRATEGIES[0], plan: 'ratio' }).std.kg, 3.5, 1e-9);
// ทุนต่ำ: แทะเล็มเองส่วนหนึ่ง เสริมหยาบราคาถูก วัตถุแห้งรวมเท่าเดิม
assert.deepStrictEqual([0, 4, 5, 10, 11].map(F.grazeShare), [.25, .25, .5, .5, .25]);
assert.deepStrictEqual([11, 3, 6].map(m => F.cheapRough(F.INGREDIENTS, m)), ['straw', 'straw', 'napier']);
const low = { ...F.STRATEGIES[0], plan: 'ratio', graze: .25, lowRough: 'straw' }, lo = F.ration({ ...cow, weight: 500 }, F.INGREDIENTS, 'silage', low);
near(lo.totalDm, 15, 1e-9); near(lo.concShare, 40, 1e-9); near(lo.roughKg * .9, 6.75, 1e-9); near(lo.grazeKg * .25, 2.25, 1e-9);
near(lo.roughCost, 18.75, 1e-9); near(lo.concCost, half.concCost, 1e-9); assert(lo.cost < half.cost);
near(lo.cpAll, (6 * lo.f.cp + 6.75 * 3.5 + 2.25 * 8) / 15, 1e-9);
const calfLow = F.ration({ status: 'open', age: 8, weight: 180, milk: 0, fat: 0 }, F.INGREDIENTS, 'silage', low);
assert.strictEqual(calfLow.rough.id, 'silage'); assert.strictEqual(calfLow.grazeKg, 0);
F.seasonPlan(cow, F.INGREDIENTS, low).forEach(p => near(p.r.graze, F.grazeShare(p.m), 1e-9));
// เลือกอาหารหยาบหลายชนิดและเลือกอาหารข้นเอง
const cheap = F.STRATEGIES[0], one = F.ration(cow, F.INGREDIENTS, 'silage', cheap), arr = F.ration(cow, F.INGREDIENTS, ['silage'], cheap), two = F.ration(cow, F.INGREDIENTS, ['silage', 'straw'], cheap);
assert.deepStrictEqual(arr.cost, one.cost); assert.strictEqual(two.roughs.length, 2);
near(two.totalDm, one.totalDm, 1e-9); near(two.roughs[0].kg * .28, two.roughs[1].kg * .9, 1e-9);
near(two.roughCost, two.roughs[0].kg * 2.5 + two.roughs[1].kg * 2.5, 1e-9); near(two.roughCp || two.cpAll, (two.concShare * two.f.cp + (100 - two.concShare) * 5.75) / 100, 1e-6);
const h2 = F.herd([cow], F.INGREDIENTS, ['silage', 'straw'], cheap); near(Object.values(h2.need).reduce((a, x) => a + x.cost, 0), h2.cost, 1e-9);
const pick3 = { ...cheap, only: ['cassava', 'soy', 'palm'] }, p3 = F.ration(cow, F.INGREDIENTS, 'silage', pick3);
assert(p3.ok); assert(p3.items.every(x => ['cassava', 'soy', 'palm', 'mineral'].includes(x.ing.id))); assert(p3.f.price >= one.f.price);
const few = { ...cheap, only: ['cassava', 'corn'] }; assert(!F.ration(cow, F.INGREDIENTS, 'silage', few).ok);
for (const only of [[], ['cassava', 'corn'], ['soy']]) { const add = F.unlock(cow, F.INGREDIENTS, { ...cheap, only }); assert(add.length); assert(F.ration(cow, F.INGREDIENTS, 'silage', { ...cheap, only: only.concat(add.map(i => i.id)) }).ok); }
// อาหารข้นสำเร็จรูป: ปริมาณวัตถุแห้งเท่ากฎ 60:40 และคิดราคาจากกระสอบ
const sack = { id: 'bag', name: 'x', type: 'conc', price: 14, dm: 88, cp: 18 / .88, tdn: 70 }, cc = {}, sb = F.ration({ ...cow, weight: 500 }, F.INGREDIENTS, 'silage', { ...cheap, plan: 'ratio', bag: sack }, cc);
near(sb.std.kg, 6 / .88, 1e-9); near(sb.concCost, 6 / .88 * 14, 1e-9); near(sb.totalDm, 15, 1e-9); near(sb.concShare, 40, 1e-9); near(sb.cpAll, (6 * 18 / .88 + 9 * 8) / 15, 1e-9);
assert.strictEqual(sb.items.length, 1); assert.deepStrictEqual(cc, {});
// กินหญ้าเองทั้งหมด: ไม่มีค่าอาหารหยาบ วัตถุแห้งรวมเท่าเดิม
const allGrass = F.ration({ ...cow, weight: 500 }, F.INGREDIENTS, [], { ...cheap, plan: 'ratio', graze: 1 });
near(allGrass.cost, allGrass.concCost, 1e-9); near(allGrass.totalDm, 15, 1e-9); near(allGrass.grazeKg, 9 / .25, 1e-9); near(allGrass.cpAll, (6 * allGrass.f.cp + 9 * 8) / 15, 1e-9);
assert.strictEqual(allGrass.roughs.length, 0); assert.strictEqual(allGrass.roughKg, 0);
// เช็กอาหารที่ให้จริง
F.simplex([[-1, -1], [1, 0]], [-4, 3], [1, 2]).forEach((v, i) => near(v, [3, 1][i], 1e-9)); // x+y≥4, x≤3 ต่ำสุด x+2y
assert.strictEqual(F.simplex([[1], [-1]], [1, -2], [1]), null);
const I = id => F.INGREDIENTS.find(i => i.id === id), L = o => Object.entries(o).map(([id, kg]) => ({ ing: I(id), kg }));
const nd = F.need(cow), f4 = F.fcm(cow.milk, cow.fat), mw = Math.pow(cow.weight, .75);
near(nd.dmi, cow.weight * .03, 1e-9); near(nd.cp, .00344 * mw + .09 * f4, 1e-9);
near(nd.dmi * (.0245 * nd.tdn / nd.dmi * 100 - .12), .08 * mw + .749 * f4, 1e-9); // แปลงกลับต้องได้ NEL เท่าความต้องการ
// เทียบตาราง NRC (2001): โค 680 กก. นม 25 กก. ไขมัน 4% ใช้ CP 13.7% ของ 21 กก. และนม 35 กก. 14.8% ของ 24.5 กก.
for (const [milk, cp] of [[25, 21 * .137], [35, 24.5 * .148]]) assert(Math.abs(F.need({ ...cow, weight: 680, milk, fat: 4 }).cp / cp - 1) < .06);
assert.strictEqual(F.need({ status: 'open', age: 2, weight: 70 }), null); assert.strictEqual(F.advise({ status: 'open', age: 2, weight: 70 }, [], F.INGREDIENTS, 11), null);
const sm = F.feedSum(L({ silage: 10, soy: 1 })); near(sm.dm, 3.69, 1e-9); near(sm.cp, 2.8 * .08 + .89 * .49, 1e-9); near(sm.cost, 44, 1e-9); near(sm.rough, 2.8, 1e-9);
let planned = 0;
const herdCases = [cow, { ...cow, milk: 12 }, { ...cow, milk: 16, weight: 450 }, { status: 'dry', age: 60, weight: 550, milk: 0, fat: 0 }, { status: 'open', age: 8, weight: 180, milk: 0, fat: 0 }, { status: 'pregnant', age: 22, weight: 400, milk: 0, fat: 0 }];
for (const c of herdCases) for (const o of [{}, { silage: 20 }, { straw: 8 }, { cassava: 5 }, { silage: 30, soy: 2 }, { straw: 5, corn: 8 }, { napier: 60 }, { silage: 60 }]) for (const m of [11, 3, 7]) {
  const a = F.advise(c, L(o), F.INGREDIENTS, m); if (a.ok) continue;
  assert(a.plan, JSON.stringify([c, o, m])); planned++;
  // ทำตามคำแนะนำแล้วเช็กซ้ำต้องผ่าน และสารอาหารครบ
  const kg = { ...o }; a.plan.cuts.forEach(x => kg[x.ing.id] = x.left); a.plan.add.forEach(x => kg[x.ing.id] = (kg[x.ing.id] || 0) + x.kg);
  const b = F.advise(c, L(kg), F.INGREDIENTS, m); assert(b.ok, JSON.stringify([c, o, m, kg, b.state])); assert(b.sum.cp >= b.need.cp * .97 && b.sum.tdn >= b.need.tdn * .97); assert(a.plan.add.length <= 5);
  assert(a.plan.cuts.every(x => x.left >= 0 && x.kg > 0));
}
assert(planned > 50);
const lackE = F.advise({ ...cow, milk: 12 }, L({ straw: 12, soy: 3 }), F.INGREDIENTS, 11).state, lackP = F.advise(cow, L({ silage: 30, cassava: 8 }), F.INGREDIENTS, 11).state;
assert(lackE.energy && !lackE.protein); assert(lackP.protein && !lackP.less);
console.log('ผ่านทั้งหมด');
