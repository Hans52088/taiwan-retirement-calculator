'use strict';

const example = {
  birth: '1970/06/15', hire: '2000/04/01', change: '2010/07/01', retire: '2029/06/30',
  salary: 50000, priorSalary: 45000, recent: 72, retained: true,
  employer: 6, self: 3, growth: 5,
  payoutRate: 1.1473, high60: 45800, last36: 45800, pre2009: 'auto',
  expense: 43000, customNew: 'cash'
};

const EL = id => document.getElementById(id);
const form = EL('inputs');
const { calculate, parseDate, gradeForSalary, contributionAmount, addMonths, age, fullMonths, iso, cumulative,
  monthlyEntriesAt, accrued, crossover, monthIndex } = Retirement;
const format = new Intl.NumberFormat('zh-TW', { maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat('zh-TW', { style: 'percent', maximumFractionDigits: 12 });
const dollars = amount => format.format(Math.round(amount)) + ' 元';
const date = value => iso(value).replaceAll('-', '/');
const month = value => date(value).slice(0, 7);
const term = (months, yearUnit = '年') => Math.floor(months / 12) + ' ' + yearUnit + ' ' + format.format(months % 12) + ' 個月';
const signed = amount => (amount > 0 ? '+' : '') + format.format(amount);
const numberOrDash = amount => amount == null ? '—' : dollars(amount);
const monthEnd = value => addMonths(Date.UTC(new Date(value).getUTCFullYear(), new Date(value).getUTCMonth(), 1), 1) - 86400000;
const colors = ['#13756d', '#af4e1e', '#345f9e', '#7b4191', '#69711d', '#933b54'];
const gradeFields = [
  { salary: 'priorSalary', grade: 'earlierGrade', preview: 'earlier-grade-preview' },
  { salary: 'salary', grade: 'recentGrade', preview: 'recent-grade-preview' }
];
let result;

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (className) element.className = className;
  return element;
}

function table(headers, rows, label, highlight = -1) {
  const wrap = node('div', null, 'table-wrap');
  wrap.tabIndex = 0;
  wrap.setAttribute('role', 'region');
  wrap.setAttribute('aria-label', label);
  const tbl = node('table');
  const head = tbl.createTHead().insertRow();
  for (const header of headers) {
    const cell = node('th', header);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = tbl.createTBody();
  rows.forEach((row, index) => {
    const line = body.insertRow();
    if (index === highlight) line.className = 'highlight';
    row.forEach((value, column) => {
      const cell = node(column ? 'td' : 'th');
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
      if (!column) cell.scope = 'row';
      line.append(cell);
    });
  });
  wrap.append(tbl);
  return wrap;
}

function card(title, amount, detail) {
  const element = node('article', null, 'card');
  element.append(node('h3', title), node('strong', amount, 'card-value'), node('p', detail));
  return element;
}

function renderContributions({ contributions, employerRate, selfRate }) {
  const panel = EL('contribution-results');
  const formulas = EL('contribution-formulas');
  if (!contributions.length) {
    const message = '依輸入日期，沒有可列出的新制提繳期間。';
    panel.replaceChildren(node('p', message));
    formulas.replaceChildren(node('p', message, 'hint'));
    return;
  }
  const groups = [];
  for (const payment of contributions) {
    let group = groups.at(-1);
    if (!group || group.recent !== payment.recent || group.share !== payment.share || group.selfShare !== payment.selfShare) {
      group = { ...payment, count: 0 };
      groups.push(group);
    }
    group.date = payment.date;
    group.count += 1;
  }
  let runningTotal = 0;
  let salaryTotal = 0;
  const steps = [];
  const rows = groups.map(group => {
    const period = date(group.start) + '～' + date(group.date);
    const count = format.format(group.count) + ' 個月';
    const monthly = group.employer + group.self;
    const subtotal = monthly * group.count;
    runningTotal += subtotal;
    salaryTotal += group.salary * group.count;

    const monthlyFormula = (label, rate, share, amount) => label + ' ' + format.format(group.grade) +
      ' 元 × ' + percent.format(rate) + (share === 1 ? '' : ' × ' + Math.round(share * 30) + '/30') +
      ' ＝ ' + dollars(amount);
    const detail = node('section', null, 'formula-period');
    const title = (group.recent ? '最近' : '先前') + ' · ' + period;
    detail.append(
      node('h4', title),
      node('p', '實際月薪 ' + dollars(group.salary) + '，月提繳工資 ' + dollars(group.grade)),
      node('p', '月薪合計 ' + dollars(group.salary) + ' × ' + count + ' ＝ ' + dollars(group.salary * group.count)),
      node('p', monthlyFormula('雇主每月提繳', employerRate, group.share, group.employer)),
      node('p', monthlyFormula('每月自提', selfRate, group.selfShare, group.self)),
      node('strong', '本段本金（' + format.format(group.employer) + ' ＋ ' + format.format(group.self) +
        '）元 × ' + count + ' ＝ ' + dollars(subtotal))
    );
    steps.push(detail);
    return [period, dollars(group.salary), dollars(group.grade), count, dollars(group.employer), dollars(group.self),
      dollars(subtotal), dollars(runningTotal)];
  });
  formulas.replaceChildren(
    ...steps,
    node('p', '月薪合計 ' + dollars(salaryTotal) + '（按涵蓋曆月估算，每個月以整月月薪計）', 'hint'),
    node('p', '累積提繳本金 ' + rows.map(row => row[6]).join(' ＋ ') + ' ＝ ' + dollars(runningTotal), 'formula-total')
  );
  panel.replaceChildren(
    node('p', '依輸入的月薪、申報級距與提繳日期分段。首末月或自提起始月如未滿整月，表中列出該月按日折算的金額。'),
    table(['提繳期間', '實際月薪', '月提繳工資', '涵蓋曆月', '雇主每月提繳', '每月自提', '本段提繳本金', '累積提繳本金'],
      rows, '勞退新制分段提繳明細'),
    node('p', '最後一欄為雇主與自提逐段累積的本金。收益與專戶估值見下表。')
  );
}

function renderAmounts(r) {
  const oldInfo = !r.bases ? '無未結清舊制年資' : r.oldEligible ?
    '雇主於終止契約後30日內一次給付。' :
    '依輸入年齡與同公司年資，尚未符合自請退休條件';
  EL('profile').textContent = '最後工作日 ' + date(r.retire) + ' · ' +
    r.retirementAge + ' 歲 · 同公司 ' + term(r.workMonths) + ' · 勞保約 ' + term(r.insuredMonths);
  EL('cards').replaceChildren(
    card('勞退舊制', r.oldEligible && r.bases ? dollars(r.oldAmount) : '—',
      format.format(r.bases) + ' 基數 × ' + dollars(r.avg) + ' 月平均工資。' + oldInfo),
    card('勞退新制一次領', r.hasAccount ? dollars(r.atClaim.total) : '無專戶', r.hasAccount ?
      '預計 ' + date(r.newDate) + ' 可申請。' + (r.newMonthly === null ? '依輸入提繳年資僅能一次領' :
      '也可選擇月領，約 ' + dollars(r.newMonthly) + '／月，按季入帳') : '可輸入既有專戶資料'),
    card('勞保一次領', numberOrDash(r.oneTime?.amount ?? r.shortLump?.amount),
      [r.oneTime, r.shortLump].filter(Boolean).map(item => item.label + ' ' + date(item.date) +
        ' 可申請，' + format.format(item.units) + ' 個月、' + dollars(item.amount)).join('；') || '依輸入未符合一次給付資格'),
    card('勞保月領', r.regular ? dollars(r.regular.amount) + '／月' : '未符合',
      r.regular ? '全額方案 ' + date(r.regular.date) + ' 起；最早 ' + date(r.early.date) +
        '，' + dollars(r.early.amount) + '／月' : '一般年金須滿15年；併計國保適用另定資格')
  );

  const a = r.atRetire;
  const b = r.atClaim;
  renderContributions(r);
  EL('account-results').replaceChildren(
    table(['項目', '最後工作日', '申請日'], [
      ['雇主本金', dollars(a.employer), dollars(b.employer)],
      ['雇主收益估算', dollars(a.employerValue - a.employer), dollars(b.employerValue - b.employer)],
      ['自提本金', dollars(a.self), dollars(b.self)],
      ['自提收益估算', dollars(a.selfValue - a.self), dollars(b.selfValue - b.self)],
      ['合計本金', dollars(a.employer + a.self), dollars(b.employer + b.self)],
      [r.hasSnapshot ? '採已查得餘額推估' : '含收益之專戶總額', dollars(a.total), dollars(b.total)]
    ], '新制專戶本金與收益'),
    node('p', '提繳年資約 ' + term(r.historyMonths) + '。' +
      (r.newMonthly === null ? '' : '初始月退 ' + dollars(r.newMonthly) + '，從 ' + month(r.newFirst) +
      ' 起計，按季給付。計算採平均餘命 ' + r.life + ' 年，期初年金現值因子 ' + (r.factor / 12).toFixed(9) + '。') +
      (r.hasSnapshot ? '合計以 ' + date(r.snapshotDate) + ' 已查得餘額推算，前四列仍為依輸入估計的提繳拆分。' : ''))
  );
  EL('yield-results').replaceChildren(
    table(['年化收益假設', '最後工作日', '申請日'], r.scenarios.map(item =>
      [format.format(item.rate * 100) + '%', dollars(item.retire), dollars(item.claim)]), '專戶收益情境'),
    node('p', '以固定年化收益估算，退休後到申請前停止提繳，餘額繼續累積。')
  );

  const rows = r.ageRows.map(item => [
    item.age + ' 歲', date(item.date), item.result ? signed(item.result.adjustment * 100) + '%' : '未符合',
    numberOrDash(item.result?.amount), item.result ? month(addMonths(item.date, 1)) + ' 底前' : '—'
  ]);
  const first = r.early ? '最早可領 ' + date(r.earliest) + '，全額方案 ' + date(r.standardClaim) + '。' : '';
  const custom = r.custom == null ? [] : [node('p', r.pension(r.custom) ?
    '自訂 ' + date(r.custom) + '，每月 ' + dollars(r.pension(r.custom).amount) +
    '（' + signed(r.pension(r.custom).adjustment * 100) + '%）。' :
    '自訂勞保月領日 ' + date(r.custom) + ' 尚未符合條件。')];
  EL('insurance-results').replaceChildren(
    node('p', '一般法定年齡 ' + r.statutoryAge + ' 歲。' + first + '一般年金兩式原額分別為 ' +
      dollars(r.formulaA) + ' 與 ' + dollars(r.formulaB) + '。'),
    table(['年齡', '生日當天申請', '永久增減幅', '每月金額', '首月預計入帳'], rows, '勞保年金金額'),
    ...custom
  );
}

function ageDate(r, years) {
  return monthEnd(addMonths(r.birth, years * 12));
}

function changePoints(entries) {
  const points = new Set();
  for (const item of entries) {
    points.add(monthEnd(item.date));
    if (Number.isFinite(item.limit)) points.add(monthEnd(addMonths(item.date, item.limit)));
  }
  return [...points].sort((a, b) => a - b);
}

function cashDetails(entries) {
  if (!entries.length) return '—';
  const list = node('ul', null, 'payment-list');
  for (const entry of [...entries].sort((a, b) => a.date - b.date)) {
    const line = node('li');
    line.append(node('span', month(entry.date), 'payment-date'), node('strong', dollars(entry.amount)),
      node('span', entry.label, 'payment-source'));
    list.append(line);
  }
  return list;
}

function monthlyDetails(entries) {
  if (!entries.length) return '—';
  const list = node('ul', null, 'payment-list payment-phases');
  for (const point of changePoints(entries)) {
    const active = monthlyEntriesAt(entries, point);
    const total = active.reduce((sum, item) => sum + item.amount, 0);
    const line = node('li');
    const combined = active.length > 1;
    line.append(node('span', month(point) + ' 起', 'payment-date'),
      node('strong', (combined ? '合計 ' : '') + dollars(total) + '／月'));
    const sources = combined ? active.map(item => item.label + ' ' + dollars(item.amount) + '／月') :
      [active[0]?.label ?? '月領期滿'];
    for (const source of sources) line.append(node('span', source, 'payment-source'));
    list.append(line);
  }
  return list;
}

function renderComparison(r) {
  const comparison = table(['方案', '一次領總額', '一次領時點與金額（估計）', '月領分階段合計'],
    r.schemes.map(scheme => {
      const name = scheme.id + ' ' + scheme.name;
      if (!scheme.valid) return [name, '不適用', '—', '—'];
      const lumpSum = scheme.cash.reduce((sum, item) => sum + item.amount, 0);
      return [name, dollars(lumpSum), cashDetails(scheme.cash), monthlyDetails(scheme.monthly)];
    }), '一次領與月領方案');
  comparison.classList.add('scheme-table');
  EL('scheme-results').replaceChildren(comparison);

  const schemes = r.schemes.filter(scheme => scheme.valid);
  if (schemes.length) {
    EL('cumulative-results').replaceChildren(table(['年齡', ...schemes.map(scheme => scheme.id)],
      [60, 65, 70, 75, 80, 85, 90, 95].map(years =>
        [years + ' 歲', ...schemes.map(scheme => dollars(cumulative(scheme, ageDate(r, years))))]), '各年齡累積金額'));
  } else {
    EL('cumulative-results').replaceChildren(node('p', '依輸入尚無可比較的勞保方案。'));
  }
  EL('chart-legend').replaceChildren(...schemes.map(scheme => {
    const key = node('span');
    key.append(node('span', scheme.id, 'chart-key chart-key-' + scheme.id.toLowerCase()), scheme.name);
    return key;
  }));

  const lump = r.oneTime || r.shortLump;
  const limit = ageDate(r, 120);
  const series = row => [{ ...row, limit: Infinity }];
  const atLeast = (first, target, start) => crossover(first, target, start, limit);
  const early = r.early && lump ? atLeast(series(r.early), () => lump.amount, Math.max(r.early.date, lump.date)) : null;
  const regular = r.regular && lump ? atLeast(series(r.regular), () => lump.amount, Math.max(r.regular.date, lump.date)) : null;
  const late = r.regular && r.early && r.regular.date > r.early.date ?
    atLeast(series(r.regular), date => accrued(series(r.early), date), r.regular.date) : null;
  const account = r.newMonthly !== null ? atLeast([{ date: r.newFirst, amount: r.newMonthly, limit: r.life * 12 }],
    () => Math.round(r.atClaim.total), r.newFirst) : null;
  const hit = value => value == null ? '—' : month(value) + '（' + term(fullMonths(r.birth, value), '歲') + '）';
  EL('break-even').replaceChildren(table(['累積金額比較', '首次達到或超過'], [
    ['勞保最早月領追上一次領', hit(early)],
    ['勞保全額月領追上一次領', hit(regular)],
    ['勞保全額追上最早月領', hit(late)],
    ['勞退新制月領追上一次領', hit(account)]
  ], '損益平衡'), node('p', '以月份估計。— 表示條件不適用或在120歲以前未達到。'));

  const gap = r.gapMonths * r.expense;
  const now = r.oldAmount + (r.oneTime?.amount ?? 0);
  EL('gap-results').replaceChildren(
    node('p', r.gapMonths ? '從離職翌日至滿60歲前，預留 ' + r.gapMonths +
      ' 個涉及月份的完整月支出。' : '最後工作日時已滿60歲，無此過渡期。'),
    table(['項目', '試算金額'], [
      ['生活費合計', dollars(gap)],
      ['勞保留待月領，扣生活費後餘額', dollars(r.oldAmount - gap)],
      ['退休即辦勞保一次領，扣生活費後餘額', r.oneTime ? dollars(now - gap) : '不適用']
    ], '過渡期生活費'),
    node('p', '以可申請的退休金估算，實際入帳可能晚於離職，月支出未按零星日數折算。')
  );
  drawChart();
}

function drawChart() {
  if (!result || EL('output').hidden) return;
  const r = result;
  const selected = Number(EL('chart-age').value);
  const schemes = r.schemes.filter(scheme => scheme.valid);
  EL('age-value').textContent = selected + ' 歲';
  EL('selected-age').replaceChildren(...(schemes.length ? [table(['歲數', ...schemes.map(s => s.id)],
    [[selected + ' 歲', ...schemes.map(s => dollars(cumulative(s, ageDate(r, selected))))]], '選定年齡的各方案金額', 0)] : []));
  const canvas = EL('chart');
  canvas.hidden = !schemes.length;
  if (!schemes.length) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const scale = window.devicePixelRatio || 1;
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  const left = 57;
  const right = width - 18;
  const top = 25;
  const bottom = height - 31;
  const points = Array.from({ length: 36 }, (_, i) => i + 60);
  const max = Math.max(1, ...schemes.map(scheme => cumulative(scheme, ageDate(r, 95))));
  const increment = Math.max(10000, 10 ** Math.floor(Math.log10(max / 4)));
  const ceiling = Math.ceil(max / (increment * 4)) * increment * 4;
  const x = years => left + (right - left) * (years - 60) / 35;
  const y = value => bottom - (bottom - top) * value / ceiling;
  ctx.font = '13px system-ui';
  ctx.fillStyle = '#4b6268';
  ctx.strokeStyle = '#cbdcda';
  ctx.fillText('萬元', 5, 15);
  for (let i = 0; i <= 4; i++) {
    const value = ceiling * i / 4;
    ctx.fillText(format.format(value / 10000), 5, y(value) + 4);
    ctx.beginPath();
    ctx.moveTo(left, y(value));
    ctx.lineTo(right, y(value));
    ctx.stroke();
  }
  [60, 65, 75, 85, 95].forEach(years => ctx.fillText(String(years), x(years) - 8, height - 8));
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = '#82938c';
  ctx.beginPath();
  ctx.moveTo(x(selected), top);
  ctx.lineTo(x(selected), bottom);
  ctx.stroke();
  schemes.forEach(scheme => {
    const color = colors[scheme.id.charCodeAt(0) - 65];
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    ctx.setLineDash(scheme.id === 'C' || scheme.id === 'E' ? [5, 3] : []);
    ctx.beginPath();
    points.forEach((years, index) => {
      const value = cumulative(scheme, ageDate(r, years));
      ctx[index ? 'lineTo' : 'moveTo'](x(years), y(value));
    });
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x(selected), y(cumulative(scheme, ageDate(r, selected))), 3.5, 0, 2 * Math.PI);
    ctx.fill();
  });
}

function readInputs() {
  const inputs = Object.fromEntries(new FormData(form));
  for (const key of ['retained', 'female']) inputs[key] = form.elements[key].checked;
  for (const { grade } of gradeFields) inputs[grade + 'Mode'] = form.elements[grade].dataset.mode;
  return inputs;
}

function refreshGrades() {
  const employer = form.elements.employer;
  const self = form.elements.self;
  for (const { salary, grade, preview } of gradeFields) {
    const field = form.elements[grade];
    const manual = field.dataset.mode === 'manual';
    if (!manual) field.value = gradeForSalary(form.elements[salary].valueAsNumber) ?? '';
    const mode = manual ? '手動級距' : '自動級距';
    const message = [field, employer, self].every(input => input.validity.valid) ?
      mode + ' · 足月雇主 ' + dollars(contributionAmount(field.valueAsNumber, employer.valueAsNumber / 100)) +
      '／自提 ' + dollars(contributionAmount(field.valueAsNumber, self.valueAsNumber / 100)) : mode;
    EL(preview).textContent = message;
  }
}

function update() {
  const status = EL('form-status');
  refreshGrades();
  try {
    if (!form.checkValidity()) throw Error('請檢查必填欄位與數字範圍。');
    result = calculate(readInputs());
    EL('output').hidden = false;
    renderAmounts(result);
    renderComparison(result);
    status.className = '';
    status.textContent = '金額已更新';
  } catch (error) {
    result = null;
    EL('output').hidden = true;
    EL('contribution-formulas').replaceChildren(node('p', '請先確認表單日期與數字，再查看算式。', 'hint'));
    status.className = 'error';
    status.textContent = error.message;
  }
}

function load(values, mode) {
  for (const field of form.elements) {
    if (!field.name) continue;
    const value = Object.hasOwn(values, field.name) ? values[field.name] : '';
    if (field.type === 'checkbox') field.checked = value === true;
    else field.value = String(value ?? '');
  }
  for (const { salary, grade } of gradeFields) {
    const field = form.elements[grade];
    const savedMode = values[grade + 'Mode'];
    const expected = gradeForSalary(form.elements[salary].valueAsNumber);
    const keepSaved = field.value !== '' && (savedMode === 'manual' ||
      (savedMode !== 'auto' && field.valueAsNumber !== expected));
    field.dataset.mode = keepSaved ? 'manual' : 'auto';
  }
  EL('input-mode').textContent = mode;
  update();
}

function normalizeDate(field) {
  const parsed = parseDate(field.value);
  if (Number.isFinite(parsed)) field.value = date(parsed);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  update();
});
form.addEventListener('input', event => {
  const field = event.target;
  if (field.hasAttribute('data-date') && /^\d{8}$/.test(field.value)) normalizeDate(field);
  for (const { salary, grade } of gradeFields) {
    if (field.name === salary) form.elements[grade].dataset.mode = 'auto';
    if (field.name === grade) field.dataset.mode = 'manual';
  }
  EL('input-mode').textContent = '目前使用修改後的資料，輸入只在瀏覽器運算。';
  update();
});
form.addEventListener('focusout', event => {
  const field = event.target;
  if (field.hasAttribute('data-date')) normalizeDate(field);
  if (field.value === '' && !field.validity.badInput && gradeFields.some(({ grade }) => grade === field.name)) {
    field.dataset.mode = 'auto';
    update();
  }
});
EL('chart-age').addEventListener('input', drawChart);
new ResizeObserver(drawChart).observe(EL('chart').parentElement);
EL('reset').addEventListener('click', () => {
  EL('case-status').hidden = true;
  EL('case-text').value = '';
  load(example, '目前使用匿名案例，欄位可直接修改。輸入只在瀏覽器運算。');
});
EL('export').addEventListener('click', () => {
  const json = JSON.stringify(readInputs(), null, 2) + '\n';
  const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
  const link = node('a');
  link.href = url;
  link.download = '退休試算.local.json';
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
});
function showCaseStatus(message, isError = false) {
  const status = EL('case-status');
  status.textContent = message;
  status.classList.toggle('error', isError);
  status.hidden = false;
}

