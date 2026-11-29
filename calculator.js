'use strict';

const Retirement = (() => {
  const DAY = 86400000;
  const pensionStart = Date.UTC(2009, 0, 1);
  const newSystemStart = Date.UTC(2005, 6, 1);
  // 勞保局月提繳分級表，自 2027/01/01 生效。
  const contributionGrades = [
    1500, 3000, 4500, 6000, 7500, 8700, 9900, 11100, 12540, 13500,
    15840, 16500, 17280, 17880, 19047, 20008, 21009, 22000, 23100, 24000,
    25250, 26400, 27600, 28590, 29500, 30900, 31800, 33300, 34800, 36300,
    38200, 40100, 42000, 43900, 45800, 48200, 50600, 53000, 55400, 57800,
    60800, 63800, 66800, 69800, 72800, 76500, 80200, 83900, 87600, 92100,
    96600, 101100, 105600, 110100, 115500, 120900, 126300, 131700, 137100, 142500,
    147900, 150000
  ];
  const lifeTable = [23, 23, 22, 21, 20, 19, 19, 18, 17, 16, 16, 15, 14, 13, 13, 12, 11, 11, 10, 9, 9, 8, 8, 7, 6, 6];
  const year = date => new Date(date).getUTCFullYear();
  const day = date => new Date(date).getUTCDate();
  const monthIndex = date => year(date) * 12 + new Date(date).getUTCMonth();
  const monthDate = index => Date.UTC(Math.floor(index / 12), index % 12, 1);
  const addMonths = (date, count) => {
    const index = monthIndex(date) + count;
    return monthDate(index) + (Math.min(day(date), (monthDate(index + 1) - monthDate(index)) / DAY) - 1) * DAY;
  };
  const fullMonths = (start, end) => {
    const months = monthIndex(end) - monthIndex(start);
    return months - Number(addMonths(start, months) > end);
  };
  const age = (birth, date) => Math.floor(fullMonths(birth, date) / 12);
  const round2 = value => Math.round((value + Number.EPSILON) * 100) / 100;
  const iso = date => new Date(date).toISOString().slice(0, 10);

  function parseDate(value) {
    const input = String(value ?? '').trim();
    const separated = input.match(/^(?:民國\s*)?(\d{1,4})[-\/.年](\d{1,2})[-\/.月](\d{1,2})日?$/);
    const compact = input.match(/^(?:民國\s*)?(\d{2,4})(\d{2})(\d{2})$/);
    const parts = separated || compact;
    if (!parts) return NaN;
    const y = Number(parts[1]) + (parts[1].length < 4 ? 1911 : 0);
    const m = Number(parts[2]);
    const d = Number(parts[3]);
    const date = Date.UTC(y, m - 1, d);
    return y >= 1900 && y <= 2200 && year(date) === y &&
      new Date(date).getUTCMonth() === m - 1 && day(date) === d ? date : NaN;
  }

  function gradeForSalary(salary) {
    if (!Number.isFinite(salary) || salary <= 0) return null;
    return contributionGrades.find(grade => salary <= grade) ?? contributionGrades.at(-1);
  }

  const contributionAmount = (grade, rate, share = 1) => Math.round(grade * rate * share);

  function oldBases(start, endExclusive) {
    const months = fullMonths(start, endExclusive);
    const wholeYears = Math.floor(months / 12);
    const partial = endExclusive > addMonths(start, wholeYears * 12);
    const years = wholeYears + (partial ? (months % 12 >= 6 ? 1 : 0.5) : 0);
    return Math.min(45, Math.min(15, years) * 2 + Math.max(0, years - 15));
  }

  function insuranceMonths(start, endExclusive) {
    if (endExclusive <= start) return 0;
    const months = fullMonths(start, endExclusive);
    return months + Math.ceil((endExclusive - addMonths(start, months)) / (30 * DAY));
  }

  function presentValueMonths(rate, years) {
    if (!rate) return 12 * years;
    const monthly = Math.expm1(Math.log1p(rate) / 12);
    return -Math.expm1(-Math.log1p(rate) * years) / monthly * (1 + monthly);
  }

  function calculate(input) {
    const required = (key, label) => {
      const date = parseDate(input[key]);
      if (!Number.isFinite(date)) throw Error(label + '請輸入有效日期。');
      return date;
    };
    const optional = (key, label, fallback) => input[key] ? required(key, label) : fallback;
    const num = (key, label, min, max, fallback) => {
      const value = input[key] === '' || input[key] == null ? fallback : Number(input[key]);
      if (!Number.isFinite(value) || value < min || value > max) throw Error(label + '超出範圍或尚未填寫。');
      return value;
    };
    const birth = required('birth', '出生日期');
    const hire = required('hire', '到職日期');
    const retire = required('retire', '最後工作日');
    const end = retire + DAY;
    const change = optional('change', '新制開始日', end);
    const insured = optional('insured', '勞保加保日', hire);
    if (hire <= birth || retire < hire || change < hire || change > end || insured <= birth || insured > retire) {
      throw Error('請確認出生、到職、新制開始、加保與離職日期的先後順序。');
    }
    if (change < end && change < newSystemStart) throw Error('新制開始日最早為 2005/07/01。');

    const salary = num('salary', '最近月薪', 1, 1e8);
    const priorSalary = num('priorSalary', '先前月薪', 1, 1e8);
    const recent = num('recent', '最近薪資月數', 1, 1200);
    if (!Number.isInteger(recent)) throw Error('最近薪資月數請輸入整數。');
    const firstRecentMonth = monthIndex(retire) - recent + 1;

    // Approximation by salary stage. An entered statutory average takes priority.
    const avg = num('average', '法定月平均工資', 1, 1e8,
      (Math.min(6, recent) * salary + Math.max(0, 6 - recent) * priorSalary) / 6);
    const workMonths = fullMonths(hire, end);
    const retirementAge = age(birth, retire);
    const bases = input.retained ? oldBases(hire, change) : 0;
    const oldEligible = workMonths >= 300 || (workMonths >= 180 && retirementAge >= 55) ||
      (workMonths >= 120 && retirementAge >= 60);
    const oldAmount = oldEligible ? Math.round(avg * bases) : 0;

    const earlierGrade = num('earlierGrade', '先前月提繳工資', 0, 150000, gradeForSalary(priorSalary));
    const recentGrade = num('recentGrade', '最近月提繳工資', 0, 150000, gradeForSalary(salary));
    const employerRate = num('employer', '雇主提繳率', 6, 100) / 100;
    const selfRate = num('self', '自提率', 0, 6) / 100;
    const selfStart = optional('selfStart', '自提開始日', change);
    if (selfStart < change && selfRate > 0) throw Error('自提開始日須在新制開始日當天或之後。');
    const yieldRate = num('growth', '年化收益率', 0, 30) / 100;
    const payoutRate = num('payoutRate', '月退換算利率', 0, 30) / 100;
    const hasNew = change < end;
    const minNewDate = addMonths(birth, 720);
    const newDate = optional('newDate', '勞退新制請領日', Math.max(minNewDate, retire));
    const fractions = (start, stop, month) => {
      if (start <= month && stop >= addMonths(month, 1)) return 1;
      const days = (Math.min(addMonths(month, 1), stop) - Math.max(month, start)) / DAY;
      return Math.max(0, Math.min(1, days / 30));
    };
    const contributions = [];
    for (let index = monthIndex(change); hasNew && index <= monthIndex(retire); index++) {
      const month = monthDate(index);
      const isRecent = index >= firstRecentMonth;
      const grade = isRecent ? recentGrade : earlierGrade;
      const share = fractions(change, end, month);
      const selfShare = fractions(Math.max(change, selfStart), end, month);
      contributions.push({
        employer: contributionAmount(grade, employerRate, share),
        self: contributionAmount(grade, selfRate, selfShare),
        start: Math.max(month, change),
        date: Math.min(monthDate(index + 1) - DAY, retire),
        grade,
        salary: isRecent ? salary : priorSalary,
        share,
        selfShare,
        months: grade > 0 ? share : 0,
        recent: isRecent
      });
    }
    const eligibleContributionMonths = contributions
      .filter(payment => monthIndex(payment.date) <= monthIndex(newDate) - 2)
      .reduce((sum, payment) => sum + payment.months, 0);
    const historyMonths = num('newMonths', '實際累計提繳月數', 0, 1200, eligibleContributionMonths);
    const hasAccount = hasNew || historyMonths > 0 || Number(input.account) > 0;
    if (hasAccount && (newDate < minNewDate || newDate < retire)) {
      throw Error('勞退新制請領日須年滿60歲且在最後工作日當天或之後。');
    }
    const account = num('account', '專戶已查得金額', 0, 1e9, 0);
    const hasSnapshot = input.account !== '' && input.account != null;
    const snapshotDate = optional('accountDate', '專戶金額基準日', retire);
    if (hasSnapshot && snapshotDate > retire) throw Error('專戶金額基準日不可晚於最後工作日。');
    const growth = (from, to, rate) => (1 + rate) ** ((to - from) / DAY / 365.2425);
    function balance(date, rate) {
      const totals = { employer: 0, self: 0, employerValue: 0, selfValue: 0 };
      let later = 0;
      for (const payment of contributions) {
        const factor = growth(payment.date, date, rate);
        totals.employer += payment.employer;
        totals.self += payment.self;
        totals.employerValue += payment.employer * factor;
        totals.selfValue += payment.self * factor;
        if (payment.date > snapshotDate) later += (payment.employer + payment.self) * factor;
      }
      const estimated = totals.employerValue + totals.selfValue;
      return { ...totals, total: hasSnapshot ? account * growth(snapshotDate, date, rate) + later : estimated };
    }
    const atRetire = balance(retire, yieldRate);
    const atClaim = balance(newDate, yieldRate);
    const expectedLife = lifeTable[Math.min(85, Math.max(60, age(birth, newDate))) - 60];
    const life = num('life', '月退平均餘命', 1, 60, expectedLife);
    if (!Number.isInteger(life)) throw Error('月退平均餘命請輸入整數年。');
    const factor = presentValueMonths(payoutRate, life);
    const newMonthly = hasAccount && historyMonths >= 180 ? Math.round(atClaim.total / factor) : null;

    const insuredMonths = num('insuredMonths', '勞保總年資月數', 0, 1200, insuranceMonths(insured, end));
    const after60 = num('after60', '勞保逾60歲投保月數', 0, insuredMonths,
      Math.min(insuredMonths, insuranceMonths(Math.max(insured, minNewDate + DAY), end)));
    const sameUnit = num('sameUnit', '同一投保單位年資月數', 0, insuredMonths,
      Math.min(insuredMonths, insuranceMonths(Math.max(insured, hire), end)));
    const special = num('special', '特殊性質工作投保年資月數', 0, insuredMonths, 0);
    const bridgeMonths = num('nationalMonths', '國保年資月數', 0, 720, 0);
    const high60 = num('high60', '勞保最高60個月平均', 1, 45800);
    const last36 = num('last36', '勞保退保前36個月平均', 1, 45800);
    const years = round2(insuredMonths / 12);
    const pre60Years = round2((insuredMonths - after60) / 12);
    const paidAfter60 = round2(Math.min(after60, 60) / 12);
    const legacyMultiplier = years => Math.min(15, years) + Math.max(0, years - 15) * 2;
    const legacyUnits = round2(Math.min(50, Math.min(45, legacyMultiplier(pre60Years)) +
      legacyMultiplier(pre60Years + paidAfter60) - legacyMultiplier(pre60Years)));
    const legacy = input.pre2009 === 'yes' || (input.pre2009 !== 'no' && insured < pensionStart);
    const legacyEligible = legacy && (sameUnit >= 300 || (insuredMonths >= 300 && retirementAge >= 50) ||
      (insuredMonths >= 180 && retirementAge >= 55) || (insuredMonths >= 12 && (retirementAge >= 60 ||
      (input.female && retirementAge >= 55))) || (special >= 60 && retirementAge >= 55));
    const statutoryAge = Math.max(60, Math.min(65, year(birth) - 1957 + 60));
    const standard = addMonths(birth, statutoryAge * 12);
    const specialPension = special >= 180;
    const normalPension = insuredMonths >= 180;
    const earliest = Math.max(end, addMonths(birth, (specialPension ? 55 : normalPension ? statutoryAge - 5 : 65) * 12));
    const standardClaim = Math.max(end, specialPension ? addMonths(birth, 660) : normalPension ? standard : addMonths(birth, 780));
    const monthlyEligible = normalPension || (insuredMonths > 0 && insuredMonths + bridgeMonths >= 180);
    const formulaA = high60 * years * 0.00775 + 3000;
    const formulaB = high60 * years * 0.0155;
    const base = normalPension ? Math.max(formulaA, formulaB) : formulaB;
    const pension = date => {
      if (!monthlyEligible || date < earliest) return null;
      const adjustment = specialPension || !normalPension ? 0 :
        Math.max(-60, Math.min(60, monthIndex(date) - monthIndex(date < standard ? standard : standardClaim))) * 0.04 / 12;
      return { date, amount: Math.round(base * (1 + adjustment)), adjustment };
    };
    const ageRows = Array.from({ length: 11 }, (_, i) => {
      const claimAge = 60 + i;
      const date = addMonths(birth, claimAge * 12);
      return { age: claimAge, date, result: pension(date) };
    });
    const custom = input.insClaim ? required('insClaim', '自訂勞保月領日') : null;
    const early = pension(earliest);
    const regular = pension(standardClaim);
    const standardLumpDate = Math.max(end, standard);
    const shortEligible = insuredMonths > 0 && insuredMonths < 180;
    const shortUnits = round2(pre60Years + paidAfter60);
    const oneTime = legacyEligible ? { date: end, amount: Math.round(legacyUnits * last36), units: legacyUnits, label: '一次請領老年給付' } : null;
    const shortLump = shortEligible ? { date: standardLumpDate, amount: Math.round(shortUnits * high60), units: shortUnits, label: '老年一次金給付' } : null;
    const preferredLump = oneTime || shortLump;

    const newFirst = monthDate(monthIndex(newDate) + 1);
    const oldCash = oldAmount ? [{ date: end, amount: oldAmount, label: '勞退舊制退休金' }] : [];
    const newCash = hasAccount ? [{ date: newDate, amount: Math.round(atClaim.total), label: '勞退新制一次退休金' }] : [];
    const newStream = newMonthly === null ? [] :
      [{ date: newFirst, amount: newMonthly, limit: life * 12, label: '勞退新制月退休金' }];
    const stream = item => item ? [{ ...item, limit: Infinity, label: '勞保老年年金' }] : [];
    const insuranceCash = preferredLump ? [{ ...preferredLump, label: '勞保' + preferredLump.label }] : [];
    const schemes = [
      { id: 'A', name: '全部一次領', cash: [...oldCash, ...newCash, ...insuranceCash], monthly: [], valid: !!preferredLump },
      { id: 'B', name: '勞退一次領・勞保最早月領', cash: [...oldCash, ...newCash], monthly: stream(early), valid: !!early },
      { id: 'C', name: '勞退一次領・勞保全額月領', cash: [...oldCash, ...newCash], monthly: stream(regular), valid: !!regular },
      { id: 'D', name: '勞退月領・勞保最早月領', cash: oldCash, monthly: [...newStream, ...stream(early)], valid: !!early && newMonthly !== null },
      { id: 'E', name: '勞退月領・勞保全額月領', cash: oldCash, monthly: [...newStream, ...stream(regular)], valid: !!regular && newMonthly !== null }
    ];
    if (custom !== null) {
      const selected = pension(custom);
      const useMonthly = input.customNew === 'monthly';
      schemes.push({
        id: 'F', name: '自訂請領方案',
        cash: useMonthly ? oldCash : [...oldCash, ...newCash],
        monthly: [...(useMonthly ? newStream : []), ...stream(selected)],
        valid: !!selected && (!useMonthly || newMonthly !== null)
      });
    }
    const gapMonths = end < minNewDate ? monthIndex(minNewDate - DAY) - monthIndex(end) + 1 : 0;
    const expense = num('expense', '退休月支出', 0, 1e8);
    return {
      birth, retire, end, change, hire, avg, bases, oldEligible, oldAmount, retirementAge, workMonths,
      hasAccount, historyMonths, newDate, newFirst, life, factor, atRetire, atClaim, newMonthly,
      hasSnapshot, snapshotDate, contributions, employerRate, selfRate, scenarios: [...new Set([0.03, 0.05, 0.07, yieldRate])].sort()
        .map(rate => ({ rate, retire: balance(retire, rate).total, claim: balance(newDate, rate).total })),
      insuredMonths, years, oneTime, shortLump, early, regular, earliest, standardClaim, statutoryAge, formulaA, formulaB,
      pension, custom, ageRows, schemes, gapMonths, expense, minNewDate
    };
  }

  function accrued(entries, date) {
    return entries.reduce((sum, item) => sum + item.amount *
      Math.max(0, Math.min(item.limit, monthIndex(date) - monthIndex(item.date) + Number(date >= item.date))), 0);
  }

  function monthlyEntriesAt(entries, date) {
    return entries.filter(item => {
      const elapsed = monthIndex(date) - monthIndex(item.date);
      return date >= item.date && elapsed < item.limit;
    });
  }

  function cumulative(scheme, date) {
    return scheme.cash.reduce((sum, item) => sum + (item.date <= date ? item.amount : 0), 0) + accrued(scheme.monthly, date);
  }

  function crossover(streams, target, from, until) {
    const stop = monthIndex(until);
    for (let i = monthIndex(from); i <= stop; i++) {
      const date = monthDate(i + 1) - DAY;
      const value = accrued(streams, date);
      if (value > 0 && value >= target(date)) return date;
    }
    return null;
  }

  return { calculate, parseDate, gradeForSalary, contributionAmount, addMonths, age, fullMonths, oldBases,
    presentValueMonths, iso, cumulative, monthlyEntriesAt, accrued, crossover, monthIndex };
})();

if (typeof module !== 'undefined') module.exports = Retirement;
