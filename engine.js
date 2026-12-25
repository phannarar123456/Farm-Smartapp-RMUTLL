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
    const L = ings.filter(i => i.type === 'conc' && i.on && (!strat.only || strat.only.includes(i.id)));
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

  // roughId และ strat.lowRough เป็นรหัสเดียวหรือหลายรหัสก็ได้ หลายชนิดแบ่งวัตถุแห้งเท่ากัน strat.only = อาหารข้นที่ให้ใช้ (ไม่ใส่ = ทุกชนิดที่เปิด)
  // strat.graze = สัดส่วนอาหารหยาบที่แทะเล็มเอง, strat.lowRough = อาหารหยาบที่ใช้เสริมแทน roughId (ไม่ใช้กับลูกโค)
  // strat.plan = 'ratio': โครีดนมได้อาหารข้น 40% หยาบ 60% ของวัตถุแห้ง (ข้อมูลภาคสนาม) ถ้าไม่ระบุใช้ปริมาณตามน้ำนมจากคู่มือ
  function ration(cow, ings, roughId, strat, cache) {
    let std = standard(cow); const manualKg = std.kg, key = [std.cp, std.tdn, strat.id].join();
    let f = cache && cache[key];
    if (strat.bag) f = { items: [{ ing: strat.bag, pct: 100 }], price: strat.bag.price, dm: strat.bag.dm, cp: strat.bag.cp, tdn: strat.bag.tdn }; // อาหารข้นสำเร็จรูป ไม่ต้องหาสูตร
    if (f === undefined) { f = formulate(ings, std, strat); if (cache) cache[key] = f; }
    if (!f) return { std, ok: false };
    if (strat.plan === 'ratio' && std.stage === 'milking') std = { ...std, kg: cow.weight * 0.03 * 0.4 / (f.dm / 100) };
    const calf = std.stage === 'calf', want = calf ? 0 : strat.graze || 0;
    const pick = [].concat(!calf && strat.lowRough || roughId), rs = ings.filter(i => pick.includes(i.id)), rough = rs[0], roughCp = rs.reduce((a, i) => a + i.cp, 0) / (rs.length || 1), graze = rs.length ? want : 1; // ไม่มีของเสริม = กินหญ้าเองทั้งหมด
    const items = f.items.map(x => { const kg = std.kg * x.pct / 100; return { ing: x.ing, pct: x.pct, kg, cost: kg * x.ing.price }; });
    const dmi = cow.weight * 0.03, concDm = std.kg * f.dm / 100;
    const milkDm = std.stage === 'calf' && cow.age < 3 ? 0.5 : 0;
    const roughDm = Math.max(dmi - concDm - milkDm, std.stage === 'milking' ? 0.4 * dmi : 0.1);
    const grazeDm = roughDm * graze, totalDm = concDm + milkDm + roughDm;
    const roughs = rs.map(ing => { const kg = (roughDm - grazeDm) / rs.length / (ing.dm / 100); return { ing, kg, cost: kg * ing.price }; });
    const roughKg = roughs.reduce((a, x) => a + x.kg, 0), roughCost = roughs.reduce((a, x) => a + x.cost, 0);
    const concCost = std.kg * f.price, cost = concCost + roughCost;
    const milk = std.stage === 'milking' ? cow.milk : 0;
    return { std, manualKg, ok: true, f, items, rough, roughs, roughKg, roughCost, graze, grazeKg: grazeDm / (GRASS.dm / 100), concCost, cost, dmi, totalDm,
      concShare: concDm / totalDm * 100, cpAll: (concDm * f.cp + (roughDm - grazeDm) * roughCp + grazeDm * GRASS.cp) / (concDm + roughDm), dmPctBw: totalDm / cow.weight * 100,
      milk, perMilk: milk > 0 ? cost / milk : null, perLactation: milk > 0 ? cost * 305 : null };
  }

  // เลือกอาหารข้นไว้แล้วทำสูตรไม่ได้: หาวัตถุดิบน้อยชนิดที่สุด (ไม่เกิน 3) ที่ติ๊กเพิ่มแล้วผ่านเกณฑ์ เลือกชุดที่ถูกที่สุด
  function unlock(cow, ings, strat) {
    const std = standard(cow), only = strat.only || [], more = ings.filter(i => i.type === 'conc' && i.on && !only.includes(i.id));
    const sets = (n, from) => n ? more.slice(from).flatMap((x, i) => sets(n - 1, from + i + 1).map(r => [x, ...r])) : [[]];
    for (let n = 1; n <= 3; n++) {
      const hit = sets(n, 0).map(add => ({ add, f: formulate(ings, std, { ...strat, only: only.concat(add.map(i => i.id)) }) })).filter(x => x.f).sort((a, b) => a.f.price - b.f.price)[0];
      if (hit) return hit.add;
    }
    return null;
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
      r.roughs.forEach(x => add(x.ing, x.kg, x.cost));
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

  /* ---------- เช็กอาหารที่ให้จริง ---------- */
  // ความต้องการต่อวันของอาหารทั้งมื้อ (กก. วัตถุแห้ง) ลูกโคต่ำกว่า 3 เดือนคืน null เพราะกินนมเป็นหลัก
  // โครีดนม: พลังงานตามสมการ NRC (2001) NEL = 0.08×นน.^0.75 + 0.749×FCM และ NEL ต่อ กก. = 0.0245×TDN% − 0.12
  // โปรตีน = 3.44 กรัม×นน.^0.75 + 90 กรัม×FCM ระยะอื่นใช้ค่าประมาณจากตาราง NRC (2001)
  function need(cow) {
    const s = stageOf(cow), dmi = cow.weight * 0.03, mw = Math.pow(cow.weight, 0.75);
    if (s === 'calf' && cow.age < 3) return null;
    let cp, tdn;
    if (s === 'milking') {
      const f = fcm(cow.milk, cow.fat);
      cp = 0.00344 * mw + 0.09 * f; tdn = ((0.08 * mw + 0.749 * f) / dmi + 0.12) / 0.0245 / 100 * dmi;
    } else {
      const [c, t] = s === 'dry' ? [12, 57] : s === 'calf' ? (cow.age < 6 ? [16, 66] : [13, 62]) : [12.5, 62];
      cp = dmi * c / 100; tdn = dmi * t / 100;
    }
    return { stage: s, dmi, cp, tdn, concMax: s === 'calf' ? 0.75 : 0.55 };
  }

  // list: [{ ing, kg }] น้ำหนักที่ตักจริงต่อวัน
  function feedSum(list) {
    const t = { dm: 0, cp: 0, tdn: 0, rough: 0, concKg: 0, cost: 0 };
    list.forEach(({ ing, kg }) => {
      const d = kg * ing.dm / 100;
      t.dm += d; t.cp += d * ing.cp / 100; t.tdn += d * ing.tdn / 100; t.cost += kg * (ing.price || 0);
      if (ing.type === 'rough') t.rough += d; else t.concKg += kg;
    });
    return t;
  }

  // ต่ำสุดของ c·x เมื่อ A·x ≤ b และ x ≥ 0 (ซิมเพล็กซ์สองเฟส) คืน null ถ้าไม่มีคำตอบ
  function simplex(A, b, c) {
    const m = b.length, n = c.length, B = [], N = [], D = A.map((r, i) => [...r, -1, b[i]]);
    for (let i = 0; i < m; i++) B[i] = n + i;
    for (let j = 0; j < n; j++) N[j] = j;
    N[n] = -1; D.push([...c, 0, 0], [...Array(n).fill(0), 1, 0]);
    const pivot = (r, s) => {
      const inv = 1 / D[r][s];
      for (let i = 0; i < m + 2; i++) if (i !== r && Math.abs(D[i][s]) > EPS) { const q = D[i][s] * inv; for (let j = 0; j < n + 2; j++) if (j !== s) D[i][j] -= D[r][j] * q; D[i][s] = -q; }
      for (let j = 0; j < n + 2; j++) if (j !== s) D[r][j] *= inv;
      D[r][s] = inv; [B[r], N[s]] = [N[s], B[r]];
    };
    const solve = phase => {
      const x = phase === 1 ? m + 1 : m;
      for (let it = 0; it < 500; it++) {
        let s = -1;
        for (let j = 0; j <= n; j++) if (!(phase === 2 && N[j] === -1) && D[x][j] < -EPS && (s < 0 || N[j] < N[s])) s = j;
        if (s < 0) return true;
        let r = -1;
        for (let i = 0; i < m; i++) if (D[i][s] > EPS) { const q = r < 0 ? 1 : D[i][n + 1] / D[i][s] - D[r][n + 1] / D[r][s]; if (r < 0 || q < -EPS || Math.abs(q) <= EPS && B[i] < B[r]) r = i; }
        if (r < 0) return false;
        pivot(r, s);
      }
      return false;
    };
    let r = 0; for (let i = 1; i < m; i++) if (D[i][n + 1] < D[r][n + 1]) r = i;
    if (D[r][n + 1] < -EPS) {
      pivot(r, n);
      if (!solve(1) || D[m + 1][n + 1] < -1e-7) return null;
      const i = B.indexOf(-1); if (i >= 0) { let s = 0; for (let j = 1; j <= n; j++) if (Math.abs(D[i][j]) > Math.abs(D[i][s])) s = j; pivot(i, s); }
    }
    if (!solve(2)) return null;
    const x = Array(n).fill(0); B.forEach((v, i) => { if (v >= 0 && v < n) x[v] = D[i][n + 1]; });
    return x;
  }

  // บอกว่าขาดอะไร และหาของราคาถูกมาเติม ถ้ากินเต็มท้องแล้วจึงให้ลดของเดิมบางอย่าง (น้อยที่สุด)
  const OKAY = 0.97, FULL_LO = 0.95, FULL_HI = 1.05, MINERAL = 0.3; // แร่ธาตุไม่แนะนำให้ลดต่ำกว่า 0.3 กก.
  function judge(n, s) {
    return { energy: s.tdn < n.tdn * OKAY, protein: s.cp < n.cp * OKAY, less: s.dm < n.dmi * FULL_LO, more: s.dm > n.dmi * FULL_HI + EPS, acid: s.dm > 0 && (s.dm - s.rough) / s.dm > n.concMax + EPS };
  }
  function advise(cow, list, ings, m) {
    const n = need(cow); if (!n) return null;
    list = list.filter(x => x.kg > 0);
    const sum = feedSum(list), state = judge(n, sum), ok = !Object.values(state).some(Boolean), res = { need: n, sum, state, ok, plan: null };
    if (ok) return res;
    const std = standard(cow).kg, up = x => Math.ceil(x * 10 - 1e-6) / 10;
    const had = Object.fromEntries(list.map(x => [x.ing.id, x.kg]));
    const search = pool => {
      let best = null;
      const fits = adds => {
        const s = feedSum(list.concat(adds));
        if (s.tdn < n.tdn - EPS || s.cp < n.cp - EPS || Object.values(judge(n, s)).some(Boolean)) return;
        const room = Math.max(std, s.concKg);
        if (adds.some(a => a.ing.cap && (had[a.ing.id] || 0) + a.kg > room * a.ing.cap / 100 + 0.05)) return;
        const score = s.cost * (adds.length > 1 ? 1.03 : 1); // ใช้ของน้อยชนิดถ้าราคาใกล้กัน
        if (!best || score < best.score - EPS) best = { score, adds, after: s };
      };
      // ปริมาณน้อยสุดของ b ที่ทำให้ครบทุกอย่าง
      const fill = (b, s) => {
        let x = Math.max(0, n.dmi * FULL_LO - s.dm);
        for (const [k, p] of [['cp', b.cp], ['tdn', b.tdn]]) { const d = n[k] - s[k]; if (d > EPS) { if (!p) return null; x = Math.max(x, d / (p / 100)); } }
        if (b.type === 'rough') x = Math.max(x, ((1 - n.concMax) * s.dm - s.rough) / n.concMax);
        return s.dm + x > n.dmi * FULL_HI + 0.1 ? null : up(x / (b.dm / 100));
      };
      const s0 = sum, P = pool;
      P.forEach(b => { const kg = fill(b, s0); if (kg) fits([{ ing: b, kg }]); });
      P.forEach(a => P.forEach(b => {
        if (a === b) return;
        for (let d = 0.25; s0.dm + d <= n.dmi * FULL_HI; d += 0.25) {
          const x = { ing: a, kg: up(d / (a.dm / 100)) }, kg = fill(b, feedSum(list.concat(x)));
          if (kg) fits([x, { ing: b, kg }]);
        }
      }));
      return best;
    };
    const usable = ings.filter(i => i.type === 'rough' || i.type === 'conc' && i.on), easy = usable.filter(i => i.months[m] || had[i.id]);
    // เติม 2 ชนิดไม่พอ: หาคำตอบด้วยกำหนดการเชิงเส้น เติมได้หลายชนิดและลดของเดิมได้ โดยลดให้น้อยที่สุดก่อนแล้วจึงดูราคา
    const mix = pool => {
      const cuts = list.filter(x => !x.ing.fixed && (x.ing.type !== 'fixed' || x.kg > MINERAL)), room = Math.max(std, sum.concKg, n.dmi * 0.4 / 0.88), near = x => Math.round(x * 10) / 10;
      const run = (P, [k, lo, hi]) => {
        const V = [...P.map(ing => ({ ing, s: 1, max: ing.cap ? Math.max(0, room * ing.cap / 100 - (had[ing.id] || 0)) * ing.dm / 100 : Infinity })), ...cuts.map(x => ({ ing: x.ing, s: -1, max: (x.kg - (x.ing.type === 'fixed' ? MINERAL : 0)) * x.ing.dm / 100 }))];
        const A = [], b = [], le = (f, v) => { A.push(V.map(f)); b.push(v); };
        le(v => -v.s * v.ing.cp / 100, sum.cp - n.cp * k); le(v => -v.s * v.ing.tdn / 100, sum.tdn - n.tdn * k);
        le(v => -v.s, sum.dm - n.dmi * lo); le(v => v.s, n.dmi * hi - sum.dm);
        const r = 1 - n.concMax + 0.005; le(v => v.s * (r - (v.ing.type === 'rough' ? 1 : 0)), sum.rough - r * sum.dm);
        V.forEach((v, i) => { if (v.max < Infinity) le((_, j) => i === j ? 1 : 0, v.max); });
        const x = simplex(A, b, V.map(v => v.s * (v.ing.price || 0) / (v.ing.dm / 100) + (v.s < 0 ? 1000 : 0)));
        return x && { x, V, cost: x.reduce((a, q, i) => a + q * (V[i].s * (V[i].ing.price || 0) / (V[i].ing.dm / 100) + (V[i].s < 0 ? 1000 : 0)), 0) };
      };
      for (const k of [[1.01, 0.98, 1.02], [1, 0.97, 1.03], [0.985, 0.96, 1.04], [0.975, 0.955, 1.045]]) { // เผื่อไว้สำหรับการปัดเศษ
        let P = pool, best = run(P, k); if (!best) continue;
        // ตัดชนิดที่ไม่จำเป็นออกทีละอย่าง ให้เหลือน้อยชนิดโดยแพงขึ้นรวมไม่เกิน 10%
        for (const top = best.cost + Math.max(5, sum.cost + best.cost % 1000) * 0.1; ;) {
          const used = P.filter((_, i) => best.x[i] > 1e-6), next = used.map(i => { const Q = used.filter(x => x !== i), h = run(Q, k); return h && { Q, h }; }).filter(x => x && x.h.cost <= top).sort((a, b) => a.h.cost - b.h.cost)[0];
          if (!next) break;
          P = next.Q; best = next.h;
        }
        const kg = i => best.x[i] / (best.V[i].ing.dm / 100), add = [], cut = [];
        best.V.forEach((v, i) => { if (v.s > 0 && best.x[i] > 1e-6) add.push({ ing: v.ing, kg: Math.max(0.1, near(kg(i))) }); if (v.s < 0 && best.x[i] > 1e-6) { const c = Math.min(had[v.ing.id], Math.max(0.1, near(kg(i)))); cut.push({ ing: v.ing, kg: c, left: Math.round((had[v.ing.id] - c) * 100) / 100 }); } });
        const after = feedSum(list.map(x => { const c = cut.find(y => y.ing.id === x.ing.id); return c ? { ...x, kg: c.left } : x; }).concat(add));
        if (!Object.values(judge(n, after)).some(Boolean)) return { adds: add, cuts: cut, after };
      }
      return null;
    };
    for (const pool of [easy, usable]) {
      const hit = search(pool) || mix(pool);
      if (hit) { res.plan = { add: hit.adds, cuts: hit.cuts || [], after: hit.after }; return res; }
    }
    return res;
  }

  const api = { unlock, simplex, need, feedSum, advise, grazeShare, cheapRough, kindOf, seasonPlan, milkAverage, INGREDIENTS, STATUS, STAGES, STRATEGIES, stageOf, fcm, standard, formulate, ration, warnings, herd };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Feed = api;
})(typeof window !== 'undefined' ? window : globalThis);
