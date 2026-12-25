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
console.log('ผ่านทั้งหมด');
