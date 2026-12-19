/* calc.js — สูตรคำนวณกลางของ Money Match (ทุกหน้าและ PDF เรียกใช้ชุดเดียวกัน)
   ─────────────────────────────────────────────────────────────────
   ทำไม: เดิมสูตรเดียวกันถูกเขียนซ้ำ 2–4 ที่ (หน้า ↔ PDF ↔ หน้าอื่น เช่น เกษียณ การศึกษา ภาษี FV สุขภาพ)
        แก้ครั้งหนึ่งต้องแก้หลายจุด และเคยให้ตัวเลขไม่ตรงกัน
   กติกา: ฟังก์ชันที่นี่เป็น pure — รับ client/object คืนตัวเลข ไม่แตะ DOM / localStorage
          หน้าเดิมเก็บชื่อฟังก์ชันไว้เป็น wrapper บาง ๆ ที่เรียก window.CALC
   ทดสอบ: tests.html (73+ รายการ) — แก้สูตรที่นี่แล้วรันทุกครั้ง

   สารบัญ
     1. ทั่วไป      ageYears · ageInt · incomeAnnual · annualContrib · fv · assetFV
     2. เกษียณ      retirementPlan · retirementAssets · retirementDerived · retirementIncomeAfter · retirement
     3. การศึกษา    EDU_* · eduCostTable · eduStageCost · eduUniLevel · childEducation · childRearing · childTotalCost
     4. ภาษี        TAX_* · taxIncome · taxWages · taxYearOf · taxCapCtx · taxExpenseDetail · taxExpense · taxBracket · taxValue · taxScope · policyPremiums
        4a กรมธรรม์  PAY_MODES · POLICY_STATUSES · payMode · policyActive · activePolicies · premiumCounts · premiumYear (งวดชำระ / สถานะ)
     5. สุขภาพ/ทุน  HEALTH_ROWS · healthRecommend · healthFromPolicies · healthCalc · coverTarget · setCoverTarget · recommendCoverage · legacyCover
                    COVER_AXES · riderCoverage · coverageHave · coverageAxes (มีอยู่ ÷ แนะนำ ของ 6 แกน — กราฟใยแมงมุม)
     6. ตารางสรุปความคุ้มครอง  SUM_COLS · summaryCoverage · policyDue · summaryDue · policySummary
     7. สรุปทั้งครอบครัว  familySummary
*/
(function () {
  if (window.CALC) return;

  /* ค่าว่าง ('' / null / ไม่ใช่ตัวเลข) → ค่าเริ่มต้น (กัน '' กลายเป็น 0 เช่น อายุเกษียณ) */
  const num = (v, d) => { const n = Number(v); return (v === '' || v == null || !isFinite(n)) ? (d == null ? 0 : d) : n; };
  const sum = (arr, f) => (arr || []).reduce((s, x) => s + (Number(f(x)) || 0), 0);

  /* ═══════════════════════════════════════════════
     1. ทั่วไป
  ═══════════════════════════════════════════════ */
  /* อายุแบบทศนิยมตามปฏิทินจริง: ปีเต็ม + เศษของปีนับจากวันเกิดล่าสุด
     floor() ตรงกับอายุปีเต็มเสมอ (หาร 365.25 เคยต่างกัน 1 ปีใกล้วันเกิด) · วันเกิดผิดรูปแบบ → null */
  function ageYears(dob) {
    if (!dob) return null;
    const bd = new Date(dob);
    if (isNaN(bd)) return null;
    const now = new Date();
    let years = now.getFullYear() - bd.getFullYear();
    const last = new Date(bd); last.setFullYear(bd.getFullYear() + years);
    if (last > now) { years--; last.setFullYear(bd.getFullYear() + years); }
    const next = new Date(last); next.setFullYear(last.getFullYear() + 1);
    return years + (now - last) / (next - last);
  }
  function ageInt(dob) { const a = ageYears(dob); return a == null ? null : Math.floor(a); }

  /* รายได้ต่อปี: ช่อง "รายได้ต่อปี" ในข้อมูลลูกค้า → ไม่มีใช้รายได้ต่อเดือนจากกระแสเงินสด × 12 */
  function incomeAnnual(client) {
    client = client || {};
    const cf = client.cashflow || {};
    return Number(client.income) || (Number(cf.income) || 0) * 12 || 0;
  }

  /* เงินสมทบต่อปีของสินทรัพย์ (contribFreq 'monthly' → × 12) */
  function annualContrib(a) {
    const v = Number((a && a.contribution) || 0);
    return (a && a.contribFreq === 'monthly') ? v * 12 : v;
  }

  /* มูลค่าอนาคต — เงินต้น + เงินสมทบต้นงวด (annuity-due)
     รายเดือน: ทบต้นรายเดือนทั้งเงินต้นและเงินออม · รายปี: ทบต้นรายปี */
  function fv(pv, ratePct, years, pmt, freq) {
    pv = Number(pv) || 0;
    const rate = (Number(ratePct) || 0) / 100;
    years = Number(years) || 0;
    pmt = Number(pmt) || 0;
    if (years <= 0) return pv;
    if (freq === 'monthly' && pmt > 0) {
      const r_m = rate / 12, n_m = years * 12;
      const factor_m = Math.pow(1 + r_m, n_m);
      if (r_m === 0) return pv + pmt * n_m;
      return pv * factor_m + pmt * (factor_m - 1) / r_m * (1 + r_m);
    }
    const factor = Math.pow(1 + rate, years);
    if (rate === 0) return pv + pmt * years;
    return pv * factor + pmt * (factor - 1) / rate * (1 + rate);
  }
  function assetFV(a, years) {
    return fv(a.currentValue, a.expectedReturn, years, a.contribution, a.contribFreq || 'annual');
  }

  /* ═══════════════════════════════════════════════
     2. เกษียณ  (= retirement2.html เดิม — หน้าสรุปแผนเกษียณ / PDF / Simulator)
  ═══════════════════════════════════════════════ */
  const RET_DEFAULT = {
    retireAge: 60, lifeExpectancy: 85, incomePctAfterRetire: 70,
    annualSpend: 0, inflationRate: 3, expectedReturn: 5,
    preserveCapital: false, withdrawalRate: 4, monthlyContribution: 0, note: '',
  };
  function retirementPlan(client) {
    const s = (client && client.retirementPlan) || {};
    const er = num(s.expectedReturn, RET_DEFAULT.expectedReturn);
    return {
      retireAge:            num(s.retireAge, num(client && client.retirementAge, RET_DEFAULT.retireAge)),
      lifeExpectancy:       num(s.lifeExpectancy, RET_DEFAULT.lifeExpectancy),
      incomePctAfterRetire: num(s.incomePctAfterRetire, RET_DEFAULT.incomePctAfterRetire),
      annualSpend:          num(s.annualSpend, 0),
      inflationRate:        num(s.inflationRate, RET_DEFAULT.inflationRate),
      expectedReturn:       er,
      /* ถ้ายังไม่เคยตั้ง returnBefore/After ใช้ expectedReturn เป็นค่าตั้งต้น */
      returnBefore:         num(s.returnBefore, er),
      returnAfter:          num(s.returnAfter, Math.max(er - 1, 1)),
      preserveCapital:      !!s.preserveCapital,
      withdrawalRate:       num(s.withdrawalRate, RET_DEFAULT.withdrawalRate),
      monthlyContribution:  num(s.monthlyContribution, 0),
      note:                 String(s.note == null ? '' : s.note),
    };
  }
  const RET_TYPES = ['pvd', 'rmf', 'ssf', 'thaiesg', 'annuity'];
  /* สินทรัพย์ที่ให้กระแสเงินสดหลังเกษียณ (บำนาญ/ค่าเช่า ที่กรอก "กระแสเงินสดรับ") นับเป็นรายได้หลังเกษียณอย่างเดียว */
  function isIncomeAsset(a) { return Number((a && a.cashFlow) || 0) > 0; }
  /* เงินเกษียณ: PVD/RMF/SSF/ThaiESG/ประกันบำนาญ หรือติ๊ก "แผนเกษียณ" · ไม่นับที่ติ๊ก "การศึกษา" · ไม่นับสินทรัพย์กระแสเงินสด */
  function retirementAssets(client) {
    return ((client && client.assets) || []).filter(a =>
      (RET_TYPES.includes(a.type) || a.appliedTo === 'retire') && a.appliedTo !== 'education' && !isIncomeAsset(a));
  }
  /* yearsToRetire: โตทุกสินทรัพย์ถึงวันเกษียณ · ไม่ส่งมา → ใช้ช่อง "ระยะเวลา" ของสินทรัพย์ (หน้าสินทรัพย์) */
  function retirementDerived(client, yearsToRetire) {
    const retireAssets = retirementAssets(client);
    return {
      annualIncome: incomeAnnual(client),
      currentSavings: sum(retireAssets, a => a.currentValue),
      fvCurrentSavings: retireAssets.reduce((s, a) => s + assetFV(a, yearsToRetire == null ? a.term : yearsToRetire), 0),
      currentMonthlyContrib: sum(retireAssets, annualContrib) / 12,
      retireAssets,
    };
  }
  /* รายได้หลังเกษียณ/ปี = กระแสเงินสดรับต่อเดือน × 12 ของบำนาญ/อสังหาฯ/ที่ติ๊กแผนเกษียณ */
  function retirementIncomeAfter(client) {
    return sum(((client && client.assets) || []).filter(a =>
      (['annuity', 'realestate'].includes(a.type) || a.appliedTo === 'retire') && a.appliedTo !== 'education'),
      a => a.cashFlow) * 12;
  }
  /* opts.fallbackAge: ใช้เมื่อไม่มีวันเกิด (PDF ใช้ 30) · ไม่ส่ง → คืน null เมื่อไม่มีวันเกิด */
  function retirement(client, opts) {
    client = client || {};
    const plan = retirementPlan(client);
    let currentAge = ageYears(client.dob);
    if (currentAge == null) {
      if (!opts || opts.fallbackAge == null) return null;
      currentAge = opts.fallbackAge;
    }
    /* ใช้อายุปีเต็ม (floor) ให้ "ระยะเวลาถึงเกษียณ" ตรงกับอายุที่แสดง */
    const ageFloor = Math.floor(currentAge);
    const yearsBefore = Math.max(plan.retireAge - ageFloor, 0);
    const yearsAfter  = Math.max(plan.lifeExpectancy - plan.retireAge, 1);
    const derived = retirementDerived(client, yearsBefore);

    const annualSpendNow = plan.annualSpend > 0 ? plan.annualSpend : derived.annualIncome * (plan.incomePctAfterRetire / 100);
    const annualSpendAtRetire = annualSpendNow * Math.pow(1 + plan.inflationRate / 100, yearsBefore);
    /* กองทุนรองรับเฉพาะส่วนที่รายได้หลังเกษียณ (บำนาญ/ค่าเช่า) ยังไม่ครอบคลุม */
    const annualIncomeAfter = retirementIncomeAfter(client);
    const netSpendAtRetire = Math.max(annualSpendAtRetire - annualIncomeAfter, 0);
    const cashFlowGap = netSpendAtRetire;

    let targetCorpus;
    if (plan.preserveCapital && plan.withdrawalRate > 0) {
      targetCorpus = netSpendAtRetire / (plan.withdrawalRate / 100);          /* กฎ withdrawal rate (เช่น 4%) — คงเงินต้น */
    } else {
      const realRate = (1 + plan.returnAfter / 100) / (1 + plan.inflationRate / 100) - 1;
      targetCorpus = Math.abs(realRate) < 0.0001
        ? netSpendAtRetire * yearsAfter
        : netSpendAtRetire * (1 - Math.pow(1 + realRate, -yearsAfter)) / realRate;   /* PV ของเงินถอนปลายปี ถอนจนหมดที่อายุขัย */
    }

    const rB = plan.returnBefore / 100;
    const fvTotal = derived.fvCurrentSavings;
    const gap = targetCorpus - fvTotal;
    let reqAnnual = 0;
    if (gap > 0 && yearsBefore > 0) {
      reqAnnual = Math.abs(rB) < 0.0001 ? gap / yearsBefore : gap / ((Math.pow(1 + rB, yearsBefore) - 1) / rB);
    }

    const rA = plan.returnAfter / 100;
    let remaining;
    if (plan.preserveCapital && plan.withdrawalRate > 0) {
      remaining = targetCorpus;
    } else {
      /* จำลองการถอนใช้ปีต่อปี — เงินโตทั้งปีก่อนแล้วถอนปลายปี · ติดลบได้ (= กองทุนหมดก่อนอายุขัย) */
      let balance = fvTotal;
      for (let y = 0; y < yearsAfter; y++) {
        const yearSpend = annualSpendAtRetire * Math.pow(1 + plan.inflationRate / 100, y);
        balance = balance * (1 + rA) - (yearSpend - annualIncomeAfter);
      }
      remaining = balance;
    }
    const completionPct = targetCorpus > 0 ? Math.max(0, Math.min(100, (fvTotal / targetCorpus) * 100)) : 0;

    return {
      currentAge: ageFloor, retireAge: plan.retireAge, lifeExpectancy: plan.lifeExpectancy,
      yearsBefore: Math.round(yearsBefore), yearsAfter: Math.round(yearsAfter),
      annualSpendNow, annualSpendAtRetire, netSpendAtRetire,
      targetCorpus, fvTotal, gap, reqAnnual, reqMonthly: reqAnnual / 12, remaining,
      annualIncomeAfter, cashFlowGap,
      returnBefore: plan.returnBefore, returnAfter: plan.returnAfter, inflationRate: plan.inflationRate,
      withdrawalRate: plan.preserveCapital ? plan.withdrawalRate : 0, preserveCapital: plan.preserveCapital,
      completionPct, currentSavings: derived.currentSavings, plan, derived,
    };
  }

  /* ═══════════════════════════════════════════════
     3. การศึกษาบุตร  (= education.html เดิม — หน้าการศึกษาบุตร / PDF / แถวบุตรในประกันชีวิต / สรุปกรมธรรม์)
  ═══════════════════════════════════════════════ */
  const EDU_STAGES = [
    { key: 'kinder',   label: 'อนุบาล',        icon: '🧸', startAge: 3,  years: 3 },
    { key: 'primary',  label: 'ประถม (ป.1-6)', icon: '📚', startAge: 6,  years: 6 },
    { key: 'mid',      label: 'มัธยมต้น',      icon: '🎒', startAge: 12, years: 3 },
    { key: 'high',     label: 'มัธยมปลาย',    icon: '🏫', startAge: 15, years: 3 },
    { key: 'bachelor', label: 'ปริญญาตรี',    icon: '🎓', startAge: 18, years: 4 },
    { key: 'master',   label: 'ปริญญาโท',     icon: '📜', startAge: 22, years: 2, optional: 'master' },
    { key: 'phd',      label: 'ปริญญาเอก',    icon: '👨‍🎓', startAge: 24, years: 3, optional: 'phd' },
  ];
  const EDU_LEVELS = [
    { key: 'economy', icon: '🏫', name: 'เริ่มต้น', desc: 'รัฐบาล/ทั่วไป' },
    { key: 'medium',  icon: '🏛️', name: 'กลาง',    desc: 'เอกชน/2-ภาษา' },
    { key: 'premium', icon: '🌐', name: 'จัดเต็ม', desc: 'อินเตอร์/นอก' },
  ];
  const LEVEL_INDEX = { economy: 0, medium: 1, premium: 2 };
  const EDU_LEVEL_NAME_TH = { economy: 'เริ่มต้น', medium: 'ทางสายกลาง', premium: 'จัดเต็ม' };
  const EDU_DEFAULT_INFLATION = 5;      /* % ต่อปี */
  const EDU_SAVINGS_RETURN = 0.04;      /* ผลตอบแทนเงินออมเพื่อการศึกษา */
  const REARING_END_AGE = 21;
  /* ตารางค่าใช้จ่ายต่อปี ตามช่วงอายุ × ระดับ [เริ่มต้น, กลาง, จัดเต็ม] — แก้ได้ต่อลูกค้าใน client.eduCostTable */
  const EDU_COST_KEYS = [
    { key: 'age_0_3',          label: 'ช่วง 0-3 ขวบ',                   ageMin: 0,  ageMax: 3,  category: 'living'  },
    { key: 'babysitter_0_3',   label: 'พี่เลี้ยงเด็กต่อปี 0-3 ขวบ',      ageMin: 0,  ageMax: 3,  category: 'care'    },
    { key: 'living_0_3',       label: 'ค่ากินอยู่+อุปกรณ์ 0-3 ขวบ',      ageMin: 0,  ageMax: 3,  category: 'living'  },
    { key: 'tuition_kp',       label: 'ค่าเทอมต่อปี อนุบาล-ประถม',      ageMin: 3,  ageMax: 12, category: 'tuition' },
    { key: 'living_kp',        label: 'ค่ากินอยู่+อุปกรณ์ อนุบาล-ประถม', ageMin: 3,  ageMax: 12, category: 'living'  },
    { key: 'tuition_mid',      label: 'ค่าเทอมต่อปี มัธยม',             ageMin: 12, ageMax: 18, category: 'tuition' },
    { key: 'living_mid',       label: 'ค่ากินอยู่+อุปกรณ์ มัธยม',        ageMin: 12, ageMax: 18, category: 'living'  },
    { key: 'tuition_bachelor', label: 'ค่าเทอมต่อปี ปริญญาตรี',          ageMin: 18, ageMax: 22, category: 'tuition' },
    { key: 'living_bachelor',  label: 'ค่ากินอยู่+อุปกรณ์ ปริญญาตรี',     ageMin: 18, ageMax: 22, category: 'living'  },
  ];
  const EDU_DEFAULT_COST_TABLE = {
    age_0_3:          [ 40000,  75000,  110000],
    babysitter_0_3:   [ 50000, 100000,  300000],
    living_0_3:       [ 55000, 150000,  650000],
    tuition_kp:       [ 17000, 175000,  800000],
    living_kp:        [ 55000, 150000,  650000],
    tuition_mid:      [ 19500, 200000, 1300000],
    living_mid:       [ 55000, 150000,  650000],
    tuition_bachelor: [ 35000, 300000, 3000000],
    living_bachelor:  [ 55000, 150000,  650000],
  };
  /* ค่าเทอม ป.โท/ป.เอก ต่อปี (แก้ได้ที่หน้าค่าเล่าเรียนมหาวิทยาลัย → client.eduCostTable.tuition_master/doctoral) */
  const EDU_HIGHER_FALLBACK = { tuition_master: [50000, 500000, 4750000], tuition_doctoral: [71000, 600000, 5000000] };

  const levelIdx = level => LEVEL_INDEX[level] != null ? LEVEL_INDEX[level] : 1;
  /* ตาราง K-12/ป.ตรี ของลูกค้า (รวม override) — คืนสำเนาใหม่เสมอ */
  function eduCostTable(client) {
    const custom = (client && client.eduCostTable) || {};
    const out = {};
    EDU_COST_KEYS.forEach(k => { out[k.key] = (Array.isArray(custom[k.key]) ? custom[k.key] : EDU_DEFAULT_COST_TABLE[k.key]).slice(); });
    return out;
  }
  /* ค่าเทอมตั้งต้นต่อปีของแต่ละช่วงชั้น ตามระดับ */
  function eduStageCost(client, stageKey, level) {
    const li = levelIdx(level);
    const k12 = { kinder: 'tuition_kp', primary: 'tuition_kp', mid: 'tuition_mid', high: 'tuition_mid', bachelor: 'tuition_bachelor' };
    if (k12[stageKey]) return Number((eduCostTable(client)[k12[stageKey]] || [0, 0, 0])[li] || 0);
    const uniKey = { master: 'tuition_master', phd: 'tuition_doctoral' }[stageKey];
    if (!uniKey) return 0;
    const custom = (client && client.eduCostTable) || {};
    const row = (Array.isArray(custom[uniKey]) && custom[uniKey][li] != null) ? custom[uniKey] : EDU_HIGHER_FALLBACK[uniKey];
    return Number(row[li] || 0);
  }
  /* ระดับของแต่ละปริญญา (รวมค่าจากหน้าค่าเล่าเรียนมหาวิทยาลัยและช่องติ๊กในหน้าการศึกษาบุตร)
     - ป.ตรี: bachelorLevel → ระดับของบุตร
     - ป.โท/ป.เอก: ติ๊ก "รวม" ในหน้าการศึกษาบุตร หรือเลือกระดับในหน้าค่าเล่าเรียน → นับ · ไม่มีทั้งคู่ → ข้าม (null) */
  function eduUniLevel(child, stageKey) {
    const base = child.level || 'medium';
    if (stageKey === 'bachelor') return child.bachelorLevel || base;
    if (stageKey === 'master')   return child.includeMaster ? (child.masterLevel || base) : (child.masterLevel || null);
    if (stageKey === 'phd')      return child.includePhd ? (child.doctoralLevel || base) : (child.doctoralLevel || null);
    return base;
  }
  /* สินทรัพย์ที่ติ๊ก "นำไปใช้กับ การศึกษาบุตร" → แบ่งเท่า ๆ ต่อบุตร */
  function eduAssetPerChild(client) {
    const children = (client && client.children) || [];
    if (!client || children.length === 0) return { lump: 0, monthly: 0 };
    const eduAssets = (client.assets || []).filter(a => a.appliedTo === 'education');
    const lump = sum(eduAssets, a => a.currentValue);
    const monthly = sum(eduAssets, a => annualContrib(a) / 12);
    return { lump: lump / children.length, monthly: monthly / children.length };
  }
  /* จำลองเงินออมปีต่อปี: เงินที่มีโต + ออมเข้ารายเดือน − ค่าเทอมของปีนั้น
     คืน { shortfall: ยอดที่ขาดรวม (ตามปีที่ต้องจ่ายจริง), surplus: เงินที่เหลือเมื่อจบ } */
  function simulateEduSavings(costByYear, lump, monthly, rate) {
    const r_m = rate / 12;
    const yearContrib = monthly > 0 ? (r_m > 0 ? monthly * (Math.pow(1 + r_m, 12) - 1) / r_m * (1 + r_m) : monthly * 12) : 0;
    let balance = Number(lump) || 0, shortfall = 0;
    for (let y = 0; y < costByYear.length; y++) {
      balance = balance * (1 + rate) + yearContrib - (costByYear[y] || 0);
      if (balance < 0) { shortfall += -balance; balance = 0; }
    }
    return { shortfall, surplus: balance };
  }
  /* แผนการศึกษาของบุตร 1 คน — คืน null ถ้าไม่มีวันเกิด */
  function childEducation(child, client) {
    child = child || {};
    const ageRaw = ageYears(child.dob || child.birthdate);
    if (ageRaw == null) return null;
    const age = Math.max(ageRaw, 0);
    const level = child.level || 'medium';
    const customCosts = child.customCosts || {};
    const inflationPct = num(child.inflationRate, EDU_DEFAULT_INFLATION);
    const INFL = inflationPct / 100;

    const costByYear = [];
    let k12Total = 0, uniTotal = 0;
    const uniBreakdown = {};
    const stages = [];
    EDU_STAGES.forEach(s => {
      const isUni = ['bachelor', 'master', 'phd'].includes(s.key);
      const stageLevel = isUni ? eduUniLevel(child, s.key) : level;
      if (!stageLevel) return;                                   /* ป.โท/ป.เอก ที่ไม่ได้เลือก */
      const custKey = s.key + '_' + stageLevel;
      const baseAnnualCost = customCosts[custKey] != null ? Number(customCosts[custKey]) : eduStageCost(client, s.key, stageLevel);
      const startAge = s.startAge, endAge = s.startAge + s.years;
      let yearsLeft = age >= endAge ? 0 : (age < startAge ? s.years : endAge - age);
      yearsLeft = Math.max(yearsLeft, 0);
      let futureCost = 0;
      if (yearsLeft > 0) {
        const yearOfStart = Math.max(startAge - age, 0);
        for (let i = 0; i < Math.ceil(yearsLeft); i++) {
          const yearFromNow = yearOfStart + i;
          const yearCost = baseAnnualCost * Math.pow(1 + INFL, yearFromNow) * Math.min(1, yearsLeft - i);
          futureCost += yearCost;
          const yb = Math.floor(yearFromNow);
          costByYear[yb] = (costByYear[yb] || 0) + yearCost;
        }
      }
      const status = age >= endAge ? 'passed' : (age >= startAge ? 'current' : 'future');
      stages.push(Object.assign({}, s, { level: stageLevel, baseAnnualCost, yearsLeft: Math.round(yearsLeft * 10) / 10, futureCost, status }));
      if (isUni) { uniTotal += futureCost; uniBreakdown[s.key] = { level: stageLevel, cost: futureCost }; }
      else k12Total += futureCost;
    });
    const totalFuture = sum(stages, st => st.futureCost);
    const split = eduAssetPerChild(client);
    const eduSavings = Number(child.eduSavings || 0) + split.lump;
    const eduMonthly = Number(child.eduMonthly || 0) + split.monthly;
    const yearsToFinish = Math.max(0, ...stages.filter(s => s.status !== 'passed').map(s => s.startAge + s.years - age));

    const sim = simulateEduSavings(costByYear, eduSavings, eduMonthly, EDU_SAVINGS_RETURN);
    const gap = sim.shortfall;
    const covered = Math.max(totalFuture - gap, 0);
    /* ต้องออมเพิ่มเดือนละเท่าไร (นอกเหนือจากที่ออมอยู่) ให้จ่ายค่าเทอมได้ครบทุกปี — bisection บนการจำลองเดียวกัน */
    let reqMonthly = 0;
    if (gap > 0 && yearsToFinish > 0) {
      let lo = 0, hi = Math.max(totalFuture / 12, 1);
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (simulateEduSavings(costByYear, eduSavings, eduMonthly + mid, EDU_SAVINGS_RETURN).shortfall > 0) lo = mid; else hi = mid;
      }
      reqMonthly = hi;
    }
    return {
      age, level, stages, totalFuture, k12Total, uniTotal, uniBreakdown,
      eduSavings, eduMonthly, fvOfCurrentSavings: covered, covered, surplusAtEnd: sim.surplus,
      gap, reqMonthly, yearsToFinish, inflationPct, costByYear,
    };
  }
  /* ค่าใช้จ่าย/ปี ณ อายุ a ตามหมวด (living/care/tuition) จากตารางค่าใช้จ่าย */
  function sumYearlyCostByCategory(client, age, level, categories) {
    const table = eduCostTable(client);
    const li = levelIdx(level);
    let total = 0;
    EDU_COST_KEYS.forEach(k => {
      if (categories.indexOf(k.category) >= 0 && age >= k.ageMin && age < k.ageMax) total += Number((table[k.key] || [0, 0, 0])[li] || 0);
    });
    return total;
  }
  /* ค่าเลี้ยงดู (กินอยู่ + พี่เลี้ยง) จนถึงอายุ 21 รวมเงินเฟ้อ */
  function childRearing(child, client) {
    const age = ageYears(child && (child.dob || child.birthdate));
    if (age == null) return 0;
    const level = child.level || 'medium';
    const INFL = num(child.inflationRate, EDU_DEFAULT_INFLATION) / 100;
    let total = 0;
    for (let a = Math.floor(age); a < REARING_END_AGE; a++) {
      if (a < age) continue;
      const yearCost = sumYearlyCostByCategory(client, a, level, ['living', 'care']);
      if (yearCost > 0) total += yearCost * Math.pow(1 + INFL, a - age);
    }
    return total;
  }
  /* การศึกษา + เลี้ยงดู = "รวม" ในหน้าการศึกษาบุตร (ใช้กับแถว "บุตร" ในประกันชีวิต) · ไม่มีวันเกิด → ค่าเฉลี่ยตามระดับ */
  function childTotalCost(child, client) {
    const e = childEducation(child, client);
    if (!e) return [800000, 1500000, 3000000][levelIdx((child && child.level) || 'medium')] || 1500000;
    return e.totalFuture + childRearing(child, client);
  }

  /* ═══════════════════════════════════════════════
     4. ภาษี  (= tax2.html computeScope เดิม — หน้าลดหย่อนภาษี / คำนวณภาษี / PDF / ขั้นภาษีในสรุปกรมธรรม์)
  ═══════════════════════════════════════════════ */
  const TAX_BRACKETS = [
    { lo: 0,       hi: 150000,   rate: 0    },
    { lo: 150001,  hi: 300000,   rate: 0.05 },
    { lo: 300001,  hi: 500000,   rate: 0.10 },
    { lo: 500001,  hi: 750000,   rate: 0.15 },
    { lo: 750001,  hi: 1000000,  rate: 0.20 },
    { lo: 1000001, hi: 2000000,  rate: 0.25 },
    { lo: 2000001, hi: 5000000,  rate: 0.30 },
    { lo: 5000001, hi: Infinity, rate: 0.35 },
  ];
  const TAX_INCOME_KEYS = ['salary', 'bonus', 'other', 'inc402', 'inc403', 'inc404', 'inc405', 'inc406', 'inc407', 'inc408'];
  function taxIncome(ti) { ti = ti || {}; return TAX_INCOME_KEYS.reduce((s, k) => s + (Number(ti[k]) || 0), 0); }
  /* ค่าจ้าง 40(1) = เงินเดือน + โบนัส — ฐานของ PVD / กบข. / กองทุนสงเคราะห์ครู (กฎใช้ "ค่าจ้าง" ไม่ใช่เงินได้รวม) */
  function taxWages(ti) { ti = ti || {}; return (Number(ti.salary) || 0) + (Number(ti.bonus) || 0); }
  /* ปีภาษี (พ.ศ.) ของลูกค้า — ไม่ได้เลือกใช้ปีปัจจุบัน */
  const taxYearNow = () => new Date().getFullYear() + 543;
  function taxYearOf(ti) { const y = Number(ti && ti.taxYear); return (y >= 2560 && y <= 2600) ? y : taxYearNow(); }
  /* เงินสมทบประกันสังคมสูงสุดต่อปี ตามมาตราและปีภาษี
     ม.33: เพดานค่าจ้าง 15,000 (750/เดือน) → 17,500 (875) ตั้งแต่ 1 ม.ค. 2569 → 20,000 (1,000) ปี 2572 → 23,000 (1,150) ปี 2575
     ม.39: 432/เดือน = 5,184 · ม.40: สูงสุด 300/เดือน = 3,600 · ไม่ได้ส่ง = 0 */
  function ssoCap(year, type) {
    type = String(type || '33');
    if (type === 'none') return 0;
    if (type === '39') return 5184;
    if (type === '40') return 3600;
    return year >= 2575 ? 13800 : year >= 2572 ? 12000 : year >= 2569 ? 10500 : 9000;
  }
  /* บริบทเพดาน { income, wages, year, ssoType } — ฟังก์ชันเพดานรับตัวเลขเงินได้อย่างเดียวได้ด้วย (ผู้เรียกเก่า) */
  function taxCapCtx(ti) { ti = ti || {}; return { income: taxIncome(ti), wages: taxWages(ti), year: taxYearOf(ti), ssoType: String(ti.ssoType || '33') }; }
  const ctxOf = x => (x && typeof x === 'object') ? x : { income: Number(x) || 0, wages: Number(x) || 0, year: taxYearNow(), ssoType: '33' };
  /* เพดานรายช่อง (key = ชื่อช่องใน client.taxInputs) — แถวใน tax2.html อ่านเพดานจากที่นี่ · รายการที่ผูกกับปีภาษีระบุปีไว้ */
  const TAX_CAPS = {
    personal: () => 60000,  spouse: () => 60000,  child: () => Infinity,  parent: () => 120000,  disabled: () => Infinity,
    lifeIns: () => 100000,  lifeInsSpouse: () => 10000,  healthIns: () => 25000,  parentIns: () => 15000,  mortgage: () => 100000,
    /* Thai ESG: ซื้อปี 2567–2569 30% ≤ 300,000 ถือ 5 ปี · ปีอื่น 30% ≤ 100,000 ถือ 8 ปี (ยังไม่มีมติต่ออายุ) */
    thaiesg: c => { c = ctxOf(c); return Math.min(c.income * 0.30, (c.year >= 2567 && c.year <= 2569) ? 300000 : 100000); },
    /* Thai ESGX (ปีภาษี 2568): เงินใหม่ 30% ≤ 300,000 · สับเปลี่ยนจาก LTF ≤ 500,000 รวม โดยหัก 2568 ≤ 300,000 และ 2569–2572 ≤ 50,000/ปี */
    thaiesgx: c => { c = ctxOf(c); return c.year === 2568 ? Math.min(c.income * 0.30, 300000) : 0; },
    thaiesgxLtf: c => { c = ctxOf(c); return c.year === 2568 ? 300000 : ((c.year >= 2569 && c.year <= 2572) ? 50000 : 0); },
    /* SSF: ได้สิทธิ์เฉพาะหน่วยที่ซื้อปีภาษี 2563–2567 (ไม่ต่ออายุ) */
    ssf: c => { c = ctxOf(c); return (c.year >= 2563 && c.year <= 2567) ? Math.min(c.income * 0.30, 200000) : 0; },
    rmf: c => Math.min(ctxOf(c).income * 0.30, 500000),
    pvd: c => Math.min(ctxOf(c).wages * 0.15, 500000),
    gpf: c => Math.min(ctxOf(c).wages * 0.15, 500000),
    nsf: () => 30000,
    annuity: c => Math.min(ctxOf(c).income * 0.15, 200000),
    sso: c => { c = ctxOf(c); return ssoCap(c.year, c.ssoType); },
    maternity: () => 60000,  politicalDonate: () => 10000,  debitFee: () => Infinity,
    /* โครงการรัฐ: Easy E-Receipt ปี 2567–2568 ≤ 50,000 · ติดตั้งโซลาร์บ้านอยู่อาศัย 3 มี.ค. 2569 – 31 ธ.ค. 2571 ≤ 200,000 (พ.ร.ฎ. 805/2569) */
    easyReceipt: c => { const y = ctxOf(c).year; return (y === 2567 || y === 2568) ? 50000 : 0; },
    solar: c => { const y = ctxOf(c).year; return (y >= 2569 && y <= 2571) ? 200000 : 0; },
  };
  const TAX_DEFAULTS = { personal: 60000 };   /* ประกันสังคมไม่มีค่าเริ่มต้น — ใช้ยอดที่จ่ายจริง */
  const TAX_RET_GROUP = ['ssf', 'rmf', 'pvd', 'gpf', 'nsf', 'annuity'];   /* รวมกันไม่เกิน 500,000 (Thai ESG/ESGX ไม่รวม) */
  /* ค่าใช้จ่ายรายประเภท: 40(1)+(2) 50% รวมไม่เกิน 100,000 · 40(3) 50% ไม่เกิน 100,000 แยกเพดาน
     40(5) 30% · 40(6) 30% (แพทย์ 60%) · 40(7) 60% · 40(8) 60% — ใช้ค่าที่สูงกว่าระหว่างเหมากับ "ตามจริง" */
  function taxExpenseDetail(ti) {
    ti = ti || {};
    const n = k => Number(ti[k]) || 0;
    const salaryGroup = Math.min((n('salary') + n('bonus') + n('inc402')) * 0.5, 100000);
    const exp3Rate = Math.min(n('inc403') * 0.5, 100000), exp3 = Math.max(n('act403'), exp3Rate);
    const exp5Rate = n('inc405') * 0.30,                    exp5 = Math.max(n('act405'), exp5Rate);
    const exp6Rate = n('inc406') * (ti.isMedical ? 0.60 : 0.30), exp6 = Math.max(n('act406'), exp6Rate);
    const exp7Rate = n('inc407') * 0.60,                    exp7 = Math.max(n('act407'), exp7Rate);
    const exp8Rate = n('inc408') * 0.60,                    exp8 = Math.max(n('act408'), exp8Rate);
    return {
      salaryGroup, exp3, exp3Rate, exp5, exp5Rate, exp6, exp6Rate, exp7, exp7Rate, exp8, exp8Rate,
      rateTotal: salaryGroup + exp3Rate + exp5Rate + exp6Rate + exp7Rate + exp8Rate,
      total: salaryGroup + exp3 + exp5 + exp6 + exp7 + exp8,
    };
  }
  function taxExpense(ti) { return taxExpenseDetail(ti).total; }
  /* ภาษีอัตราก้าวหน้า + อัตราขั้นสูงสุดที่ถึง */
  function taxBracket(net) {
    if (!(net > 0)) return { tax: 0, rate: 0 };
    let tax = 0, rate = 0;
    for (const b of TAX_BRACKETS) {
      if (net <= b.lo) break;
      tax += Math.max(Math.min(net, b.hi) - b.lo + 1, 0) * b.rate;
      rate = b.rate;
      if (net <= b.hi) break;
    }
    return { tax, rate };
  }
  /* ค่าช่องลดหย่อน: scope 'cur' = taxInputs · 'imp' = taxInputs.improve (ยังไม่แก้ → ใช้ค่าปัจจุบัน) */
  function taxValue(ti, scope, key, defaultVal) {
    ti = ti || {};
    let v = (scope === 'imp' ? (ti.improve || {}) : ti)[key];
    if (scope === 'imp' && (v == null || v === '')) v = ti[key];
    if (v == null || v === '') { const d = defaultVal != null ? defaultVal : TAX_DEFAULTS[key]; return d || 0; }
    return Number(v) || 0;
  }
  /* extra = ค่าลดหย่อนที่เพิ่มเข้าไป (ใช้หาภาษีหลังใช้สิทธิ์เพิ่มใน PDF)
     คืน used = ยอดที่ใช้สิทธิ์ได้จริงรายช่องหลังตัดเพดานทุกชั้น (รวม annuityToLife = เบี้ยบำนาญส่วนที่ไปเติมช่องชีวิต) */
  function taxScope(client, scope, extra) {
    const ti = (client && client.taxInputs) || {};
    const ctx = taxCapCtx(ti);
    const income = ctx.income;
    const raw = k => taxValue(ti, scope, k);
    const used = {};
    Object.keys(TAX_CAPS).forEach(k => { used[k] = Math.min(raw(k), TAX_CAPS[k](ctx)); });
    /* ประกันชีวิต + สุขภาพ รวมไม่เกิน 100,000 (สุขภาพมีเพดานย่อย 25,000 — ตัดที่ชีวิตก่อน) */
    if (used.lifeIns + used.healthIns > 100000) used.lifeIns = Math.max(100000 - used.healthIns, 0);
    /* เบี้ยบำนาญ: เติมส่วนที่ชีวิต+สุขภาพยังไม่ถึง 100,000 ก่อน แล้วส่วนที่เหลือใช้เพดานบำนาญ 15% ของเงินได้ ≤ 200,000 (ประกาศอธิบดีฯ 194) */
    const annuityRaw = raw('annuity');
    used.annuityToLife = Math.min(annuityRaw, Math.max(100000 - used.lifeIns - used.healthIns, 0));
    used.annuity = Math.min(annuityRaw - used.annuityToLife, TAX_CAPS.annuity(ctx));
    /* กลุ่มออมเพื่อเกษียณ รวมไม่เกิน 500,000 (ส่วนของบำนาญที่ไปเติมช่องชีวิตไม่นับในกลุ่ม) */
    const retGroupRaw = TAX_RET_GROUP.reduce((s, k) => s + used[k], 0);
    const retExcess = Math.max(retGroupRaw - 500000, 0);
    const groupUsed = retGroupRaw - retExcess;
    let total = Object.keys(used).reduce((s, k) => s + used[k], 0) - retExcess;
    total += extra || 0;

    /* เงินบริจาค 2 เท่า: หน้าลดหย่อนภาษีเก็บใน eduDonate · หน้าคำนวณภาษีเก็บใน donate (ช่องเดียวกันคนละชื่อ) → ใช้ eduDonate ก่อน ไม่มีค่อยใช้ donate */
    const impEdu = (ti.improve || {}).eduDonate;
    const curEdu = (ti.eduDonate != null && ti.eduDonate !== '') ? ti.eduDonate : (ti.donate || 0);
    const eduDonate = Number((scope === 'imp' && impEdu != null && impEdu !== '') ? impEdu : curEdu) || 0;
    const expense = taxExpense(ti);
    const afterExp = Math.max(income - expense, 0);
    const afterDeduct = afterExp - total;
    /* เงินบริจาคเพื่อการศึกษา ฯลฯ หัก 2 เท่า ไม่เกิน 10% ของเงินได้หลังหักค่าใช้จ่ายและค่าลดหย่อน
       บริจาคทั่วไป หัก 1 เท่า ไม่เกิน 10% ของเงินได้หลังหักบริจาค 2 เท่าแล้ว (ตั้งแต่ปีภาษี 2569 ต้องบริจาคผ่าน e-Donation) */
    const eduDeduct = Math.min(eduDonate * 2, Math.max(afterDeduct, 0) * 0.10);
    const donateGeneral = raw('donateGeneral');
    const generalDeduct = Math.min(donateGeneral, Math.max(afterDeduct - eduDeduct, 0) * 0.10);
    const net = afterDeduct - eduDeduct - generalDeduct;
    const { tax: progressiveTax, rate } = taxBracket(Math.max(net, 0));
    /* วิธีเหมา 0.5%: เงินได้ที่ไม่ใช่เงินเดือน (40(2)–(8)) ตั้งแต่ 120,000 → เทียบกับอัตราก้าวหน้า เสียตามวิธีที่สูงกว่า
       ยกเว้นภาษีตามวิธีนี้ไม่เกิน 5,000 */
    const otherInc = ['inc402', 'inc403', 'inc404', 'inc405', 'inc406', 'inc407', 'inc408', 'other'].reduce((s, k) => s + (Number(ti[k]) || 0), 0);
    const flatTax = otherInc >= 120000 ? otherInc * 0.005 : 0;
    const flatApplies = flatTax > 5000;
    const tax = flatApplies ? Math.max(progressiveTax, flatTax) : progressiveTax;
    return { annualIncome: income, income, wages: ctx.wages, year: ctx.year, ctx, expense, totalDeduct: total, used, groupUsed, retExcess,
             afterDeduct, eduDonate, eduDeduct, donateGeneral, generalDeduct, net, tax, rate, progressiveTax, flatTax, flatApplies, otherInc };
  }

  /* ═══════════════════════════════════════════════
     4a. กรมธรรม์: งวดชำระ · สถานะ  (กติกาเดียวกับแอปสรุปกรมธรรม์ของสำนักงาน)
     · เบี้ยสัญญาหลัก (p.premium) และเบี้ยสัญญาเพิ่มเติม เก็บเป็น "ต่อปี" เสมอ = เบี้ยต่องวด × จำนวนงวดต่อปี
       → สูตรเดิมทุกหน้าไม่ต้องแปลงหน่วย · ยกเว้น "ชำระครั้งเดียว" เก็บยอดที่ชำระครั้งนั้น และไม่นับเป็นเบี้ยต่อปี
     · ไม่ได้กรอกงวดชำระ = รายปี · ไม่ได้กรอกสถานะ = มีผลบังคับ → กรมธรรม์ที่บันทึกก่อนมีสองช่องนี้คำนวณเหมือนเดิมทุกอย่าง
     · "หยุดพักชำระเบี้ย" ยังคุ้มครองอยู่: นับทุนและเบี้ยตามเดิม (เหมือนตารางของสำนักงาน) แต่ไม่มีวันครบกำหนดชำระ
     · สถานะอื่น (ขาดอายุ · ครบสัญญา · เวนคืน/ยกเลิก · ไม่ผ่านการพิจารณา) = ไม่มีผลบังคับ → ยังอยู่ในรายการ แต่ไม่นับในยอดรวมใด ๆ
     · "ชำระครบแล้ว" (ครบระยะเวลาชำระเบี้ยของสัญญาหลัก — ช่อง "ระยะเวลาชำระเบี้ย") = ยังคุ้มครอง นับทุนตามเดิม
       แต่ไม่นับ "เบี้ยสัญญาหลัก" ในยอดรวมใด ๆ (ต่างจากตารางของสำนักงานที่ยังบวกเบี้ยของฉบับที่ชำระครบแล้ว — ผู้ใช้สั่งให้เอาออก 17 ธ.ค. 2569)
       "เบี้ยสัญญาเพิ่มเติม" ของฉบับนั้นยังนับต่อ (ผู้ใช้เลือก 17 ธ.ค. 2569) จนถึงอายุในช่อง "ชำระเบี้ยถึงอายุ" ของสัญญาเพิ่มเติมแต่ละตัว
       เทียบกับวันเกิดของลูกค้า — ไม่ได้กรอกอายุ หรือไม่รู้วันเกิด = ถือว่ายังชำระอยู่ (ดู riderPayStop)
       สัญญาเพิ่มเติมของฉบับที่สัญญาหลักยังชำระอยู่ นับตามเดิมทุกตัว (ยังไม่ได้ดูช่อง "ชำระเบี้ยถึงอายุ" ในกรณีนั้น — แจ้งผู้ใช้ไว้แล้ว)
  ═══════════════════════════════════════════════ */
  const POLICY_ACTIVE = 'มีผลบังคับ';
  const POLICY_HOLIDAY = 'หยุดพักชำระเบี้ย';
  const POLICY_STATUSES = [POLICY_ACTIVE, POLICY_HOLIDAY, 'ขาดอายุ', 'ครบสัญญา', 'เวนคืน/ยกเลิก', 'ไม่ผ่านการพิจารณา'];
  const PAY_MODES = [
    { key: 'รายปี',          per: 'ปี',         perYear: 1,  months: 12 },
    { key: 'ราย 6 เดือน',    per: '6 เดือน',    perYear: 2,  months: 6 },
    { key: 'ราย 3 เดือน',    per: '3 เดือน',    perYear: 4,  months: 3 },
    { key: 'รายเดือน',       per: 'เดือน',      perYear: 12, months: 1 },
    { key: 'ชำระครั้งเดียว',  per: 'ครั้งเดียว',  perYear: 0,  months: 0 },
  ];
  /* รับได้ทั้งกรมธรรม์ (อ่าน p.payMode) และชื่องวดชำระ · ไม่รู้จัก/ว่าง = รายปี */
  function payMode(p) {
    const key = (p && typeof p === 'object') ? p.payMode : p;
    return PAY_MODES.find(m => m.key === key) || PAY_MODES[0];
  }
  /* ตัวคูณระหว่าง "เบี้ยต่องวด" กับค่าที่เก็บ: รายเดือน 12 · ราย 3 เดือน 4 · ราย 6 เดือน 2 · รายปี และชำระครั้งเดียว 1 */
  function payFactor(p) { return payMode(p).perYear || 1; }
  function policyActive(p) { const s = p && p.status; return !s || s === POLICY_ACTIVE || s === POLICY_HOLIDAY; }
  function activePolicies(list) { return (list || []).filter(policyActive); }
  /* งวดแรกตามตารางงวดชำระที่ยังไม่ผ่านวันที่ todayIso — นับจากวันเริ่มกรมธรรม์ทีละงวดตามงวดชำระ (ยังไม่ดูว่าครบระยะชำระเบี้ยหรือยัง)
     '' = บอกไม่ได้ (ไม่มีวันเริ่ม · ชำระครั้งเดียว) */
  function scheduleNext(p, todayIso) {
    const mode = payMode(p);
    if (!p || !mode.months || !p.start) return '';
    /* เริ่มไล่จากงวดที่อยู่ก่อนเดือนของวันนี้ 1–2 งวด (งวดก่อนหน้านั้นผ่านไปแล้วแน่นอน) — ทุกหน้าเรียกสูตรนี้กับทุกกรมธรรม์เพื่อรวมเบี้ย
       กรมธรรม์รายเดือนอายุหลายสิบปีจึงไม่ต้องไล่ทีละงวดตั้งแต่วันเริ่ม */
    const s = SUM_DATE_RE.exec(p.start), t = SUM_DATE_RE.exec(todayIso || '');
    const gone = s && t ? (Number(t[1]) - Number(s[1])) * 12 + Number(t[2]) - Number(s[2]) : 0;
    for (let k = Math.max(1, Math.floor(gone / mode.months) - 1), n = 0; n < 2400; k++, n++) {
      const d = sumAddMonths(p.start, k * mode.months);
      if (!d) break;
      if (d >= todayIso) return d;
    }
    return '';
  }
  /* งวดชำระถัดไปของสัญญาหลักตามวันที่ล้วน ๆ (ไม่ดูสถานะ) ณ วันที่ todayIso
     คืน { date:'YYYY-MM-DD' } = งวดถัดไป · { paidUp:true } = ครบระยะเวลาชำระเบี้ยแล้ว (งวดถัดไปไม่อยู่ในระยะชำระ) · {} = บอกไม่ได้
     (ไม่มีวันเริ่ม · ชำระครั้งเดียว · ไม่ได้กรอกระยะชำระและเลยวันครบสัญญา) — policyDue และ premiumPaidUp ใช้ตัวเดียวกันนี้
     (วันครบกำหนดเรียงตามลำดับงวดเสมอ จึงดูแค่งวดแรกที่ยังไม่ผ่านวันนี้ว่าเลยระยะชำระหรือยัง) */
  function nextInstallment(p, todayIso) {
    const d = scheduleNext(p, todayIso);
    if (!d) return {};
    const pay = Number(p.payYearsMain) || 0;
    const stopAt = pay ? sumAddMonths(p.start, pay * 12) : (p.end || '');
    if (stopAt && d >= stopAt) return pay ? { paidUp: true } : {};
    return { date: d };
  }
  /* สัญญาหลักชำระเบี้ยครบตามระยะเวลาชำระแล้วหรือยัง (= ช่อง "ครบกำหนดชำระเบี้ยฯ" ขึ้น "ชำระครบแล้ว") — ต้องกรอกวันเริ่มและระยะเวลาชำระเบี้ย
     ชำระครั้งเดียวไม่เข้าข้อนี้ (มีกติกาของตัวเอง) */
  function premiumPaidUp(p, todayIso) { return !!nextInstallment(p, todayIso || sumIso(new Date())).paidUp; }
  /* เบี้ยสัญญาหลักของกรมธรรม์นี้นับเป็นเบี้ยต่อปีหรือไม่ — ต้องมีผลบังคับ ไม่ใช่ชำระครั้งเดียว และยังไม่ชำระครบ · todayIso ไม่ส่ง = วันนี้ */
  function premiumCounts(p, todayIso) { return policyActive(p) && payMode(p).perYear > 0 && !premiumPaidUp(p, todayIso); }
  /* เบี้ยสัญญาหลักต่อปีที่นับ (0 เมื่อไม่มีผลบังคับ · ชำระครั้งเดียว · ชำระครบแล้ว) — ใช้แทนการบวก p.premium ตรง ๆ */
  function premiumYear(p, todayIso) { return premiumCounts(p, todayIso) ? (Number(p && p.premium) || 0) : 0; }

  /* วันเกิดของผู้เอาประกัน: รับได้ทั้งข้อมูลลูกค้า (dob / birthdate) และข้อความวันที่ */
  function dobOf(who) { return typeof who === 'string' ? who : (who && (who.dob || who.birthdate)) || ''; }
  /* วันที่สัญญาเพิ่มเติม 1 ตัวหยุดชำระเบี้ย ตามช่อง "ชำระเบี้ยถึงอายุ" (payToAge) ของมัน เทียบกับวันเกิดผู้เอาประกัน
     · ปีกรมธรรม์ที่ผู้เอาประกันอายุไม่เกินอายุนั้น ณ วันครบรอบกรมธรรม์ ยังต้องชำระ (ทุกงวดของปีกรมธรรม์นั้น)
       → หยุด ณ วันครบรอบกรมธรรม์แรกที่อายุเกิน = วันครบรอบแรกตั้งแต่วันเกิดครบ (อายุนั้น + 1) ปีเป็นต้นไป
       เช่น เกิด 10 มี.ค. 2509 · ชำระเบี้ยถึงอายุ 60 · กรมธรรม์เริ่ม 1 พ.ย. → งวด 1 พ.ย. 2569 (อายุ 60) ยังชำระ · หยุดตั้งแต่งวด 1 พ.ย. 2570
     · '' = บอกไม่ได้ (ไม่ได้กรอกอายุ · ไม่รู้วันเกิด · ไม่มีวันเริ่ม) → ถือว่ายังชำระอยู่ */
  function riderPayStop(p, r, who) {
    const n = Number(r && r.payToAge) || 0, dob = dobOf(who);
    const s = SUM_DATE_RE.exec((p && p.start) || '');
    if (!(n > 0) || !s || !SUM_DATE_RE.test(dob)) return '';
    const bday = sumAddMonths(dob, (n + 1) * 12);
    const b = SUM_DATE_RE.exec(bday);
    if (!b) return '';
    for (let k = Math.max(0, Number(b[1]) - Number(s[1]) - 1), i = 0; i < 4; k++, i++) {
      const d = sumAddMonths(p.start, k * 12);
      if (d >= bday) return d;
    }
    return bday;
  }
  /* สัญญาเพิ่มเติมตัวนี้ยังมีงวดที่ต้องชำระหรือไม่ ณ วันที่ todayIso — ดูเฉพาะช่อง "ชำระเบี้ยถึงอายุ" ของมัน (ไม่ดูสถานะ / สัญญาหลัก) */
  function riderPaying(p, r, todayIso, who) {
    const stop = riderPayStop(p, r, who);
    if (!stop) return true;
    const next = scheduleNext(p, todayIso || sumIso(new Date()));
    return !next || next < stop;
  }
  /* สัญญาเพิ่มเติม (p.riders) ที่เบี้ยยังนับเป็นเบี้ยต่อปี ณ วันที่ todayIso
     · กรมธรรม์ไม่มีผลบังคับ / ชำระครั้งเดียว → ไม่นับสักตัว · สัญญาหลักยังชำระอยู่ → นับทุกตัวตามเดิม
     · สัญญาหลักชำระครบแล้ว → นับตัวที่ยังไม่เลย "ชำระเบี้ยถึงอายุ" ของมัน (who = ลูกค้าหรือวันเกิด · ไม่รู้ = นับ) */
  function ridersCounted(p, todayIso, who) {
    p = p || {};
    todayIso = todayIso || sumIso(new Date());
    const riders = Array.isArray(p.riders) ? p.riders : [];
    if (!policyActive(p) || !payMode(p).perYear) return [];
    if (!premiumPaidUp(p, todayIso)) return riders;
    return riders.filter(r => riderPaying(p, r, todayIso, who));
  }

  /* ═══════════════════════════════════════════════
     4b. จัดประเภทเบี้ยประกันเพื่อลดหย่อน  (หน้าคำนวณภาษี 🔄 ดึงข้อมูล · สรุปกรมธรรม์ · PDF ใช้ตัวเดียวกัน)
     นิยาม "ประกันสุขภาพ" ประกาศอธิบดีฯ ฉบับที่ 315: รักษาพยาบาล · ชดเชยทุพพลภาพ/สูญเสียอวัยวะจากเจ็บป่วย-บาดเจ็บ ·
     อุบัติเหตุเฉพาะส่วนรักษา/ทุพพลภาพ/สูญเสียอวัยวะ/กระดูกหัก · โรคร้ายแรง · การดูแลระยะยาว
     → สัญญาเพิ่มเติม ค่ารักษา/โรคร้ายแรง/ทุพพลภาพ = สุขภาพ · ชดเชยรายได้ (HB) และอุบัติเหตุ = ลดหย่อนไม่ได้
       (AIA และเมืองไทยฯ ระบุว่าเบี้ย HB ไม่ได้สิทธิ์) เว้นแต่กรอกยอดที่บริษัทรับรองเป็นสุขภาพ (taxCertHealth)
     กรมธรรม์หลัก: สุขภาพ/โรคร้ายแรง = สุขภาพ · บำนาญ (หรือติ๊ก taxAnnuity) = บำนาญ · PA/อุบัติเหตุ = ไม่นับ ·
       อื่น ๆ = ชีวิต เมื่อกำหนดเวลาคุ้มครอง ≥ 10 ปี (ไม่มีวันสิ้นสุด = ถือว่าผ่าน)
  ═══════════════════════════════════════════════ */
  const TAX_HEALTH_TYPES = ['สุขภาพ', 'โรคร้ายแรง'];
  const TAX_EXCLUDED_TYPES = ['PA', 'อุบัติเหตุ'];
  const RIDER_TAX_CLASS = { medical: 'health', critical: 'health', disability: 'health', income: null, accident: null };
  const RIDER_TAX_LABEL = { medical: 'ค่ารักษาพยาบาล', critical: 'โรคร้ายแรง', disability: 'ทุพพลภาพ', income: 'ชดเชยรายได้', accident: 'อุบัติเหตุ' };
  function policyTermYears(p) {
    if (!p || !p.start || !p.end) return null;
    const s = new Date(p.start), e = new Date(p.end);
    if (isNaN(s) || isNaN(e)) return null;
    return (e - s) / (365.25 * 86400000);
  }
  /* เบี้ยของกรมธรรม์ 1 ฉบับแยกตามประเภทลดหย่อน — ไม่ดูสถานะ/งวดชำระ (ตารางสรุปใช้แสดงเบี้ยของแถวที่ไม่นับยอดด้วย) */
  function premiumBreakdown(p) {
    p = p || {};
    const d = { life: 0, health: 0, annuity: 0, excluded: 0, total: 0, reasons: [] };
    const note = r => { if (!d.reasons.includes(r)) d.reasons.push(r); };
    const mainPrem = Number(p.premium || 0);
    if (mainPrem > 0) {
      if (p.type === 'บำนาญ' || p.taxAnnuity) d.annuity += mainPrem;
      else if (TAX_HEALTH_TYPES.includes(p.type)) d.health += mainPrem;
      else if (TAX_EXCLUDED_TYPES.includes(p.type)) { d.excluded += mainPrem; note('เบี้ย PA/อุบัติเหตุ ลดหย่อนไม่ได้ (ยกเว้นส่วนที่บริษัทรับรองเป็นสุขภาพ)'); }
      else {
        const term = policyTermYears(p);
        if (term != null && term < 10) { d.excluded += mainPrem; note('กำหนดเวลาคุ้มครองไม่ถึง 10 ปี ลดหย่อนไม่ได้'); }
        else d.life += mainPrem;
      }
    }
    const riders = Array.isArray(p.riders) ? p.riders : [];
    riders.forEach(r => {
      const prem = Number(r.premium || 0);
      if (prem <= 0) return;
      if (RIDER_TAX_CLASS[r.type] === 'health') d.health += prem;
      else { d.excluded += prem; note((RIDER_TAX_LABEL[r.type] || r.type) + ' ลดหย่อนไม่ได้'); }
    });
    if (!riders.length) {   /* กรมธรรม์รุ่นเก่า (ช่องเดี่ยว) */
      d.health += Number(p.riderHealthPrem || 0) + Number(p.riderCriticalPrem || 0) + Number(p.riderDisabilityPrem || 0);
      const ex = Number(p.riderIncomePrem || 0) + Number(p.riderAccidentPrem || 0);
      if (ex > 0) { d.excluded += ex; note('ชดเชยรายได้/อุบัติเหตุ ลดหย่อนไม่ได้'); }
    }
    /* ยอดที่บริษัทรับรองเป็นเบี้ยสุขภาพ (เช่น ส่วนรักษาพยาบาลของ PA) — กรอกจากหนังสือรับรอง */
    const cert = Number(p.taxCertHealth || 0);
    if (cert > 0) { d.health += cert; d.excluded = Math.max(d.excluded - cert, 0); }
    d.total = d.life + d.health + d.annuity + d.excluded;
    return d;
  }
  /* เบี้ยต่อปีของกรมธรรม์ 1 ฉบับเฉพาะส่วนที่ "นับ" ณ วันที่ todayIso แยกประเภทลดหย่อน (รูปเดียวกับ premiumBreakdown) — กติกาหมวด 4a
     · ไม่มีผลบังคับ / ชำระครั้งเดียว → ไม่นับทั้งฉบับ (why 'status' | 'single')
     · สัญญาหลักชำระครบแล้ว (why 'paidup') → ไม่นับเบี้ยสัญญาหลัก · เบี้ยสัญญาเพิ่มเติมยังนับ เว้นตัวที่เลย "ชำระเบี้ยถึงอายุ" ของมันแล้ว
       (สัญญาเพิ่มเติมแบบช่องเดี่ยวของกรมธรรม์รุ่นเก่าไม่มีช่องอายุ → นับ) · ยอดที่บริษัทรับรองเป็นสุขภาพใช้ได้ไม่เกินเบี้ยกลุ่ม "ไม่นับ" ที่ยังชำระอยู่
     · นอกนั้นนับทั้งฉบับ (why '')
     who = ลูกค้าหรือวันเกิด (ใช้กับ "ชำระเบี้ยถึงอายุ") · เพิ่ม why · off = ยอดที่ไม่นับ (offMain สัญญาหลัก + offRiders สัญญาเพิ่มเติม) */
  const LEGACY_RIDER_PREMS = ['riderHealthPrem', 'riderCriticalPrem', 'riderDisabilityPrem', 'riderIncomePrem', 'riderAccidentPrem'];
  function premiumBreakdownAt(p, todayIso, who) {
    p = p || {};
    todayIso = todayIso || sumIso(new Date());
    const main = Number(p.premium) || 0;
    const full = premiumBreakdown(p);
    const whole = !policyActive(p) ? 'status' : !payMode(p).perYear ? 'single' : '';
    if (whole) return { life: 0, health: 0, annuity: 0, excluded: 0, total: 0, reasons: [], why: whole, off: full.total, offMain: main, offRiders: Math.max(full.total - main, 0) };
    if (!premiumPaidUp(p, todayIso)) return Object.assign(full, { why: '', off: 0, offMain: 0, offRiders: 0 });
    const riders = Array.isArray(p.riders) ? p.riders : [];
    const keep = ridersCounted(p, todayIso, who);
    const part = Object.assign({}, p, { premium: 0, riders: keep, taxCertHealth: 0 });
    if (riders.length) LEGACY_RIDER_PREMS.forEach(k => { part[k] = 0; });   /* มีสัญญาเพิ่มเติมแบบรายการแล้ว ช่องเดี่ยวรุ่นเก่าไม่ถูกนับอยู่เดิม */
    const d = premiumBreakdown(part);
    const cert = Math.min(Number(p.taxCertHealth) || 0, d.excluded);
    if (cert > 0) { d.health += cert; d.excluded -= cert; }
    const offRiders = riders.filter(r => keep.indexOf(r) < 0).reduce((s, r) => s + (Number(r.premium) || 0), 0);
    return Object.assign(d, { why: 'paidup', off: main + offRiders, offMain: main, offRiders: offRiders });
  }
  /* เบี้ยต่อปีรวมของรายการกรมธรรม์ แยกประเภทลดหย่อน — นับเฉพาะส่วนที่ยังชำระอยู่ (premiumBreakdownAt · หมวด 4a)
     byPolicy เรียงตรงกับ policies ที่ส่งเข้ามา · ฉบับที่มีเบี้ยไม่นับ (ทั้งฉบับหรือบางส่วน) มี skipped ('status' | 'single' | 'paidup') + skipReason
     ('status' / 'single' = 0 ทุกช่อง · 'paidup' = เหลือเฉพาะเบี้ยสัญญาเพิ่มเติมที่ยังนับ)
     notes = เหตุผลของเบี้ยในช่อง excluded เท่านั้น · skipped[] = ยอดที่ไม่นับของแต่ละฉบับ { name, reason, amount } (แยกไว้ ไม่ปนกับ notes)
     todayIso = วันที่ใช้ตัดสินว่าชำระครบแล้ว (ไม่ส่ง = วันนี้) · who = ลูกค้าหรือวันเกิด (ใช้กับ "ชำระเบี้ยถึงอายุ" ของสัญญาเพิ่มเติม) */
  function policyPremiums(policies, todayIso, who) {
    todayIso = todayIso || sumIso(new Date());
    const out = { life: 0, health: 0, annuity: 0, excluded: 0, total: 0, notes: [], skipped: [], byPolicy: [] };
    (policies || []).forEach((p, i) => {
      p = p || {};
      const name = p.name || p.type || ('กรมธรรม์ ' + (i + 1));
      const d = premiumBreakdownAt(p, todayIso, who);
      if (d.why) {
        const reason = d.why === 'single' ? 'ชำระครั้งเดียว ไม่นับเป็นเบี้ยต่อปี (ลดหย่อนได้เฉพาะปีที่ชำระ)'
          : d.why === 'status' ? 'สถานะ “' + p.status + '” ไม่นับเบี้ย'
          : (d.total > 0 ? 'สัญญาหลักชำระเบี้ยครบแล้ว นับเฉพาะเบี้ยสัญญาเพิ่มเติม' : 'ชำระเบี้ยครบแล้ว ไม่นับเป็นเบี้ยต่อปี') + ' (ถ้างวดสุดท้ายชำระในปีภาษีนี้ ให้กรอกเบี้ยเอง)';
        if (d.off > 0) out.skipped.push({ name, reason, amount: d.off });
        d.skipped = d.why; d.skipReason = reason;
      }
      d.reasons.forEach(r => out.notes.push({ name, reason: r }));
      out.byPolicy.push(d);
      out.life += d.life; out.health += d.health; out.annuity += d.annuity; out.excluded += d.excluded;
    });
    out.total = out.life + out.health + out.annuity + out.excluded;
    return out;
  }

  /* ═══════════════════════════════════════════════
     5. สุขภาพ / ทุนประกันแนะนำ  (= health-insurance.html computeRecommendations + policies.html computeRecommendedCoverage เดิม)
  ═══════════════════════════════════════════════ */
  const HEALTH_ROWS = [
    { key: 'roomMeal',          label: 'ค่าห้อง ค่าอาหาร (ต่อวัน)' },
    { key: 'perVisit',          label: 'วงเงินค่ารักษา (ต่อครั้ง)' },
    { key: 'opdPerVisit',       label: 'ผู้ป่วยนอก (ต่อครั้ง)' },
    { key: 'opdPerYear',        label: 'ผู้ป่วยนอก (ต่อปี)' },
    { key: 'incomeReplace',     label: 'ชดเชยรายได้ (รายวัน)' },
    { key: 'ciEarly',           label: 'โรคร้ายแรง (ระยะต้น-ปานกลาง)' },
    { key: 'ciSevere',          label: 'โรคร้ายแรง (ระยะรุนแรง)' },
    { key: 'accidentWeekly',    label: 'ชดเชยอุบัติเหตุ (ต่อสัปดาห์)' },
    { key: 'accidentTreatment', label: 'ค่ารักษาอุบัติเหตุ (ต่อครั้ง)' },
    { key: 'disability',        label: 'ทุพพลภาพ' },
  ];
  const HEALTH_TIER = {
    state:         { perVisitMult: 100, opdRatio: 0.25, accidentTreat: 50000  },
    mid:           { perVisitMult: 130, opdRatio: 0.27, accidentTreat: 100000 },
    premium:       { perVisitMult: 150, opdRatio: 0.30, accidentTreat: 200000 },
    international: { perVisitMult: 200, opdRatio: 0.35, accidentTreat: 500000 },
  };
  function hospitalTier(rate) { return rate < 3000 ? 'state' : rate < 6000 ? 'mid' : rate < 10000 ? 'premium' : 'international'; }
  /* วงเงินแนะนำ 10 รายการ จากโรงพยาบาล/ห้องที่เลือก อายุ รายได้ · rec = รวมค่าที่ตัวแทนแก้เอง (customRecommendations) · auto = สูตรล้วน
     hi ไม่ส่ง → ใช้ client.healthInputs · เลือก VIP แต่โรงพยาบาลไม่มีราคา VIP → ใช้ห้องมาตรฐาน */
  function healthRecommend(client, hi) {
    client = client || {};
    hi = hi || client.healthInputs || {};
    const hospital = hi.hospital || null;
    const useVip = hi.tier === 'vip' && hospital && Number(hospital.vip) > 0;
    const hospitalRate = hospital ? Number(useVip ? hospital.vip : hospital.std) || 0 : 0;
    const rate = hospitalRate || 3000;
    const m = HEALTH_TIER[hospitalTier(rate)];
    const monthlyIncome = incomeAnnual(client) / 12;
    const annualIncome = monthlyIncome * 12;
    const dailyIncome = monthlyIncome / 30;
    const age = ageInt(client.dob || client.birthdate) || 35;
    const ageMult = age < 30 ? 0.85 : age < 45 ? 1.0 : age < 60 ? 1.2 : 1.4;
    const baseMonthly = monthlyIncome || 30000;
    const auto = {
      roomMeal:          rate,
      perVisit:          Math.max(Math.round(rate * m.perVisitMult * ageMult / 100000) * 100000, 100000),
      opdPerVisit:       Math.max(Math.round(rate * m.opdRatio / 100) * 100, 500),
      opdPerYear:        Math.max(Math.round(rate * m.opdRatio * 20 / 1000) * 1000, 5000),
      incomeReplace:     Math.max(Math.round(dailyIncome * 0.7 / 500) * 500, 1500),
      ciEarly:           Math.max(Math.round(annualIncome * 2 / 100000) * 100000, 500000),
      ciSevere:          Math.max(Math.round(annualIncome * 5 / 100000) * 100000, 2000000),
      accidentWeekly:    Math.max(Math.round(dailyIncome * 7 / 1000) * 1000, 5000),
      accidentTreatment: Math.max(Math.round(m.accidentTreat * ageMult / 10000) * 10000, 50000),
      disability:        Math.max(Math.round(baseMonthly * 24 * ageMult / 100000) * 100000, 1000000),
    };
    const custom = hi.customRecommendations || {};
    const rec = {};
    Object.keys(auto).forEach(k => { rec[k] = (custom[k] != null && custom[k] !== '') ? (Number(custom[k]) || 0) : auto[k]; });
    return { rec, auto, custom, hospital, rate, roomType: useVip ? 'VIP' : 'STD', tierKey: hospitalTier(rate), age, ageMult, monthlyIncome };
  }
  /* ความคุ้มครองที่มีจากสัญญาเพิ่มเติมในสรุปกรมธรรม์ (ชื่อช่องตรงกับฟอร์ม renderRiderFields) */
  function healthFromPolicies(client) {
    const out = {};
    const add = (k, v) => { const n = Number(v || 0); if (n > 0) out[k] = (out[k] || 0) + n; };
    activePolicies(client && client.policies).forEach(p => {   /* เฉพาะกรมธรรม์ที่มีผลบังคับ (หมวด 4a) */
      const riders = Array.isArray(p.riders) ? p.riders : [];
      riders.forEach(r => {
        if (r.type === 'medical') { add('roomMeal', r.roomMeal); add('perVisit', r.perVisit); add('opdPerVisit', r.opdPerVisit); add('opdPerYear', r.opdPerYear); }
        else if (r.type === 'income') add('incomeReplace', r.dailyComp);
        else if (r.type === 'critical') { add('ciEarly', r.ciEarly); add('ciSevere', r.ciSevere); }
        else if (r.type === 'accident') {
          const weekly = ['disComplete', 'disPartial'].filter(k => (r[k + 'Freq'] || 'ต่อสัปดาห์') === 'ต่อสัปดาห์').map(k => Number(r[k] || 0));
          add('accidentWeekly', Math.max(0, ...weekly));
        }
        else if (r.type === 'disability') add('disability', r.disabilityAmt);
      });
      /* กรมธรรม์รุ่นเก่าที่ไม่มีสัญญาเพิ่มเติมแบบใหม่ — ช่องเดี่ยว (coverage เฉพาะประเภทสุขภาพ ไม่เอาทุนชีวิตมานับ) */
      if (!riders.some(r => r.type === 'medical'))    add('perVisit', p.type === 'สุขภาพ' ? (p.coverage || p.riderHealthCov) : p.riderHealthCov);
      if (!riders.some(r => r.type === 'critical'))   add('ciSevere', p.riderCriticalCov);
      if (!riders.some(r => r.type === 'disability')) add('disability', p.riderDisabilityMonthly);
    });
    return out;
  }
  /* ตารางสุขภาพ: แนะนำ vs มีแล้ว (ค่าที่กรอกในคอลัมน์ "เตรียมไว้แล้ว" · ไม่ได้กรอก → จากสัญญาเพิ่มเติม) */
  function healthCalc(client) {
    client = client || {};
    const hi = client.healthInputs || {};
    const h = healthRecommend(client, hi);
    const fromPolicies = healthFromPolicies(client);
    const prepared = hi.prepared || {};
    const rows = HEALTH_ROWS.map(r => {
      const typed = prepared[r.key];
      const have = (typed != null && typed !== '') ? (Number(typed) || 0) : Number(fromPolicies[r.key] || 0);
      const need = Number(h.rec[r.key] || 0);
      return { key: r.key, label: r.label, have, need, ok: need > 0 && have >= need };
    });
    const ipd = rows.find(r => r.key === 'perVisit');
    return {
      target: ipd.need, have: ipd.have, gap: Math.max(ipd.need - ipd.have, 0),
      rows, okCount: rows.filter(r => r.ok).length,
      hospital: h.hospital, roomType: h.roomType, rate: h.rate, rec: h.rec, auto: h.auto,
    };
  }
  /* ค่าแนะนำที่ตัวแทนกำหนดเอง (รายลูกค้า) — เก็บที่เดียวต่อ 1 ตัวเลข ทุกหน้าจึงเห็นค่าเดียวกัน
     · สุขภาพ / โรคร้ายแรง / ค่าชดเชย / ทุพพลภาพ → healthInputs.customRecommendations (ช่องเดียวกับคอลัมน์ "แนะนำ" ของหน้าประกันสุขภาพ)
     · ชีวิต / อุบัติเหตุ → client.coverageTargets (หน้าประกันสุขภาพไม่มีสองรายการนี้) */
  const COVER_TARGETS = {
    life:       { where: 'targets', key: 'life' },
    health:     { where: 'health',  key: 'perVisit' },
    ci:         { where: 'health',  key: 'ciSevere' },
    pa:         { where: 'targets', key: 'pa' },
    incomeRep:  { where: 'health',  key: 'incomeReplace' },
    disability: { where: 'health',  key: 'disability' },
  };
  function coverTargetSlot(client, name, create) {
    const t = COVER_TARGETS[name];
    if (!t || !client) return null;
    if (t.where === 'health') {
      if (!client.healthInputs) { if (!create) return null; client.healthInputs = {}; }
      if (!client.healthInputs.customRecommendations) { if (!create) return null; client.healthInputs.customRecommendations = {}; }
      return { obj: client.healthInputs.customRecommendations, key: t.key };
    }
    if (!client.coverageTargets) { if (!create) return null; client.coverageTargets = {}; }
    return { obj: client.coverageTargets, key: t.key };
  }
  /* ค่าที่กำหนดเองของรายการนั้น · ไม่ได้กำหนด → null (0 = ตั้งใจไม่ตั้งเป้า ไม่ใช่ "ไม่ได้กำหนด") */
  function coverTarget(client, name) {
    const s = coverTargetSlot(client, name, false);
    if (!s) return null;
    const v = s.obj[s.key];
    return (v == null || v === '') ? null : Math.max(Number(v) || 0, 0);
  }
  /* กำหนด / ยกเลิก (value = null หรือ '' → กลับไปใช้สูตร) — แก้ที่ object ลูกค้าที่ส่งเข้ามา ผู้เรียกเป็นคนบันทึก */
  function setCoverTarget(client, name, value) {
    if (value == null || value === '') {
      const s = coverTargetSlot(client, name, false);
      if (s) delete s.obj[s.key];
      return;
    }
    const s = coverTargetSlot(client, name, true);
    if (s) s.obj[s.key] = Math.max(Number(value) || 0, 0);
  }

  /* ทุนแนะนำ (หน้าแรก / สรุปกรมธรรม์ / PDF) — แต่ละค่า { value, basis, custom, auto, autoBasis, detail }
     value = ค่าที่ใช้จริง (ค่าที่ตัวแทนกำหนดเองถ้ามี ไม่มีใช้สูตร) · auto / autoBasis = ค่าตามสูตรและที่มาแบบย่อ
     detail = วิธีคิดของสูตรพร้อมตัวเลขของลูกค้ารายนี้ (หน้าสรุปกรมธรรม์แสดงใต้ปุ่ม "ที่มา / ปรับค่าแนะนำ")
     ชีวิต: ภาระที่นับรวมในหน้าประกันชีวิต · ไม่มี → 10× รายได้/ปี + หนี้สิน (ขั้นต่ำ 1M)
     สุขภาพ/โรคร้ายแรง/ชดเชยรายได้/ทุพพลภาพ: สูตรหน้าประกันสุขภาพ (healthRecommend) · อุบัติเหตุ 2× รายได้ (ขั้นต่ำ 500K)
     ทุพพลภาพเป็น "ทุนก้อน" (รายได้ 24 เดือน × ตัวคูณอายุ ขั้นต่ำ 1M) ให้เทียบกับทุนทุพพลภาพของสัญญาเพิ่มเติมได้
     — เดิมใช้ 65% ของรายได้/เดือน ซึ่งเป็นเงินรายเดือน เทียบกับทุนก้อนไม่ได้ (ขึ้น "เพียงพอ" เสมอ) */
  function recommendCoverage(client) {
    client = client || {};
    const f = v => Math.round(Number(v) || 0).toLocaleString('th-TH');
    const annualIncome = incomeAnnual(client);
    const monthlyIncome = annualIncome / 12, dailyIncome = monthlyIncome / 30;
    const age = ageInt(client.dob || client.birthdate);
    const totalDebt = sum(client.liabilities, l => l.principal || l.amount);
    const li = client.lifeInputs || {};
    const counted = r => r && r.included !== false;
    const debtNeed = sum((li.debts || []).filter(counted), r => r.amount);
    const respNeed = sum((li.responsibilities || []).filter(counted), r => r.amount);
    const need = debtNeed + respNeed;
    const noIncome = 'ยังไม่ได้กรอกรายได้ของลูกค้า';
    /* ต่อท้ายวิธีคิด: การปัดเศษ (ถ้าปัดแล้วค่าเปลี่ยน) และค่าขั้นต่ำ (ถ้าต่ำกว่า) — ให้บรรทัดอธิบายจบที่ตัวเลขเดียวกับค่าตามสูตรเสมอ */
    const finish = (raw, step, min, stepLabel) => {
      const r = step ? Math.round(raw / step) * step : raw;
      return (step && r !== Math.round(raw) ? ` → ${stepLabel} ${f(r)}` : '') + (r < min ? ` → ต่ำกว่าขั้นต่ำ จึงใช้ ${f(min)}` : '');
    };

    const lifeRaw = annualIncome * 10 + totalDebt;
    const lifeAuto = need > 0
      ? { value: need, basis: 'ภาระที่นับรวมในหน้าประกันชีวิต',
          detail: `รวมรายการที่ติ๊กนับรวมในหน้าประกันชีวิต: หนี้สิน ${f(debtNeed)} + ความรับผิดชอบ ${f(respNeed)} = ${f(need)}` }
      : { value: Math.max(lifeRaw, 1000000), basis: annualIncome > 0 ? '10× รายได้/ปี + หนี้สิน' : 'ค่าเริ่มต้น',
          detail: `ยังไม่ได้กรอกภาระในหน้าประกันชีวิต จึงใช้ 10 × รายได้ต่อปี ${f(annualIncome)} + หนี้สิน ${f(totalDebt)} = ${f(lifeRaw)}${finish(lifeRaw, 0, 1000000)}` };

    const h = healthRecommend(client);
    const tier = HEALTH_TIER[h.tierKey];
    const ageNote = age ? `อายุ ${age} ปี` : 'ยังไม่ได้กรอกวันเกิด ใช้อายุ 35 ปี';   /* healthRecommend ใช้ 35 เมื่อไม่มีอายุ */
    const pvRaw = h.rate * tier.perVisitMult * h.ageMult;
    const healthAuto = { value: h.auto.perVisit,
      basis: h.hospital ? `ตาม ${h.hospital.name} (${h.roomType}) ในหน้าประกันสุขภาพ` : 'ค่าห้องอ้างอิง 3,000/วัน — ยังไม่เลือกโรงพยาบาล',
      detail: `ค่าห้อง ${f(h.rate)}/วัน${h.hospital ? ` (${h.hospital.name} ${h.roomType})` : ' (ค่าอ้างอิง ยังไม่ได้เลือกโรงพยาบาลในหน้าประกันสุขภาพ)'} × ${tier.perVisitMult} เท่าตามระดับค่าห้อง × ${h.ageMult} (${ageNote}) = ${f(pvRaw)}${finish(pvRaw, 100000, 100000, 'ปัดเป็นหลักแสน')}` };

    const ciRaw = annualIncome * 5;
    const ciAuto = { value: h.auto.ciSevere, basis: annualIncome > 0 ? '5× รายได้/ปี' : 'ค่าเริ่มต้น',
      detail: annualIncome > 0 ? `5 × รายได้ต่อปี ${f(annualIncome)} = ${f(ciRaw)}${finish(ciRaw, 100000, 2000000, 'ปัดเป็นหลักแสน')}` : `${noIncome} จึงใช้ขั้นต่ำ 2,000,000` };

    const paRaw = annualIncome * 2;
    const paAuto = { value: Math.max(paRaw, 500000), basis: annualIncome > 0 ? '2× รายได้/ปี' : 'ค่าเริ่มต้น',
      detail: annualIncome > 0 ? `2 × รายได้ต่อปี ${f(annualIncome)} = ${f(paRaw)}${finish(paRaw, 0, 500000)}` : `${noIncome} จึงใช้ขั้นต่ำ 500,000` };

    const irRaw = dailyIncome * 0.7;
    const incomeRepAuto = { value: h.auto.incomeReplace, basis: dailyIncome > 0 ? '70% ของรายได้/วัน' : 'ค่าเริ่มต้น',
      detail: dailyIncome > 0
        ? `70% × รายได้ต่อวัน ${f(dailyIncome)} (รายได้ต่อเดือน ${f(monthlyIncome)} ÷ 30) = ${f(irRaw)}${finish(irRaw, 500, 1500, 'ปัดทีละ 500 เป็น')}`
        : `${noIncome} จึงใช้ขั้นต่ำ 1,500/วัน` };

    const disBase = monthlyIncome || 30000, disRaw = disBase * 24 * h.ageMult;
    const disabilityAuto = { value: h.auto.disability, basis: monthlyIncome > 0 ? 'รายได้ 24 เดือน × ตัวคูณอายุ' : 'ค่าเริ่มต้น',
      detail: `รายได้ต่อเดือน ${f(disBase)}${monthlyIncome > 0 ? '' : ' (ค่าอ้างอิง เพราะ' + noIncome + ')'} × 24 เดือน × ${h.ageMult} (${ageNote}) = ${f(disRaw)}${finish(disRaw, 100000, 1000000, 'ปัดเป็นหลักแสน')}` };

    /* ค่าที่กำหนดเองชนะสูตร — เก็บค่าตามสูตรไว้ด้วย (แสดง "ตามสูตร …" และใช้ตอนกดกลับไปใช้สูตร) */
    const out = (name, auto) => {
      const c = coverTarget(client, name);
      return c == null
        ? { value: auto.value, basis: auto.basis, custom: false, auto: auto.value, autoBasis: auto.basis, detail: auto.detail }
        : { value: c, basis: 'กำหนดเอง', custom: true, auto: auto.value, autoBasis: auto.basis, detail: auto.detail };
    };
    return { annualIncome, age, totalDebt,
      life: out('life', lifeAuto), health: out('health', healthAuto), ci: out('ci', ciAuto),
      pa: out('pa', paAuto), incomeRep: out('incomeRep', incomeRepAuto), disability: out('disability', disabilityAuto) };
  }
  /* ทุนชีวิตที่จะส่งต่อให้ทายาท = ทุนชีวิตรวมของกรมธรรม์ทุกแบบที่จ่ายเมื่อเสียชีวิต (ไม่นับสุขภาพ/โรคร้ายแรง/PA/อุบัติเหตุ) */
  const LIFE_TYPES = ['ชีวิต', 'ทุนชีวิต', 'ตลอดชีพ', 'สะสมทรัพย์', 'บำนาญ', 'Unit Linked', 'การศึกษา', 'เกษียณ', 'ลดหย่อนภาษี', 'ลงทุน', 'ส่งมอบ'];
  function legacyCover(client) {
    const pols = activePolicies(client && client.policies).filter(p => LIFE_TYPES.includes(p.type) && Number(p.lifeCoverage || p.coverage || 0) > 0);
    return { cover: sum(pols, p => p.lifeCoverage || p.coverage), count: pols.length, legacyTypeCount: pols.filter(p => p.type === 'ส่งมอบ').length };
  }

  /* ── ความคุ้มครองที่ "มีอยู่" เทียบกับทุนแนะนำ 6 แกน ──
     ใช้ร่วมกัน: กราฟใยแมงมุม + ตารางช่องโหว่ของหน้าสรุปกรมธรรม์ · กราฟรายคนในสรุปทั้งครอบครัว (family-summary.js)
     ย้ายมาจาก policies.html (coverageHaveByType / getRiderCoverageByCategory / coverageAxisRows) — กติกาเดิมทุกข้อ ไม่ได้เปลี่ยนตัวเลข */
  /* ประเภทกรมธรรม์ → หมวดที่ทุนหลักของมันถูกนับ (ประเภทที่ไม่อยู่ในรายการ → หมวดชื่อเดียวกับประเภท ซึ่งไม่ตรงกับแกนใด) */
  const COVER_TYPE_COL = {
    'ชีวิต': 'ชีวิต', 'ทุนชีวิต': 'ชีวิต', 'ตลอดชีพ': 'ชีวิต', 'สะสมทรัพย์': 'ชีวิต', 'Unit Linked': 'ชีวิต',
    'สุขภาพ': 'สุขภาพ', 'โรคร้ายแรง': 'โรคร้ายแรง', 'อุบัติเหตุ': 'อุบัติเหตุ', 'PA': 'อุบัติเหตุ',
    'บำนาญ': 'บำนาญ', 'เกษียณ': 'บำนาญ', 'ลดหย่อนภาษี': 'บำนาญ',
    'ลงทุน': 'อื่นๆ', 'การศึกษา': 'อื่นๆ', 'ส่งมอบ': 'อื่นๆ', 'รถยนต์': 'รถยนต์',
  };
  /* หมวดของสัญญาเพิ่มเติม → ชนิดใน p.riders + ช่องที่ใช้เป็น "ทุน" ของหมวด · legacy = ช่องเดี่ยวของกรมธรรม์รุ่นเก่า (ใช้เมื่อไม่มี riders[] ชนิดนั้น) */
  const RIDER_COVER = {
    health:     { type: 'medical',    field: 'perVisit',        legacy: p => (p.type === 'สุขภาพ' ? p.coverage : 0) || p.riderHealthCov },
    critical:   { type: 'critical',   field: 'ciSevere',        legacy: p => p.riderCriticalCov },
    accident:   { type: 'accident',   field: 'deathByAccident', legacy: p => p.riderAccidentCov },
    income:     { type: 'income',     field: 'dailyComp',       legacy: p => p.riderIncomeDaily },
    disability: { type: 'disability', field: 'disabilityAmt',   legacy: p => p.riderDisabilityMonthly },
  };
  /* ทุนของสัญญาเพิ่มเติมในกรมธรรม์ 1 ฉบับ ตามหมวด (health | critical | accident | income | disability) */
  function riderCoverage(p, category) {
    const def = RIDER_COVER[category];
    p = p || {};
    if (!def) return 0;
    const riders = (Array.isArray(p.riders) ? p.riders : []).filter(r => r && r.type === def.type);
    if (riders.length) return riders.reduce((s, r) => s + (Number(r[def.field]) || 0), 0);
    return Number(def.legacy(p)) || 0;
  }
  /* ความคุ้มครองที่มีอยู่ แยกตามหมวด → { 'ชีวิต': n, 'สุขภาพ': n, … } — นับเฉพาะกรมธรรม์ที่มีผลบังคับ (ไม่ว่าผู้เรียกจะส่งรายการแบบไหนมา)
     ทุนหลักลงหมวดตามประเภท (primaryCoverage) · สัญญาเพิ่มเติมนับเฉพาะหมวดที่ต่างจากประเภทหลัก (กันนับซ้ำกับทุนหลัก)
     · กรมธรรม์สุขภาพที่กรอกเงินเอาประกันไว้ นับเข้า "ชีวิต" ด้วย (กติกาเดิมของกราฟ) */
  function coverageHave(policies) {
    const by = {};
    const add = (col, v) => { v = Number(v) || 0; if (v > 0) by[col] = (by[col] || 0) + v; };
    activePolicies(policies).forEach(p => {
      p = p || {};
      const col = COVER_TYPE_COL[p.type] || p.type;
      by[col] = (by[col] || 0) + primaryCoverage(p);
      if (p.type === 'สุขภาพ') add('ชีวิต', p.lifeCoverage);
      if (p.type !== 'สุขภาพ') add('สุขภาพ', riderCoverage(p, 'health'));
      if (p.type !== 'โรคร้ายแรง') add('โรคร้ายแรง', riderCoverage(p, 'critical'));
      if (p.type !== 'อุบัติเหตุ') add('อุบัติเหตุ', riderCoverage(p, 'accident'));
      add('ค่าชดเชย', riderCoverage(p, 'income'));
      add('ทุพพลภาพ', riderCoverage(p, 'disability'));
    });
    return by;
  }
  /* 6 แกน: key = ชื่อใน recommendCoverage / setCoverTarget · type = หมวดของ coverageHave · unit = หน่วยต่อท้ายจำนวนเงิน */
  const COVER_AXES = [
    { key: 'life',       type: 'ชีวิต',       label: 'ชีวิต',             unit: '' },
    { key: 'health',     type: 'สุขภาพ',      label: 'สุขภาพ (ต่อครั้ง)', unit: '' },
    { key: 'ci',         type: 'โรคร้ายแรง',  label: 'โรคร้ายแรง',        unit: '' },
    { key: 'pa',         type: 'อุบัติเหตุ',   label: 'อุบัติเหตุ',         unit: '' },
    { key: 'incomeRep',  type: 'ค่าชดเชย',    label: 'ค่าชดเชย (฿/วัน)',   unit: '/วัน' },
    { key: 'disability', type: 'ทุพพลภาพ',    label: 'ทุพพลภาพ (ทุน)',     unit: '' },
  ];
  /* แถวของแต่ละแกน: มีอยู่ · แนะนำ (ค่าที่ตัวแทนกำหนดเองถ้ามี) · % (ไม่เกิน 150) · noTarget = ตัวแทนกำหนดค่าแนะนำเป็น 0 (ไม่ตั้งเป้า)
     level: none = ไม่ตั้งเป้า · danger = ต่ำกว่า 50% · warn = ต่ำกว่า 100% · ok = ครบระดับที่แนะนำ */
  function coverageAxes(policies, client) {
    const rec = recommendCoverage(client);
    const by = coverageHave(policies);
    return COVER_AXES.map(a => {
      const r = rec[a.key], have = by[a.type] || 0;
      const noTarget = !(r.value > 0);
      const pct = noTarget ? 100 : Math.min(Math.round((have / r.value) * 100), 150);
      return Object.assign({}, a, { rec: r, recommend: r.value, have: have, pct: pct, noTarget: noTarget,
        level: noTarget ? 'none' : pct < 50 ? 'danger' : pct < 100 ? 'warn' : 'ok' });
    });
  }

  /* ═══════════════════════════════════════════════
     6. ตารางสรุปความคุ้มครอง — รูปแบบตารางของสำนักงาน  (หน้าสรุปกรมธรรม์ และไฟล์สรุปแผน/PDF ใช้ชุดเดียวกัน)
  ═══════════════════════════════════════════════ */
  /* คอลัมน์ตามตารางของสำนักงาน (แอปสรุปกรมธรรม์) · cov = คอลัมน์ความคุ้มครอง (มียอดรวม)
     w = ความกว้างที่พอดีเนื้อหาเมื่อตัวอักษร 11px (ผลรวม ÷ 11 = ความกว้างตารางเป็น em — หน้าใช้ย่อ/ขยายตัวอักษรให้ตารางพอดีกล่อง)
     card = ชื่อเต็มบนการ์ดจอแคบ · hint = คำอธิบายเมื่อชี้ที่หัวคอลัมน์
     คอลัมน์ที่แสดงเฉพาะเมื่อมีข้อมูล (optional — ดู policySummary): "บริษัท" เมื่อมีมากกว่า 1 บริษัท · "ตัวแทนที่ดูแล" และ
     "เจ็บป่วยระยะสุดท้าย" เมื่อมีกรมธรรม์ที่กรอกไว้ · "เบี้ยฯ รายงวด" เมื่อมีกรมธรรม์ที่ไม่ได้ชำระรายปี ·
     "อื่น ๆ" เมื่อมีรายการ และไม่รวมยอด (เป็นคนละประเภทกัน) */
  const SUM_COLS = [
    { key: 'no',        title: 'ลำดับ',                w: 26 },
    { key: 'company',   title: 'บริษัท',               w: 46, optional: true },
    { key: 'number',    title: 'เลข\nกรมธรรม์',        w: 70 },
    { key: 'plan',      title: 'แบบประกัน',            w: 92 },
    { key: 'agent',     title: 'ตัวแทน\nที่ดูแล',       w: 56, optional: true },
    { key: 'start',     title: 'วันที่เริ่ม\nกธ.',       w: 55 },
    { key: 'end',       title: 'วันครบ\nสัญญา',        w: 55 },
    { key: 'due',       title: 'ครบกำหนด\nชำระเบี้ยฯ',  w: 56, hint: 'วันครบกำหนดชำระเบี้ยงวดถัดไปตามงวดชำระของกรมธรรม์ จนครบระยะเวลาชำระเบี้ย' },
    { key: 'life',  cov: true, title: 'ทุนประกัน',      w: 65 },
    { key: 'tpd',   cov: true, title: 'ทุพพลภาพ',       w: 58 },
    { key: 'death', cov: true, title: 'มรณ/\nมะเร็ง',   w: 52, hint: 'เงินชดเชยกรณีเสียชีวิตของสัญญาเพิ่มเติมโรคร้ายแรง' },
    { key: 'term',  cov: true, title: 'เจ็บป่วย\nระยะสุดท้าย', w: 56, optional: true, card: 'เจ็บป่วยระยะสุดท้าย' },
    { key: 'room',  cov: true, title: 'ค่าห้อง',        w: 44, unit: '/วัน' },
    { key: 'ai',    cov: true, title: 'AI',             w: 58, hint: 'อุบัติเหตุ (เสียชีวิตจากอุบัติเหตุ)', card: 'อุบัติเหตุ (AI)' },
    { key: 'ci',    cov: true, title: 'CI/ECIR',        w: 58, hint: 'โรคร้ายแรง (ระยะรุนแรง)', card: 'โรคร้ายแรง (CI)' },
    { key: 'hb',    cov: true, title: 'HB',             w: 44, unit: '/วัน', hint: 'ชดเชยรายวันเมื่อนอนโรงพยาบาล', card: 'ชดเชยรายวัน (HB)' },
    { key: 'med',   cov: true, title: 'ค่ารักษา\nเหมาจ่าย', w: 60 },
    { key: 'other', cov: true, title: 'อื่น ๆ',         w: 68, optional: true, noTotal: true },
    /* เบี้ยรายเดือน: ทุกฉบับชำระรายปี → "เฉลี่ยต่อเดือน" (เบี้ยต่อปี ÷ 12 เหมือนเดิม) · มีฉบับที่ไม่ได้ชำระรายปี → "รายงวด" แบบตารางของสำนักงาน
       (เบี้ยต่องวดจริง + งวดชำระใต้ตัวเลข · ฉบับที่ชำระรายปีเป็น "-") — แสดงทีละคอลัมน์ ไม่แสดงพร้อมกัน */
    { key: 'premMonth', title: 'เบี้ยฯ\nเฉลี่ย\nต่อเดือน', w: 52, optional: true, hint: 'เบี้ยต่อปี ÷ 12' },
    { key: 'premInst',  title: 'เบี้ยฯ\nรายงวด',        w: 58, optional: true, hint: 'เบี้ยต่องวดของกรมธรรม์ที่ไม่ได้ชำระรายปี (สัญญาหลัก + สัญญาเพิ่มเติม) — งวดชำระอยู่ใต้ตัวเลข', card: 'เบี้ยฯ รายงวด' },
    { key: 'premYear',  title: 'เบี้ยฯ\n(รายปี)',       w: 60, hint: 'เบี้ยสัญญาหลัก + สัญญาเพิ่มเติม ต่อปี' },
  ];
  const SUM_TH_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const SUM_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;
  /* '2018-09-11' → '11/9/61' (วัน/เดือน/ปี พ.ศ. 2 หลัก แบบตารางของสำนักงาน) */
  function sumShortDate(iso) {
    const m = SUM_DATE_RE.exec(iso || '');
    return m ? Number(m[3]) + '/' + Number(m[2]) + '/' + String(Number(m[1]) + 543).slice(-2) : '';
  }
  function sumLongDate(iso) {
    const m = SUM_DATE_RE.exec(iso || '');
    return m ? Number(m[3]) + ' ' + SUM_TH_MONTHS[Number(m[2]) - 1] + ' ' + (Number(m[1]) + 543) : '';
  }
  function sumIso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function sumParse(iso) { const m = SUM_DATE_RE.exec(iso || ''); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; }
  /* บวกเดือนจากวันตั้งต้น — วันที่เกินวันสุดท้ายของเดือนปลายทางปัดลงเป็นวันสุดท้าย (31 ม.ค. + 1 เดือน = 28/29 ก.พ.) */
  function sumAddMonths(iso, n) {
    const m = SUM_DATE_RE.exec(iso || '');
    if (!m) return '';
    const t = Number(m[1]) * 12 + Number(m[2]) - 1 + n;
    const y = Math.floor(t / 12), mo = t - y * 12;
    const last = new Date(y, mo + 1, 0).getDate();
    return y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(Math.min(Number(m[3]), last)).padStart(2, '0');
  }
  function sumFmt(n) { return Number(n).toLocaleString('th-TH', { maximumFractionDigits: 2 }); }

  /* แบบประกันที่ช่อง "เงินเอาประกัน" ลงคอลัมน์ "ทุนประกัน" (ตารางของสำนักงานลงทุนประกันของทุกแบบไว้คอลัมน์นี้ รวมบำนาญ/ส่งมอบ)
     ต่างจากกราฟใยแมงมุมที่นับ "ทุนชีวิต" เฉพาะแบบคุ้มครองชีวิต — ที่นี่เป็นรายการตามกรมธรรม์ ไม่ใช่การวิเคราะห์ความพอเพียง */
  const SUM_LIFE_TYPES = ['', 'ชีวิต', 'ทุนชีวิต', 'ตลอดชีพ', 'สะสมทรัพย์', 'Unit Linked', 'บำนาญ', 'เกษียณ', 'ลดหย่อนภาษี', 'ลงทุน', 'การศึกษา', 'ส่งมอบ'];

  /* ทุนหลักของกรมธรรม์ 1 ฉบับ ตามประเภท: สุขภาพ = วงเงินสุขภาพ · โรคร้ายแรง = ทุนโรคร้ายแรง · อุบัติเหตุ (รุ่นเก่า) = ทุนอุบัติเหตุ · นอกนั้น = เงินเอาประกัน
     ฟอร์มปัจจุบันเก็บทุนหลักของทุกประเภทไว้ที่ lifeCoverage (ช่อง coverage / riderXxxCov เป็นของกรมธรรม์รุ่นเก่า จึงดูก่อนแล้วค่อยถอยมาที่ lifeCoverage)
     ตารางสรุป (summaryCoverage) · ยอด “ความคุ้มครองรวม” ของหน้ารายชื่อลูกค้า ใช้ตัวนี้ (= primaryCovOf ของหน้าสรุปกรมธรรม์) */
  function primaryCoverage(p) {
    p = p || {};
    return Number(p.type === 'สุขภาพ' ? (p.coverage || p.lifeCoverage)
      : p.type === 'โรคร้ายแรง' ? (p.riderCriticalCov || p.lifeCoverage)
      : p.type === 'อุบัติเหตุ' ? (p.riderAccidentCov || p.lifeCoverage)
      : p.lifeCoverage) || 0;
  }

  /* ความคุ้มครองของกรมธรรม์ 1 ฉบับ แยกตามคอลัมน์ → { life:[{amount,unit,note}], tpd:[], … }
     สัญญาหลัก: สุขภาพ → ค่ารักษา · โรคร้ายแรง → CI · PA/อุบัติเหตุ → AI (ทุนหลักตามกติกาเดียวกับ primaryCovOf ของหน้าสรุปกรมธรรม์)
     · แบบประกันชีวิตทุกแบบ → ทุนประกัน · ที่เหลือ (รถยนต์ ฯลฯ) → อื่น ๆ
     สัญญาเพิ่มเติมลงคอลัมน์ตามชนิด · กรมธรรม์รุ่นเก่า (ช่องเดี่ยว) ใช้เมื่อไม่มีสัญญาเพิ่มเติมชนิดนั้น */
  function summaryCoverage(p) {
    p = p || {};
    const cov = { life: [], tpd: [], death: [], term: [], room: [], ai: [], ci: [], hb: [], med: [], other: [] };
    const add = (k, amount, note, unit) => {
      amount = Number(amount) || 0;
      if (amount > 0) cov[k].push({ amount: amount, note: String(note || '').trim(), unit: unit || '' });
    };
    const riders = Array.isArray(p.riders) ? p.riders : [];
    const of = t => riders.filter(r => r.type === t);
    const has = t => riders.some(r => r.type === t);
    const isHealth = p.type === 'สุขภาพ', isCI = p.type === 'โรคร้ายแรง', isAccident = p.type === 'อุบัติเหตุ' || p.type === 'PA';
    const primary = primaryCoverage(p);

    if (isHealth) {
      add('med', primary);
      if (Number(p.coverage) > 0) add('life', p.lifeCoverage, 'ทุนชีวิต');   /* มีทั้งวงเงินสุขภาพและทุนชีวิต → แสดงแยก (ไม่ซ้ำสองคอลัมน์) */
    }
    else if (isCI) add('ci', primary);
    else if (isAccident) add('ai', primary);
    else if (SUM_LIFE_TYPES.indexOf(p.type || '') >= 0) add('life', primary);   /* ช่อง "เงินเอาประกัน" ของแบบประกันชีวิตทุกแบบ */
    else add('other', primary, p.type);                                        /* รถยนต์ · อื่นๆ · ประเภทที่ไม่รู้จัก */
    if (p.type === 'PA' && p.pa) add('other', p.pa.medicalCoverage, 'ค่ารักษาอุบัติเหตุ');

    add('tpd', p.disabilityAmount);
    add('term', p.terminalAmount);   /* เจ็บป่วยระยะสุดท้าย — ช่องของสัญญาหลัก */
    /* ชื่อสัญญาเพิ่มเติมแสดงในคอลัมน์หลักของมัน (ค่ารักษา · CI) — คอลัมน์รอง (ค่าห้อง · มรณ/มะเร็ง) แสดงเฉพาะตัวเลข ไม่ซ้ำชื่อ */
    of('disability').forEach(r => add('tpd', r.disabilityAmt, r.name));
    of('critical').forEach(r => add('death', r.ciDeath));
    of('medical').forEach(r => add('room', r.roomMeal, '', '/วัน'));
    of('income').forEach(r => add('hb', r.dailyComp, r.name, '/วัน'));
    if (p.type !== 'อุบัติเหตุ') of('accident').forEach(r => add('ai', r.deathByAccident, r.name));
    if (!isCI) of('critical').forEach(r =>
      add('ci', r.ciSevere, [r.name, Number(r.ciEarly) > 0 ? 'ระยะต้น ' + sumFmt(r.ciEarly) : ''].filter(Boolean).join(' · ')));
    if (!isHealth) of('medical').forEach(r => {
      const lump = r.treatmentType === 'เหมาจ่าย' && Number(r.perYear) > 0;
      add('med', lump ? r.perYear : r.perVisit, r.name, lump ? '/ปี' : '/ครั้ง');
    });
    /* กรมธรรม์รุ่นเก่า (ช่องเดี่ยว) */
    if (!has('medical') && !isHealth) add('med', p.riderHealthCov, p.riderHealthName, '/ครั้ง');
    if (!has('critical') && !isCI) add('ci', p.riderCriticalCov, p.riderCriticalName);
    if (!has('accident') && p.type !== 'อุบัติเหตุ') add('ai', p.riderAccidentCov, p.riderAccidentName);
    if (!has('income')) add('hb', p.riderIncomeDaily, p.riderIncomeName, '/วัน');
    if (!has('disability')) add('tpd', p.riderDisabilityMonthly, p.riderDisabilityName, '/เดือน');
    return cov;
  }

  /* ทางกลับของ summaryCoverage: หมวด (คอลัมน์) ของตารางสำนักงาน + จำนวนเงิน → ช่องของสัญญาเพิ่มเติมที่คอลัมน์นั้นอ่าน
     ใช้ชุดเดียวกันทั้ง "เพิ่มจากรูป" (policy-scan.js) และ "นำเข้าจากแอปสรุปกรมธรรม์" (office-import.js)
     · เหมาจ่ายต่อปี: วงเงินต่อครั้ง = วงเงินต่อปี (ไม่มีวงเงินย่อยต่อครั้ง) · หมวดที่ไม่ใช่สัญญาเพิ่มเติม (ทุนประกัน ฯลฯ) หรือจำนวนเงินไม่ใช่ตัวเลข → null */
  const SUM_RIDER_MAP = {
    'ค่ารักษาเหมาจ่าย': a => ({ type: 'medical', treatmentType: 'เหมาจ่าย', perYear: a, perVisit: a }),
    'ค่าห้อง': a => ({ type: 'medical', treatmentType: 'ตามตาราง', roomMeal: a }),
    'HB': a => ({ type: 'income', dailyComp: a }),
    'CI/ECIR': a => ({ type: 'critical', ciSevere: a }),
    'มรณ/มะเร็ง': a => ({ type: 'critical', ciDeath: a }),
    'AI': a => ({ type: 'accident', deathByAccident: a }),
    'ทุพพลภาพ': a => ({ type: 'disability', disabilityAmt: a }),
  };
  function riderFromCategory(category, amount) {
    const make = SUM_RIDER_MAP[category], a = Number(amount);
    return make && a > 0 ? make(a) : null;
  }
  /* เดาประเภทกรมธรรม์จากชื่อแบบประกัน ('' = เดาไม่ได้ — ผู้เรียกตั้งค่าเริ่มต้นเองและบอกผู้ใช้ให้ตรวจ) */
  const POLICY_TYPE_RULES = [
    [/บำนาญ|annuity/i, 'บำนาญ'],
    [/ยูนิต\s*ลิงค์|ยูนิต\s*ลิงก์|unit\s*link|อิสระ|issara|อินฟินิท|infinite|เวลท์|เวลธ์|wealth/i, 'Unit Linked'],
    [/สะสมทรัพย์|ออมทรัพย์|เอ็นดาวเม้นท์|endowment|เซฟวิ่ง|saving/i, 'สะสมทรัพย์'],
    [/ชั่วระยะเวลา|เทอม|\bterm\b/i, 'ทุนชีวิต'],
    [/อุบัติเหตุ|\bPA\b/, 'PA'],
    [/โรคร้ายแรง|มะเร็ง|แคนเซอร์|\bCI\b/, 'โรคร้ายแรง'],
    [/สุขภาพ|health/i, 'สุขภาพ'],
    [/ตลอดชีพ|เพย์\s*ไลฟ์|pay\s*life|whole\s*life/i, 'ตลอดชีพ'],
  ];
  function guessPolicyType(planName) {
    const rule = POLICY_TYPE_RULES.find(x => x[0].test(planName || ''));
    return rule ? rule[1] : '';
  }

  /* งวดชำระเบี้ยถัดไปของกรมธรรม์ → { date: 'YYYY-MM-DD' (ว่าง = ไม่มีงวดที่ต้องชำระ), text: ข้อความในช่อง "ครบกำหนดชำระเบี้ยฯ" }
     กติกาเดียวกับแอปสรุปกรมธรรม์ของสำนักงาน (dueText_ / nextDue_):
     · นับจากวันเริ่มกรมธรรม์ทีละงวดตามงวดชำระ (รายปี 12 เดือน · ราย 6 เดือน · ราย 3 เดือน · รายเดือน) เอางวดแรกที่ยังไม่ผ่านวันนี้
     · หยุดเมื่อครบระยะเวลาชำระเบี้ยของสัญญาหลัก → "ชำระครบแล้ว" · ไม่ได้กรอกระยะชำระ ใช้วันครบสัญญาแทน → "-"
     · ชำระครั้งเดียว → "ชำระครบแล้ว" (ยังไม่ถึงวันเริ่มกรมธรรม์ = วันเริ่ม) · หยุดพักชำระเบี้ย / ไม่มีผลบังคับ → ชื่อสถานะ
     หน้าแดชบอร์ดใช้ date ชุดเดียวกันนี้เตือนครบกำหนดชำระ */
  function policyDue(p, todayIso) {
    todayIso = todayIso || sumIso(new Date());
    if (!p) return { date: '', text: '-' };
    if (p.status === POLICY_HOLIDAY || !policyActive(p)) return { date: '', text: String(p.status) };
    const mode = payMode(p);
    if (!mode.months) return (p.start && p.start > todayIso) ? { date: p.start, text: sumShortDate(p.start) } : { date: '', text: 'ชำระครบแล้ว' };
    const n = nextInstallment(p, todayIso);   /* หมวด 4a — ตัวเดียวกับที่ตัดสินว่าเบี้ยยังนับในยอดรวมหรือไม่ */
    return n.date ? { date: n.date, text: sumShortDate(n.date) } : { date: '', text: n.paidUp ? 'ชำระครบแล้ว' : '-' };
  }
  function summaryDue(p, todayIso) { return policyDue(p, todayIso).text; }

  /* ข้อมูลของตารางสรุป (ไม่แตะหน้าจอ) — opts.today = 'YYYY-MM-DD' (ไม่ส่ง = วันนี้) · opts.families = รายการครอบครัวของตัวแทน (หาชื่อแถบครอบครัว)
     · opts.show = { company, agent, term, other, premMonth, premInst } กำหนดทับว่าคอลัมน์ที่แสดงเมื่อมีข้อมูลคอลัมน์ไหนแสดง (ไม่ส่ง = ตามข้อมูลของลูกค้ารายนี้)
     คืน { cols, rows, show (คอลัมน์ที่แสดงจริง), ownShow (ตามข้อมูลของลูกค้ารายนี้), familyName, personName, singleCompany, today, activeCount, inactiveCount, paidUpCount,
           total{cov,premYear,premMonth,premInst[{mode,amount}]}, statsLine }
     แต่ละแถว: เบี้ยต่อปี = สัญญาหลัก + สัญญาเพิ่มเติม (premiumBreakdown สูตรเดียวกับหน้าภาษี) · premInst = เบี้ยต่องวดเมื่อไม่ได้ชำระรายปี
     (premMode = ชื่องวดชำระ) · inactive = ไม่มีผลบังคับ → แถวยังแสดงตัวเลขของมัน แต่ไม่นับในแถวรวม (แบบตารางของสำนักงาน)
     · paidUp = มีผลบังคับแต่สัญญาหลักชำระเบี้ยครบแล้ว → ทุนยังนับ · เบี้ยสัญญาหลัก (และสัญญาเพิ่มเติมที่เลยอายุชำระเบี้ย) ไม่นับในแถวรวม
       เบี้ยสัญญาเพิ่มเติมที่ยังชำระอยู่ยังนับ (กติกาหมวด 4a · premiumBreakdownAt — ใช้วันเกิดของ client)
     · premCount = เบี้ยต่อปีของแถวที่นับในแถวรวม (แถวปกติ = premYear · ชำระครบแล้ว = เฉพาะสัญญาเพิ่มเติมที่ยังนับ · ไม่มีผลบังคับ/ชำระครั้งเดียว = 0)
       premCountInst = ส่วนที่นับต่องวด (ชำระรายปี = 0 เหมือน premInst) · premOff = เบี้ยของแถวชำระครบแล้วที่ไม่นับ (แสดงสีจาง)
     · counted = แถวนี้ยังมีเบี้ยที่นับในยอดรวมต่อปี */
  function policySummary(policies, client, opts) {
    opts = opts || {};
    const todayIso = opts.today || sumIso(new Date());
    const today = sumParse(todayIso);
    const soon = new Date(today); soon.setDate(soon.getDate() + 90);
    const soonIso = sumIso(soon);
    const rows = (policies || []).map((p, i) => {
      p = p || {};
      const sched = premiumBreakdown(p).total;      /* ค่าที่เก็บ: ต่อปี (ชำระครั้งเดียว = ยอดครั้งนั้น) */
      const mode = payMode(p);
      const active = policyActive(p);
      const paidUp = active && mode.perYear > 0 && premiumPaidUp(p, todayIso);
      const total = mode.perYear ? sched : 0;
      const main = mode.perYear ? (Number(p.premium) || 0) : 0;
      const cnt = premiumBreakdownAt(p, todayIso, client).total;   /* ส่วนที่นับในแถวรวม */
      const expired = !!p.end && p.end < todayIso;
      const expiring = active && !!p.end && !expired && p.end <= soonIso;
      return {
        i: i, no: i + 1, company: String(p.company || ''), number: String(p.number || ''), name: String(p.name || ''), type: String(p.type || ''),
        agent: String(p.agent || '').trim(),
        status: active && p.status !== POLICY_HOLIDAY ? '' : String(p.status), inactive: !active, holiday: p.status === POLICY_HOLIDAY,
        start: sumShortDate(p.start), end: sumShortDate(p.end), expired: expired, expiring: expiring,
        daysLeft: expiring ? Math.round((sumParse(p.end) - today) / 86400000) : null,
        due: !active ? String(p.status) : expired ? 'ครบสัญญาแล้ว' : summaryDue(p, todayIso),
        cov: summaryCoverage(p),
        premYear: total, premMain: main, premRiders: Math.max(total - main, 0), premMonth: total / 12,
        premMode: mode.key, premInst: mode.months === 12 ? 0 : sched / (mode.perYear || 1),
        premCount: cnt, premCountInst: mode.months === 12 ? 0 : cnt / (mode.perYear || 1), premOff: paidUp ? Math.max(total - cnt, 0) : 0,
        paidUp: paidUp, counted: cnt > 0 || (active && mode.perYear > 0 && !paidUp),
      };
    });
    const live = rows.filter(r => !r.inactive);
    const hasInst = rows.some(r => r.premInst > 0);
    /* คอลัมน์ "บริษัท" แสดงเมื่อกรมธรรม์มาจากมากกว่า 1 บริษัท (หรือบางฉบับไม่ได้กรอก) — บริษัทเดียวกันทั้งหมดบอกไว้ที่บรรทัดสรุปแทน แบบตารางของสำนักงาน */
    const coKeys = rows.map(r => r.company.trim().toLowerCase());
    const showCompany = new Set(coKeys).size > 1;
    const singleCompany = !showCompany && coKeys[0] ? rows[0].company.trim() : '';
    /* own = คอลัมน์ที่แสดงเมื่อมีข้อมูล ตามกรมธรรม์ของลูกค้ารายนี้ · opts.show ใช้กำหนดทับ (สรุปทั้งครอบครัวให้สมาชิกทุกคนใช้คอลัมน์ชุดเดียวกัน) */
    const own = {
      company: showCompany,
      agent: rows.some(r => r.agent),
      term: rows.some(r => r.cov.term.length),
      other: rows.some(r => r.cov.other.length),
      premMonth: !hasInst,
      premInst: hasInst,
    };
    const show = Object.assign({}, own, opts.show || {});
    const cols = SUM_COLS.filter(c => !c.optional || show[c.key]);
    const totalCov = {};
    cols.filter(c => c.cov && !c.noTotal).forEach(c => {
      totalCov[c.key] = live.reduce((s, r) => s + r.cov[c.key].reduce((a, e) => a + e.amount, 0), 0);
    });
    const premYear = rows.reduce((s, r) => s + r.premCount, 0);
    /* ยอดรวม "รายงวด" แยกตามงวดชำระ (รายเดือนรวมกับรายเดือน) — ไม่บวกข้ามงวด และไม่รวมชำระครั้งเดียว */
    const premInst = PAY_MODES.filter(m => m.months && m.months !== 12)
      .map(m => ({ mode: m.key, amount: rows.reduce((s, r) => s + (r.premMode === m.key ? r.premCountInst : 0), 0) }))
      .filter(g => g.amount > 0)
      .sort((a, b) => payMode(a.mode).months - payMode(b.mode).months);
    let familyName = '';
    if (client && client.familyId) {
      const fam = (opts.families || []).find(f => f && f.id === client.familyId);
      if (fam && fam.name) familyName = /^ครอบครัว/.test(fam.name) ? fam.name : 'ครอบครัว' + fam.name;
    }
    const full = client ? [client.firstName, client.lastName].filter(Boolean).join(' ') : '';
    const personName = !full ? 'ลูกค้า'
      : /^(คุณ|นาย|นางสาว|นาง|น\.ส\.|ด\.ช\.|ด\.ญ\.|เด็กชาย|เด็กหญิง|ดร\.|mr\.?|mrs\.?|ms\.?|miss)\s*/i.test(full) ? full : 'คุณ' + full;
    const inactiveCount = rows.length - live.length;
    return {
      cols: cols, rows: rows, show: show, ownShow: own, familyName: familyName, personName: personName, singleCompany: singleCompany, today: todayIso,
      activeCount: live.length, inactiveCount: inactiveCount,
      paidUpCount: rows.filter(r => r.premOff > 0).length,   /* ฉบับที่ชำระครบแล้วและมีเบี้ยที่ถูกตัดออกจากยอดรวม (หมายเหตุใต้ตาราง) */
      total: { cov: totalCov, premYear: premYear, premMonth: premYear / 12, premInst: premInst },
      /* กรมธรรม์ที่ไม่มีผลบังคับ และค่าเฉลี่ยต่อเดือน (เมื่อคอลัมน์ "เฉลี่ยต่อเดือน" ถูกแทนด้วย "รายงวด") บอกไว้ที่บรรทัดนี้ */
      statsLine: 'กรมธรรม์ ' + rows.length + ' ฉบับ' + (inactiveCount ? ' (มีผลบังคับ ' + live.length + ' ฉบับ)' : '') +
        (singleCompany ? ' · บริษัท ' + singleCompany : '') +
        ' · เบี้ยรวมประมาณ ' + sumFmt(Math.round(premYear)) + ' บาท/ปี' +
        (hasInst && premYear > 0 ? ' (เฉลี่ยเดือนละ ' + sumFmt(Math.round(premYear / 12)) + ' บาท)' : '') +
        ' · ข้อมูล ณ วันที่ ' + sumLongDate(todayIso),
    };
  }

  /* ═══════════════════════════════════════════════
     7. สรุปทั้งครอบครัว  (หน้าต่าง "สรุปทั้งครอบครัว" และ PDF ครอบครัว — family-summary.js)
     โครงเดียวกับเอกสารครอบครัวของแอปสรุปกรมธรรม์ของสำนักงาน (Summary.gs buildFamilyModel_):
       แถบครอบครัว → ตารางของสมาชิกทีละคน (ลูกค้า › หัวคอลัมน์ › กรมธรรม์ › รวม) → "สรุปเบี้ยประกันภัยทั้งครอบครัว" (สมาชิกละ 1 แถว + รวม)
     · ตารางของสมาชิกแต่ละคน = policySummary ของคนนั้น — กติกานับ/ไม่นับชุดเดียวกับหน้าสรุปกรมธรรม์ทุกข้อ (สถานะ · ชำระครั้งเดียว · ชำระครบแล้ว)
       ตัวเลขของแต่ละคนจึงเท่ากับที่เห็นในหน้าสรุปกรมธรรม์ของคนนั้นเสมอ
     · ทั้งครอบครัวใช้คอลัมน์ชุดเดียวกัน: คอลัมน์ที่แสดงเมื่อมีข้อมูล ถ้าสมาชิกคนใดคนหนึ่งมี ก็แสดงในตารางของทุกคน (คอลัมน์ของทุกตารางตรงกัน)
       "บริษัท" แสดงเมื่อกรมธรรม์ของทั้งครอบครัวมาจากมากกว่า 1 บริษัท · "เบี้ยฯ รายงวด" แทน "เฉลี่ยต่อเดือน" เมื่อมีฉบับที่ไม่ได้ชำระรายปี
     · รวมข้ามคนเฉพาะ "เบี้ย" และ "จำนวนกรมธรรม์" — ความคุ้มครองไม่รวมข้ามคน (ทุนของพ่อกับวงเงินค่ารักษาของลูกเป็นของคนละคน)
     members = ลูกค้าในครอบครัว เรียงตามลำดับที่จะแสดง · opts.today = 'YYYY-MM-DD' (ไม่ส่ง = วันนี้) · opts.familyName = ชื่อครอบครัว
     คืน { familyName, today, cols, show, singleCompany, sections[], overview[], memberCount, activeCount, totalCount, inactiveCount, paidUpCount,
           hasRows, total{premYear, premMonth, premInst[{mode,amount}]}, statsLine }
       sections[i] = { id, client, m (policySummary ของสมาชิก), personName, name, nickname, age, axes (coverageAxes — ชุดเดียวกับกราฟใยแมงมุมของคนนั้น),
                       hasChart (มีกรมธรรม์ → แสดงกราฟ แบบเดียวกับหน้าสรุปกรมธรรม์ที่ซ่อนกราฟเมื่อยังไม่มีกรมธรรม์) }
       overview[i] = { id, personName, name, nickname, age, activeCount, totalCount, premYear, premInst[] }
  ═══════════════════════════════════════════════ */
  function familySummary(members, opts) {
    opts = opts || {};
    const todayIso = opts.today || sumIso(new Date());
    const list = (members || []).filter(Boolean);
    const polOf = c => (Array.isArray(c.policies) ? c.policies : []);
    /* รอบแรก: ดูว่าสมาชิกแต่ละคนมีคอลัมน์ไหนบ้าง → รวมเป็นชุดเดียวของทั้งครอบครัว */
    const first = list.map(c => policySummary(polOf(c), c, { today: todayIso }));
    const any = k => first.some(m => m.ownShow[k]);
    const coNames = [];
    first.forEach(m => m.rows.forEach(r => coNames.push(r.company.trim())));
    const showCompany = new Set(coNames.map(s => s.toLowerCase())).size > 1;
    const singleCompany = !showCompany && coNames[0] ? coNames[0] : '';
    const hasInst = any('premInst');
    const show = { company: showCompany, agent: any('agent'), term: any('term'), other: any('other'), premMonth: !hasInst, premInst: hasInst };

    const sections = list.map(c => {
      const m = policySummary(polOf(c), c, { today: todayIso, show: show });
      const name = [c.firstName, c.lastName].filter(Boolean).join(' ');
      return {
        id: c.id, client: c, m: m, personName: m.personName, name: name, nickname: String(c.nickname || '').trim(),
        age: ageInt(c.dob || c.birthdate),
        axes: coverageAxes(polOf(c), c), hasChart: polOf(c).length > 0,
      };
    });
    const cols = SUM_COLS.filter(c => !c.optional || show[c.key]);
    const sumOf = f => sections.reduce((s, x) => s + f(x.m), 0);
    const premYear = sumOf(m => m.total.premYear);
    /* ยอด "รายงวด" ของทั้งครอบครัว แยกตามงวดชำระ (รายเดือนรวมกับรายเดือน) — ไม่บวกข้ามงวด แบบเดียวกับแถวรวมของตารางรายคน */
    const premInst = PAY_MODES.filter(md => md.months && md.months !== 12)
      .map(md => ({ mode: md.key, amount: sumOf(m => (m.total.premInst.find(g => g.mode === md.key) || { amount: 0 }).amount) }))
      .filter(g => g.amount > 0)
      .sort((a, b) => payMode(a.mode).months - payMode(b.mode).months);
    const activeCount = sumOf(m => m.activeCount), totalCount = sumOf(m => m.rows.length);
    const rawName = String(opts.familyName || '').trim();
    const familyName = !rawName ? 'ครอบครัว' : /^ครอบครัว/.test(rawName) ? rawName : 'ครอบครัว' + rawName;
    return {
      familyName: familyName, today: todayIso, cols: cols, show: show, singleCompany: singleCompany,
      sections: sections,
      overview: sections.map(x => ({
        id: x.id, personName: x.personName, name: x.name, nickname: x.nickname, age: x.age,
        activeCount: x.m.activeCount, totalCount: x.m.rows.length, premYear: x.m.total.premYear, premInst: x.m.total.premInst,
      })),
      memberCount: sections.length, activeCount: activeCount, totalCount: totalCount, inactiveCount: totalCount - activeCount,
      paidUpCount: sumOf(m => m.paidUpCount), hasRows: totalCount > 0,
      total: { premYear: premYear, premMonth: premYear / 12, premInst: premInst },
      statsLine: 'สมาชิก ' + sections.length + ' คน · กรมธรรม์ที่มีผลบังคับ ' + activeCount + ' ฉบับ' +
        (totalCount !== activeCount ? ' (จากทั้งหมด ' + totalCount + ' ฉบับ)' : '') +
        (singleCompany ? ' · บริษัท ' + singleCompany : '') +
        ' · เบี้ยรวมประมาณ ' + sumFmt(Math.round(premYear)) + ' บาท/ปี' +
        ' · ข้อมูล ณ วันที่ ' + sumLongDate(todayIso),
    };
  }

  /* ═══════════════════════════════════════════════
     8) รายการแจ้งเตือนล่วงหน้า (ปฏิทิน Google — calendar-sync.js)
     รายการที่ตัวแทนควรรู้ล่วงหน้าในอีก N วัน (ค่าเริ่มต้น 60) จากข้อมูลลูกค้าทั้งหมด — ฟังก์ชันล้วน ไม่แตะหน้าจอ ไม่ติดต่อ Google
     เรื่องที่เตือนชุดเดียวกับแอปสรุปกรมธรรม์ของสำนักงาน (Notify.gs remindersFor_) และใช้กติกาเดียวกับหน้าแรกของแอปนี้ (computePolicyEvents):
       · 'premium'  งวดชำระเบี้ยของสัญญาหลักทุกงวดในช่วง (policyDue ทีละงวด — ชำระรายเดือนได้หลายงวด) · last = งวดสุดท้ายของระยะเวลาชำระเบี้ย
                    ยอด = เบี้ยต่อปีที่นับ ณ วันนั้น (สัญญาหลัก + สัญญาเพิ่มเติม — premiumBreakdownAt) ÷ จำนวนงวดต่อปี · ชำระครั้งเดียว = ยอดเต็ม
                    กรมธรรม์ที่ไม่มีผลบังคับ · หยุดพักชำระเบี้ย · ชำระครบแล้ว ไม่มีงวด (เหมือนช่อง "ครบกำหนดชำระเบี้ยฯ" ของตารางสรุป)
       · 'end'      วันครบสัญญาของกรมธรรม์ที่มีผลบังคับ (ช่อง end · กรมธรรม์รุ่นเก่า: endDate / start + duration / renewalDate แบบเดียวกับหน้าแรก)
       · 'birthday' วันเกิดลูกค้าครั้งถัดไป (เกิด 29 ก.พ. ในปีที่ไม่มีวันนั้น → 1 มี.ค. แบบเดียวกับหน้าแรก)
     opts: today 'YYYY-MM-DD' (ไม่ส่ง = วันนี้) · days (60) · kinds { premium, end, birthday } (false = ไม่เอาเรื่องนั้น)
     คืนรายการเรียงตามวันที่ [{ kind, last, date, clientId, client, nickname, policy, detail, amount, tag, title, key }]
       key = ตัวบ่งชี้ของรายการ (เรื่อง · ลูกค้า · กรมธรรม์ · วันที่) — ตัวซิงก์ใช้จับคู่กับกิจกรรมในปฏิทิน ข้อมูลเดิมได้ key เดิมทุกครั้ง
  ═══════════════════════════════════════════════ */
  const REMIND_DAYS = 60;
  const REMIND_KINDS = [
    { key: 'premium',  label: 'ครบกำหนดชำระเบี้ย' },
    { key: 'end',      label: 'ครบสัญญา / ต่ออายุ' },
    { key: 'birthday', label: 'วันเกิดลูกค้า' },
  ];
  const REMIND_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const REMIND_WEEKDAYS = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
  const REMIND_DIGEST_MAX = 40;      /* จำนวนบรรทัดสูงสุดต่อสัปดาห์ในสรุปรายสัปดาห์ */
  function sumAddDays(iso, n) { const d = sumParse(iso); if (!d) return ''; d.setDate(d.getDate() + n); return sumIso(d); }
  function remindHash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h * 33) ^ str.charCodeAt(i)) >>> 0; return h.toString(36); }
  function remindIso(v) { const m = SUM_DATE_RE.exec(String(v || '')); return m ? m[0] : ''; }
  /* วันครบสัญญา — ลำดับการอ่านช่องเดียวกับหน้าแรก (computePolicyEvents) */
  function remindEndIso(p) {
    let end = remindIso(p.end || p.endDate);
    const start = remindIso(p.start || p.startDate);
    if (!end && start && Number(p.duration) > 0) end = sumAddMonths(start, Math.round(Number(p.duration) * 12));
    return end || remindIso(p.renewalDate);
  }
  /* งวดชำระของสัญญาหลักทุกงวดตั้งแต่ fromIso ถึง untilIso (รวมวันปลายทั้งสองข้าง) — ถาม policyDue ทีละงวด จึงตรงกับช่อง "ครบกำหนดชำระเบี้ยฯ" เสมอ
     คืน [{ date, last }] · last = กรอกระยะเวลาชำระเบี้ยไว้ และงวดถัดจากนี้เลยระยะชำระแล้ว (งวดสุดท้าย) · ชำระครั้งเดียว = วันเริ่มกรมธรรม์ที่ยังมาไม่ถึง */
  function policyInstallments(p, fromIso, untilIso) {
    const out = [];
    if (!p || !SUM_DATE_RE.test(fromIso || '') || !SUM_DATE_RE.test(untilIso || '')) return out;
    const single = !payMode(p).months;
    let cursor = fromIso;
    for (let i = 0; i < 100; i++) {
      const d = policyDue(p, cursor).date;
      if (!d || d > untilIso) break;
      out.push({ date: d, last: !single && !!nextInstallment(p, sumAddDays(d, 1)).paidUp });
      if (single) break;
      cursor = sumAddDays(d, 1);
    }
    return out;
  }
  function reminderItems(clients, opts) {
    opts = opts || {};
    const today = SUM_DATE_RE.test(opts.today || '') ? opts.today : sumIso(new Date());
    const days = Number(opts.days) > 0 ? Math.floor(Number(opts.days)) : REMIND_DAYS;
    const until = sumAddDays(today, days);
    const want = Object.assign({ premium: true, end: true, birthday: true }, opts.kinds || {});
    const text = s => String(s == null ? '' : s).trim();
    const items = [];
    const add = (c, o) => {
      const name = [c.firstName, c.lastName].map(text).filter(Boolean).join(' ') || 'ลูกค้า';
      const nick = text(c.nickname);
      const tag = o.kind === 'premium' ? (o.last ? 'งวดสุดท้าย' : 'ชำระเบี้ย') : o.kind === 'end' ? 'ครบสัญญา' : 'วันเกิด';
      items.push(Object.assign({
        last: false, clientId: String(c.id || ''), client: name, nickname: nick, policy: '', amount: 0, tag: tag,
        title: '[' + tag + '] ' + name + (nick ? ' (' + nick + ')' : '') + ' · ' + o.detail,
      }, o));
    };
    (clients || []).forEach(c => {
      if (!c) return;
      const used = {};
      (Array.isArray(c.policies) ? c.policies : []).forEach((p0, i) => {
        if (!p0 || !policyActive(p0)) return;
        const p = p0.start ? p0 : Object.assign({}, p0, { start: p0.startDate || '' });
        /* ตัวบ่งชี้กรมธรรม์: id (ฉบับที่นำเข้า) หรือ เลขที่ · ชื่อแบบ · บริษัท · วันเริ่ม · เวลาที่เพิ่ม — ซ้ำกันในลูกค้าคนเดียวให้ต่อท้ายลำดับ */
        let pk = remindHash(String(p.id || [p.number || '', p.name || '', p.company || '', p.start || '', p.addedAt || ''].join('|')));
        if (used[pk]) pk += '-' + i;
        used[pk] = 1;
        const label = [p.company, p.name || p.type].map(text).filter(Boolean).join(' ') + (text(p.number) ? ' (' + text(p.number) + ')' : '');
        if (want.end) {
          const end = remindEndIso(p);
          if (end && end >= today && end <= until) add(c, { kind: 'end', date: end, policy: label, detail: 'ครบสัญญา / ต่ออายุ', key: 'end:' + c.id + ':' + pk + ':' + end });
        }
        if (want.premium) {
          const mode = payMode(p);
          policyInstallments(p, today, until).forEach(x => {
            const amount = mode.perYear ? premiumBreakdownAt(p, x.date, c).total / mode.perYear : premiumBreakdown(p).total;
            const money = amount > 0 ? sumFmt(Math.round(amount * 100) / 100) + ' บาท (' + mode.key + ')' : mode.key;
            add(c, { kind: 'premium', last: x.last, date: x.date, policy: label, amount: amount, detail: money, key: 'premium:' + c.id + ':' + pk + ':' + x.date });
          });
        }
      });
      if (want.birthday) {
        const b = SUM_DATE_RE.exec(String(c.dob || c.birthdate || ''));
        const y0 = Number(today.slice(0, 4));
        for (let y = y0; b && y <= y0 + 1; y++) {
          const d = sumIso(new Date(y, Number(b[2]) - 1, Number(b[3])));
          if (d < today || d > until) continue;
          const age = y - Number(b[1]);
          add(c, { kind: 'birthday', date: d, detail: age > 0 ? 'อายุครบ ' + age + ' ปี' : 'วันเกิด', key: 'birthday:' + c.id + ':' + d });
          break;
        }
      }
    });
    const order = { premium: 0, end: 1, birthday: 2 };
    items.sort((a, b) => a.date !== b.date ? (a.date < b.date ? -1 : 1)
      : order[a.kind] !== order[b.kind] ? order[a.kind] - order[b.kind]
      : a.client !== b.client ? (a.client < b.client ? -1 : 1) : (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    return items;
  }
  /* 'จ. 21 ธ.ค.' · ช่วงวันที่ '21–27 ธ.ค. 2569' / '28 ธ.ค. 2569 – 3 ม.ค. 2570' */
  function remindDayLabel(iso) { const d = sumParse(iso); return d ? REMIND_WEEKDAYS[d.getDay()] + ' ' + d.getDate() + ' ' + REMIND_MONTHS[d.getMonth()] : ''; }
  function remindRange(a, b) {
    const x = sumParse(a), y = sumParse(b);
    if (!x || !y) return '';
    const end = y.getDate() + ' ' + REMIND_MONTHS[y.getMonth()] + ' ' + (y.getFullYear() + 543);
    if (x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth()) return x.getDate() + '–' + end;
    return x.getDate() + ' ' + REMIND_MONTHS[x.getMonth()] + (x.getFullYear() !== y.getFullYear() ? ' ' + (x.getFullYear() + 543) : '') + ' – ' + end;
  }
  /* สรุปรายสัปดาห์ — 1 รายการต่อวันจันทร์ในช่วง (ตัวซิงก์ลงเป็นกิจกรรมเช้าวันจันทร์ แล้ว Google ส่งอีเมลเตือนของกิจกรรมนั้นเอง)
     เนื้อหา = รายการของสัปดาห์นั้น (จันทร์–อาทิตย์) + สัปดาห์ถัดไป ตามข้อมูล ณ วันที่ซิงก์ · สองสัปดาห์นั้นไม่มีรายการเลย = ไม่มีสรุปของวันจันทร์นั้น
     opts เหมือน reminderItems · คืน [{ date (วันจันทร์), title, lines[], count, next, key }] */
  function reminderDigests(clients, opts) {
    opts = opts || {};
    const today = SUM_DATE_RE.test(opts.today || '') ? opts.today : sumIso(new Date());
    const days = Number(opts.days) > 0 ? Math.floor(Number(opts.days)) : REMIND_DAYS;
    const until = sumAddDays(today, days);
    const items = reminderItems(clients, { today: today, days: days + 14, kinds: opts.kinds });
    const line = it => '• ' + remindDayLabel(it.date) + ' — [' + it.tag + '] ' + it.client + (it.nickname ? ' (' + it.nickname + ')' : '') + ' · ' + it.detail + (it.policy ? ' · ' + it.policy : '');
    const out = [];
    for (let m = sumAddDays(today, (8 - sumParse(today).getDay()) % 7); m <= until; m = sumAddDays(m, 7)) {
      const w1 = items.filter(it => it.date >= m && it.date <= sumAddDays(m, 6));
      const w2 = items.filter(it => it.date >= sumAddDays(m, 7) && it.date <= sumAddDays(m, 13));
      if (!w1.length && !w2.length) continue;
      const n = kind => w1.filter(it => it.kind === kind).length;
      const parts = [n('premium') ? 'ชำระเบี้ย ' + n('premium') : '', n('end') ? 'ครบสัญญา ' + n('end') : '', n('birthday') ? 'วันเกิด ' + n('birthday') : ''].filter(Boolean);
      const lines = [];
      const block = (head, list) => {
        lines.push(head);
        if (!list.length) lines.push('ไม่มีรายการ');
        list.slice(0, REMIND_DIGEST_MAX).forEach(it => lines.push(line(it)));
        if (list.length > REMIND_DIGEST_MAX) lines.push('… และอีก ' + (list.length - REMIND_DIGEST_MAX) + ' รายการ (เปิดแอปเพื่อดูทั้งหมด)');
      };
      block('สัปดาห์นี้ (' + remindRange(m, sumAddDays(m, 6)) + ')', w1);
      lines.push('');
      block('สัปดาห์หน้า (' + remindRange(sumAddDays(m, 7), sumAddDays(m, 13)) + ')', w2);
      out.push({
        date: m, count: w1.length, next: w2.length, lines: lines, key: 'digest:' + m,
        title: 'สรุปสัปดาห์นี้ · ' + (parts.length ? parts.join(' · ') : 'ไม่มีรายการ') + (w2.length ? ' · สัปดาห์หน้า ' + w2.length + ' รายการ' : ''),
      });
    }
    return out;
  }

  window.CALC = {
    VERSION: '1',
    num, ageYears, ageInt, incomeAnnual, annualContrib, fv, assetFV,
    RET_DEFAULT, RET_TYPES, isIncomeAsset, retirementPlan, retirementAssets, retirementDerived, retirementIncomeAfter, retirement,
    EDU_STAGES, EDU_LEVELS, LEVEL_INDEX, EDU_LEVEL_NAME_TH, EDU_DEFAULT_INFLATION, EDU_SAVINGS_RETURN, REARING_END_AGE,
    EDU_COST_KEYS, EDU_DEFAULT_COST_TABLE, EDU_HIGHER_FALLBACK, levelIdx,
    eduCostTable, eduStageCost, eduUniLevel, eduAssetPerChild, simulateEduSavings, childEducation, sumYearlyCostByCategory, childRearing, childTotalCost,
    TAX_BRACKETS, TAX_CAPS, TAX_DEFAULTS, TAX_RET_GROUP, TAX_INCOME_KEYS, taxIncome, taxWages, taxYearNow, taxYearOf, ssoCap, taxCapCtx,
    taxExpenseDetail, taxExpense, taxBracket, taxValue, taxScope,
    POLICY_ACTIVE, POLICY_HOLIDAY, POLICY_STATUSES, PAY_MODES, payMode, payFactor, policyActive, activePolicies,
    nextInstallment, premiumPaidUp, premiumCounts, premiumYear, riderPayStop, riderPaying, ridersCounted,
    TAX_HEALTH_TYPES, TAX_EXCLUDED_TYPES, RIDER_TAX_CLASS, RIDER_TAX_LABEL, policyTermYears, premiumBreakdown, premiumBreakdownAt, policyPremiums,
    HEALTH_ROWS, HEALTH_TIER, hospitalTier, healthRecommend, healthFromPolicies, healthCalc,
    COVER_TARGETS, coverTarget, setCoverTarget, recommendCoverage, LIFE_TYPES, legacyCover,
    COVER_TYPE_COL, COVER_AXES, riderCoverage, coverageHave, coverageAxes,
    SUM_COLS, SUM_LIFE_TYPES, sumShortDate, sumLongDate, sumFmt, summaryCoverage, policyDue, summaryDue, policySummary,
    riderFromCategory, guessPolicyType, primaryCoverage,
    familySummary,
    REMIND_DAYS, REMIND_KINDS, sumAddDays, policyInstallments, reminderItems, reminderDigests,
  };
})();