function importCase(text) {
  if (text.length > 100000) throw Error('案例內容過大。');
  const values = JSON.parse(text.trim());
  if (!values || typeof values !== 'object' || Array.isArray(values) ||
    !['birth', 'hire', 'retire'].every(key => typeof values[key] === 'string')) throw Error('案例格式不符。');
  load({ ...example, ...values }, '已匯入本機案例。案例資料留在瀏覽器。');
  EL('case-text').value = '';
  showCaseStatus(result ? '案例已匯入，試算已更新。' : '案例已匯入，請依表單訊息檢查欄位。');
}

EL('case-file').addEventListener('change', async event => {
  const picker = event.target;
  const file = picker.files[0];
  if (!file) return;
  picker.disabled = true;
  showCaseStatus('正在讀取案例檔案…');
  try {
    if (file.size > 100000) {
      showCaseStatus('案例檔案過大，請選擇試算網頁匯出的 JSON 檔。', true);
      return;
    }
    importCase(await file.text());
  } catch {
    showCaseStatus('無法匯入，請選擇試算網頁匯出的 JSON 檔。', true);
  } finally {
    picker.value = '';
    picker.disabled = false;
  }
});
EL('case-paste-import').addEventListener('click', () => {
  try {
    importCase(EL('case-text').value);
    EL('case-paste').open = false;
  } catch {
    showCaseStatus('無法匯入，請貼上完整的案例 JSON 文字。', true);
  }
});
load(example, '目前使用匿名案例，欄位可直接修改。輸入只在瀏覽器運算。');
