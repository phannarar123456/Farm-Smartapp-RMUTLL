/* สูตรคำนวณทั้งหมด (หัวข้อ 3–7 และ 9 ของเอกสารต้นแบบ) ไม่แตะหน้าเว็บ จึงทดสอบแยกได้ */
(function (root) {
  'use strict';
  const M = (...a) => Array.from({ length: 12 }, (_, i) => a.includes(i + 1));
  const ALL = Array(12).fill(true);

  // cap = เพดาน % ของส่วน 98%
  const INGREDIENTS = [
    { id: 'napier', name: 'หญ้าเนเปียร์สด', type: 'rough', price: 1.2, dm: 20, cp: 9, tdn: 55, months: M(6, 7, 8, 9, 10, 11) },
    { id: 'silage', name: 'ข้าวโพดหมัก', type: 'rough', price: 2.5, dm: 28, cp: 8, tdn: 63, months: M(9, 10, 11, 12, 1, 2) },
    { id: 'hay', name: 'หญ้าแห้ง', type: 'rough', price: 6, dm: 88, cp: 7, tdn: 53, months: M(11, 12, 1, 2, 3) },
    { id: 'straw', name: 'ฟางข้าว', type: 'rough', price: 2.5, dm: 90, cp: 3.5, tdn: 45, months: M(11, 12, 1, 2, 5) },
    { id: 'cassava', name: 'มันเส้น', type: 'conc', price: 8, dm: 88, cp: 2.5, tdn: 78, cap: 45, on: true, months: M(11, 12, 1, 2, 3, 4) },
    { id: 'corn', name: 'ข้าวโพดบด', type: 'conc', price: 11, dm: 88, cp: 9, tdn: 85, cap: 60, on: true, months: M(9, 10, 11, 12, 1) },
    { id: 'soy', name: 'กากถั่วเหลือง', type: 'conc', price: 19, dm: 89, cp: 49, tdn: 80, cap: 35, on: true, months: ALL },
    { id: 'bran', name: 'รำละเอียด', type: 'conc', price: 12, dm: 90, cp: 13, tdn: 75, cap: 25, on: true, months: M(11, 12, 1, 2, 5) },
    { id: 'palm', name: 'กากเนื้อในปาล์ม', type: 'conc', price: 6.5, dm: 93, cp: 15, tdn: 65, cap: 25, on: true, months: ALL },
    { id: 'ddgs', name: 'ดีดีจีเอส', type: 'conc', price: 12, dm: 89, cp: 29, tdn: 79, cap: 20, on: true, months: ALL },
    { id: 'mineral', name: 'แร่ธาตุ/พรีมิกซ์', type: 'fixed', price: 30, dm: 97, cp: 0, tdn: 0, months: ALL }
  ];
  const STATUS = { milking: 'กำลังรีดนม', dry: 'แห้งนม', pregnant: 'โคสาวตั้งท้อง', open: 'ยังไม่ตั้งท้อง' };
  const STAGES = { calf: 'ลูกโค', heifer: 'โครุ่น–โคสาว', pregnant: 'โคสาวท้อง', milking: 'โครีดนม', dry: 'โคแห้งนม' };
  const STRATEGIES = [
    { id: 'cheap', name: 'ต้นทุนต่ำสุด', note: 'ราคาต่อ กก. ต่ำสุดที่ผ่านเกณฑ์' },
    { id: 'easy', name: 'ผสมง่าย', note: 'ไม่เกิน 3 ชนิด ไม่นับแร่ธาตุ', maxItems: 3 },
    { id: 'protein', name: 'โปรตีนเผื่อ 1%', note: 'CP สูงกว่าเกณฑ์อย่างน้อย 1 จุด', extraCp: 1 }
  ];

  const stageOf = c => c.status === 'open' ? (c.age < 12 ? 'calf' : 'heifer') : c.status;
  const fcm = (milk, fat) => 0.4 * milk + 15 * (milk * fat / 100);

  function standard(c) {
    const s = stageOf(c), a = c.age;
    if (s === 'calf') {
      const kg = a < 0.5 ? 0.1 : a < 1 ? 0.5 : a < 2 ? 1.25 : a < 3 ? 1.75 : a < 6 ? 2.5 : 2.25;
      return { stage: s, kg, cp: a < 3 ? 18 : 16, tdn: 70 };
    }
    if (s === 'milking') {
      const hi = c.milk > 20;
      return { stage: s, kg: fcm(c.milk, c.fat) / (hi ? 2.3 : 2), cp: hi ? 21 : 19, tdn: 72 };
    }
    return s === 'dry' ? { stage: s, kg: 3.5, cp: 12, tdn: 65 } : { stage: s, kg: 3.5, cp: 16, tdn: 70 };
  }

  const FIXED = 2, STEPS = 20, EPS = 1e-9;
  // ไล่ทุกส่วนผสมทีละ 5% ของส่วน 98% แล้วเก็บสูตรที่ถูกที่สุดที่ผ่านเกณฑ์
  function formulate(ings, std, strat) {
    const min = ings.find(i => i.type === 'fixed');
    const L = ings.filter(i => i.type === 'conc' && i.on);
    const max = L.map(i => Math.min(STEPS, Math.floor(i.cap / 5 + EPS)));
    const room = L.map((_, k) => max.slice(k).reduce((a, b) => a + b, 0));
    const share = (100 - FIXED) / STEPS / 100, f = FIXED / 100;
    const n = Array(L.length).fill(0);
    const limit = strat.maxItems || Infinity, cpMin = std.cp + (strat.extraCp || 0);
    let best = null;
    (function go(k, left, used, dm, cp, tdn, price) {
      if (best && price >= best.price - EPS) return;
      if (left === 0) {
        const c = cp / dm, t = tdn / dm;
        if (c >= cpMin - EPS && c <= std.cp + 5 + EPS && t >= std.tdn - EPS)
          best = { n: n.slice(), price, dm: dm * 100, cp: c, tdn: t };
        return;
      }
      if (k === L.length || room[k] < left) return;
      const i = L[k];
      for (let q = Math.min(max[k], left); q >= 0; q--) {
        if (q && used >= limit) continue;
        const w = q * share, d = w * i.dm / 100;
        n[k] = q;
        go(k + 1, left - q, used + (q ? 1 : 0), dm + d, cp + d * i.cp, tdn + d * i.tdn, price + w * i.price);
      }
      n[k] = 0;
    })(0, STEPS, 0, f * min.dm / 100, f * min.dm / 100 * min.cp, f * min.dm / 100 * min.tdn, f * min.price);
    if (!best) return null;
    const items = L.map((i, k) => ({ ing: i, pct: best.n[k] * share * 100 })).filter(x => x.pct > 0);
    items.push({ ing: min, pct: FIXED });
    return { items, price: best.price, dm: best.dm, cp: best.cp, tdn: best.tdn };
  }

  // ทุนต่ำ: วัวแทะเล็มเองส่วนหนึ่งของอาหารหยาบ หน้าฝนหญ้ามากกว่า (สัดส่วนและโภชนะหญ้าเป็นค่าสมมติ รอผู้เชี่ยวชาญยืนยัน)
  const GRASS = { dm: 25, cp: 8 };
  const grazeShare = m => m >= 5 && m <= 10 ? 0.5 : 0.25;
  // อาหารหยาบที่ถูกที่สุดต่อวัตถุแห้งในเดือนนั้น
  const cheapRough = (ings, m) => {
    const l = ings.filter(i => i.type === 'rough'), easy = l.filter(i => i.months[m]);
    return (easy.length ? easy : l).slice().sort((a, b) => a.price / a.dm - b.price / b.dm)[0].id;
  };

  // strat.graze = สัดส่วนอาหารหยาบที่แทะเล็มเอง, strat.lowRough = อาหารหยาบที่ใช้เสริมแทน roughId (ไม่ใช้กับลูกโค)
  // strat.plan = 'ratio': โครีดนมได้อาหารข้น 40% หยาบ 60% ของวัตถุแห้ง (ข้อมูลภาคสนาม) ถ้าไม่ระบุใช้ปริมาณตามน้ำนมจากคู่มือ
  function ration(cow, ings, roughId, strat, cache) {
    let std = standard(cow); const manualKg = std.kg, key = [std.cp, std.tdn, strat.id].join();
    let f = cache && cache[key];
    if (f === undefined) { f = formulate(ings, std, strat); if (cache) cache[key] = f; }
    if (!f) return { std, ok: false };
    if (strat.plan === 'ratio' && std.stage === 'milking') std = { ...std, kg: cow.weight * 0.03 * 0.4 / (f.dm / 100) };
    const calf = std.stage === 'calf', graze = calf ? 0 : strat.graze || 0;
    const rough = ings.find(i => i.id === (!calf && strat.lowRough || roughId));
    const items = f.items.map(x => { const kg = std.kg * x.pct / 100; return { ing: x.ing, pct: x.pct, kg, cost: kg * x.ing.price }; });
    const dmi = cow.weight * 0.03, concDm = std.kg * f.dm / 100;
    const milkDm = std.stage === 'calf' && cow.age < 3 ? 0.5 : 0;
    const roughDm = Math.max(dmi - concDm - milkDm, std.stage === 'milking' ? 0.4 * dmi : 0.1);
    const grazeDm = roughDm * graze, roughKg = (roughDm - grazeDm) / (rough.dm / 100), totalDm = concDm + milkDm + roughDm;
    const concCost = std.kg * f.price, roughCost = roughKg * rough.price, cost = concCost + roughCost;
    const milk = std.stage === 'milking' ? cow.milk : 0;
    return { std, manualKg, ok: true, f, items, rough, roughKg, roughCost, graze, grazeKg: grazeDm / (GRASS.dm / 100), concCost, cost, dmi, totalDm,
      concShare: concDm / totalDm * 100, cpAll: (concDm * f.cp + (roughDm - grazeDm) * rough.cp + grazeDm * GRASS.cp) / (concDm + roughDm), dmPctBw: totalDm / cow.weight * 100,
      milk, perMilk: milk > 0 ? cost / milk : null, perLactation: milk > 0 ? cost * 305 : null };
  }

  function warnings(cow, r) {
    const w = [], s = stageOf(cow), young = s === 'calf' && cow.age < 3;
    if (s === 'milking' && cow.milk > 30) w.push('น้ำนมเกิน 30 กก./วัน อยู่นอกช่วงของคู่มือ ควรให้ผู้เชี่ยวชาญกำหนดสูตร');
    if (s === 'milking' && cow.milk < 10) w.push('น้ำนมต่ำกว่า 10 กก./วัน อยู่นอกช่วงของคู่มือ ใช้เกณฑ์ช่วง 10–20 กก. แทน');
    if (r.ok && r.concShare > 55 && !young) w.push(`อาหารข้นคิดเป็น ${r.concShare.toFixed(0)}% ของวัตถุแห้ง (เกิน 55%) เสี่ยงต่อภาวะกรดในกระเพาะหมัก ควรปรึกษาผู้เชี่ยวชาญ`);
    if (cow.status !== 'open' && cow.age < 15) w.push('อายุไม่สอดคล้องกับสถานะการผลิต');
    if (young) w.push('ลูกโคต้องได้น้ำนมประมาณ 4 กก./วันด้วย และค่านมยังไม่รวมในต้นทุน');
    return w;
  }

  function herd(cows, ings, roughId, strat) {
    const cache = {}, stages = {}, need = {};
    const t = { rows: [], cost: 0, milk: 0, milkingCost: 0, counted: 0, failed: 0, stages, need };
    const add = (ing, kg, cost) => { const n = need[ing.id] || (need[ing.id] = { ing, kg: 0, cost: 0 }); n.kg += kg; n.cost += cost; };
    cows.forEach(cow => {
      const r = ration(cow, ings, roughId, strat, cache);
      t.rows.push({ cow, r });
      if (!r.ok) { t.failed++; return; }
      t.counted++; t.cost += r.cost; t.milk += r.milk;
      if (r.std.stage === 'milking') t.milkingCost += r.cost;
      const s = stages[r.std.stage] || (stages[r.std.stage] = { n: 0, cost: 0 });
      s.n++; s.cost += r.cost;
      r.items.forEach(i => add(i.ing, i.kg, i.cost));
      add(r.rough, r.roughKg, r.roughCost);
    });
    return t;
  }

  // น้ำนมเฉลี่ยต่อวันจากบันทึก 7 วันล่าสุด (รวมวันนี้) นับเฉพาะวันที่มีครบทั้งเช้าและเย็น
  // log: [{ cow, d: 'YYYY-MM-DD', am, pm }] คืน null เมื่อไม่มีวันที่ครบ
  function milkAverage(log, id, today) {
    const [y, m, d] = today.split('-').map(Number), from = new Date(Date.UTC(y, m - 1, d - 6)).toISOString().slice(0, 10);
    const l = log.filter(x => x.cow === id && x.d >= from && x.d <= today && x.am != null && x.pm != null && x.am + x.pm >= 0.1);
    return l.length ? { days: l.length, kg: Math.round(l.reduce((a, x) => a + x.am + x.pm, 0) / l.length * 10) / 10 } : null;
  }

  // กลุ่มวัตถุดิบ: CP ต่ำกว่า 20% ของวัตถุแห้งถือเป็นแหล่งพลังงาน (ข้อมูลภาคสนามข้อ 10)
  const kindOf = i => i.type === 'rough' ? 'หยาบ' : i.type === 'fixed' ? 'แร่ธาตุ' : i.cp < 20 ? 'พลังงาน' : 'โปรตีน';

  // สูตรถูกสุดของแต่ละเดือน ใช้ของที่หาง่ายก่อน ถ้าทำสูตรไม่ได้จึงใช้ของหายากและแจ้งว่าต้องตุน (stock)
  function seasonPlan(cow, ings, base) {
    const cheapest = (list, m, easyRough) => {
      const strat = { ...base, lowRough: null, graze: base.graze ? grazeShare(m) : 0 }, cache = {}, ok = i => i.months[m];
      const rs = list.filter(i => i.type === 'rough' && (!easyRough || ok(i))).map(i => ration(cow, list, i.id, strat, cache)).filter(r => r.ok);
      return rs.sort((a, b) => a.cost - b.cost)[0];
    };
    return Array.from({ length: 12 }, (_, m) => {
      const easy = ings.map(i => i.type === 'conc' && !i.months[m] ? { ...i, on: false } : i);
      const r = cheapest(easy, m, true) || cheapest(easy, m, false) || cheapest(ings, m, true) || cheapest(ings, m, false);
      return r ? { m, r, stock: [...r.items.map(x => x.ing), r.rough].filter(i => !i.months[m]) } : { m, r: null, stock: [] };
    });
  }

  const api = { grazeShare, cheapRough, kindOf, seasonPlan, milkAverage, INGREDIENTS, STATUS, STAGES, STRATEGIES, stageOf, fcm, standard, formulate, ration, warnings, herd };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Feed = api;
})(typeof window !== 'undefined' ? window : globalThis);
