/*
 * File: js/analytics.js
 * Purpose: Analytical engine (health score, ageing, 90-day forecast, early
 *          warnings, What-If scenario thresholds & simulator), company
 *          comparison, local Q&A assistant, and user dashboard pages.
 */

'use strict';

/*
 * Centralised rule thresholds for health bands, warnings, and What-If status.
 * Keeping every threshold in one place makes the scoring logic transparent
 * and easy to discuss or calibrate.
 */
const THRESHOLDS = {
  // Prototype 0-100 health score display bands (analytical estimate, NOT a credit score)
  HEALTH: {
    HEALTHY_MIN: 70,    // 70-100: generally comfortable liquidity & receivables
    ATTENTION_MIN: 45   // 45-69: watch closely; below 45: elevated pressure
  },

  // Collection probability weights by days past due for unpaid invoices (90-day window)
  COLLECTION_WEIGHTS: {
    CURRENT: 0.9,       // not yet past due
    D1_30: 0.7,         // 1-30 days overdue
    D31_60: 0.5,        // 31-60 days overdue
    D61_90: 0.3,        // 61-90 days overdue
    D90_PLUS: 0.1       // more than 90 days overdue
  },

  // Forecast assumptions
  FORECAST: {
    WINDOW_DAYS: 90,
    // Paid payables are converted to a monthly run-rate and projected over 1.5 months
    // (conservative mid-horizon factor so historical paid bills are not double-counted
    // alongside unpaid bills already due inside the next 90 days).
    RECURRING_MONTHS_FACTOR: 1.5,
    // When a dataset contains zero supplier/expense records, estimate monthly costs
    // at 75% of expected 90-day collections / 3 months so What-If cost sliders work.
    EST_COST_SHARE_OF_INFLOW: 0.75
  },

  // Early-warning rules on the baseline snapshot
  WARNINGS: {
    OVERDUE_SHARE_HIGH: 0.30,    // >30% of total invoiced value is overdue
    AVG_DELAY_DAYS_MED: 20,      // average payment delay exceeds 20 days
    CONCENTRATION_MED: 0.30,     // one customer holds >30% of outstanding balance
    SUPPLIER_TO_INFLOW_MED: 0.50,// supplier outflow exceeds 50% of expected inflow
    OPEX_TO_INFLOW_LOW: 0.40,    // operating expense exceeds 40% of expected inflow
    AGE_90PLUS_SHARE_HIGH: 0.40, // >40% of outstanding receivables are 90+ days old
    REPEAT_LATE_COUNT: 3         // customer has 3+ late or overdue invoices
  },

  // What-If Scenario Status labels: NORMAL / ATTENTION / WEAK
  // Any WEAK trigger overrides ATTENTION triggers.
  SCENARIO: {
    WEAK: {
      CLOSING_CASH_MIN: 0,       // closing cash drops below zero within 90 days
      BUFFER_RATIO_MAX: 0.10,    // closing cash covers less than 0.10x of outflow
      OUTFLOW_TO_INFLOW_MAX: 1.6,// expected outflow exceeds 1.6x expected inflow
      OVERDUE_SHARE_MAX: 0.50    // overdue share exceeds 50% of invoiced value
    },
    ATTENTION: {
      BUFFER_RATIO_MAX: 0.35,    // closing cash covers less than 0.35x of outflow
      OUTFLOW_TO_INFLOW_MAX: 1.0,// expected outflow exceeds expected inflow
      OVERDUE_SHARE_MAX: 0.30,   // overdue share exceeds 30% of invoiced value
      AVG_DELAY_DAYS_MAX: 20     // average payment delay exceeds 20 days
    }
  }
};

const BASELINE_SIM = { imp: 0, sup: 0, opx: 0, dly: 0 };

function collectionWeight(daysOverdue) {
  const w = THRESHOLDS.COLLECTION_WEIGHTS;
  if (daysOverdue <= 0) return w.CURRENT;
  if (daysOverdue <= 30) return w.D1_30;
  if (daysOverdue <= 60) return w.D31_60;
  if (daysOverdue <= 90) return w.D61_90;
  return w.D90_PLUS;
}

function statusTone(status) {
  if (status === 'NORMAL') return 'e';
  if (status === 'ATTENTION') return 'y';
  return 'r';
}

/* ---------- Core analytics calculation ---------- */
function analyzeOrg(org) {
  const now = Date.now();
  const tx = org.tx || [];
  const invoices = tx.filter((t) => t.ty === 'invoice');
  const payables = tx.filter((t) => t.ty !== 'invoice');
  const unpaidInv = invoices.filter((t) => !t.p);
  const paidInv = invoices.filter((t) => t.p);

  const ageing = [0, 0, 0, 0]; // [0-30/current, 31-60, 61-90, 90+]
  const customerMap = {};
  let overdue = 0;
  let inflow = 0;
  let totalInvoiced = 0;
  let totalPaid = 0;

  invoices.forEach((t) => {
    totalInvoiced += t.a;
    const entry = (customerMap[t.c] = customerMap[t.c] || {
      n: t.c,
      o: 0,
      c: 0,
      late: 0,
      e: 0,
      dl: []
    });
    entry.c++;
    if (t.p) {
      totalPaid += t.a;
      const delay = (t.p - t.d) / MS_PER_DAY;
      entry.dl.push(delay);
      if (delay > 0) entry.late++;
    }
  });

  unpaidInv.forEach((t) => {
    const daysOver = (now - t.d) / MS_PER_DAY;
    const entry = customerMap[t.c];
    entry.o += t.a;
    if (daysOver > 0) {
      overdue += t.a;
      entry.late++;
    }
    const bucket = daysOver <= 30 ? 0 : daysOver <= 60 ? 1 : daysOver <= 90 ? 2 : 3;
    ageing[bucket] += t.a;

    const expected = t.a * collectionWeight(daysOver);
    inflow += expected;
    entry.e += expected;
  });

  const delays = paidInv.map((t) => (t.p - t.d) / MS_PER_DAY).sort((a, b) => a - b);
  const avgDelay = delays.length ? delays.reduce((acc, v) => acc + v, 0) / delays.length : 0;
  const medianDelay = delays.length ? delays[delays.length >> 1] : 0;
  const delayedCount = delays.filter((d) => d > 0).length + unpaidInv.filter((t) => t.d < now).length;

  // Estimate span in months across dataset dates (minimum 1 month to avoid division spikes)
  const allDates = tx.map((t) => t.d);
  const spanMonths = Math.max(1, (Math.max(...allDates, now) - Math.min(...allDates, now)) / MS_PER_DAY / 30);

  let supplierOutflow = 0;
  let opexOutflow = 0;
  payables.forEach((t) => {
    const unpaidPart = t.p ? 0 : t.a;
    const recurringPart = t.p ? (t.a / spanMonths) * THRESHOLDS.FORECAST.RECURRING_MONTHS_FACTOR : 0;
    if (t.ty === 'supplier') supplierOutflow += unpaidPart + recurringPart;
    else opexOutflow += unpaidPart + recurringPart;
  });

  const totalOutflow = supplierOutflow + opexOutflow;
  const openingCash = Number(org.open) || 0;
  const closingAt = (step) => openingCash + ((inflow - totalOutflow) * step) / 3;
  const cl3 = [closingAt(1), closingAt(2), closingAt(3)];
  const lowestCash = Math.min(openingCash, ...cl3);
  const outstanding = unpaidInv.reduce((sum, t) => sum + t.a, 0);

  const customers = Object.values(customerMap).sort((a, b) => b.o - a.o);
  const topCustomer = customers[0] || { o: 0, e: 0, n: '-' };
  const concentration = unpaidInv.length ? topCustomer.o / Math.max(1, outstanding) : 0;
  const netCashRatio = (openingCash + inflow - totalOutflow) / Math.max(1, totalOutflow);

  // Five equally weighted rule-based components (each capped 0-20, sum 0-100)
  const healthComponents = {
    // 10 baseline when break-even; scales +/-40 with net cash ratio
    Liquidity: Math.max(0, Math.min(20, 10 + netCashRatio * 40)),
    // Penalises share of invoiced value currently overdue
    Receivables: Math.max(0, 20 * (1 - overdue / Math.max(1, totalInvoiced))),
    // Full 20 pts at 0 avg delay; drops to 0 at 60+ avg delay days
    'Payment behaviour': 20 * (1 - Math.min(1, Math.max(0, avgDelay) / 60)),
    // Measures expected 90-day inflow coverage versus outflow
    'Cash-flow stability': Math.min(20, 20 * (inflow / Math.max(1, totalOutflow))),
    // Penalises outflow exceeding 50% of total invoiced value
    'Expense pressure': 20 * (1 - Math.min(1, totalOutflow / (totalInvoiced * 0.5 + 1)))
  };
  const healthScore = Math.round(Object.values(healthComponents).reduce((a, b) => a + b, 0));

  // Early-warning signals
  const wt = THRESHOLDS.WARNINGS;
  const warnings = [];
  const addWarning = (risk, reason, amt, area, action) =>
    warnings.push({ risk, reason, amt, area, action });

  if (lowestCash < 0) {
    addWarning('HIGH', 'Projected cash falls below zero within 90 days', -lowestCash, 'Cash flow', 'Bring forward collections and review payment timing');
  }
  if (totalInvoiced > 0 && overdue / totalInvoiced > wt.OVERDUE_SHARE_HIGH) {
    addWarning('HIGH', 'Overdue receivables are ' + Math.round((overdue / totalInvoiced) * 100) + '% of invoiced value', overdue, 'Receivables', 'Prioritise follow-up on the oldest invoices');
  }
  if (avgDelay > wt.AVG_DELAY_DAYS_MED) {
    addWarning('MEDIUM', 'Average payment delay is ' + avgDelay.toFixed(0) + ' days', 0, 'Payment behaviour', 'Review credit terms with slow payers');
  }
  if (concentration > wt.CONCENTRATION_MED) {
    addWarning('MEDIUM', topCustomer.n + ' holds ' + Math.round(concentration * 100) + '% of outstanding receivables', topCustomer.o, 'Customer concentration', 'Monitor this customer closely and reduce concentration');
  }
  if (supplierOutflow > inflow * wt.SUPPLIER_TO_INFLOW_MED) {
    addWarning('MEDIUM', 'Supplier obligations exceed 50% of expected 90-day inflow', supplierOutflow, 'Suppliers', 'Review upcoming supplier due dates');
  }
  if (opexOutflow > inflow * wt.OPEX_TO_INFLOW_LOW) {
    addWarning('LOW', 'Operating expenses exceed 40% of expected 90-day inflow', opexOutflow, 'Expenses', 'Review discretionary expense timing');
  }
  if (outstanding > 0 && ageing[3] > outstanding * wt.AGE_90PLUS_SHARE_HIGH) {
    addWarning('HIGH', 'More than 40% of outstanding receivables are 90+ days old', ageing[3], 'Receivables', 'Escalate long-overdue balances immediately');
  }
  const repeatLateCount = customers.filter((c) => c.late >= wt.REPEAT_LATE_COUNT).length;
  if (repeatLateCount > 0) {
    addWarning('MEDIUM', repeatLateCount + ' customer(s) show repeated late payments', 0, 'Customers', 'Set automated reminders for these accounts');
  }

  const gap = Math.max(0, -lowestCash);
  const drivers = [
    ['Delayed customer collections', overdue],
    ['Supplier obligations', supplierOutflow],
    ['Operating expenses', opexOutflow]
  ].sort((a, b) => b[1] - a[1]);

  // Fallback monthly cost assumption when dataset has no payables/expenses
  const assumedMonthly = Number(org.asm) || 0;
  const estMonthly =
    assumedMonthly ||
    (totalOutflow < 1
      ? Math.round(((inflow * THRESHOLDS.FORECAST.EST_COST_SHARE_OF_INFLOW) / 3) / 1000) * 1000
      : 0);

  return {
    ea: estMonthly,
    est: !assumedMonthly && totalOutflow < 1,
    asm: assumedMonthly,
    tot: totalInvoiced,
    paid: totalPaid,
    oc: outstanding,
    over: overdue,
    age: ageing,
    avg: avgDelay,
    med: medianDelay,
    delayed: delayedCount,
    sup: supplierOutflow,
    opx: opexOutflow,
    outf: totalOutflow,
    inflow,
    open: openingCash,
    cl3,
    low: lowestCash,
    gap,
    hs: healthScore,
    hc: healthComponents,
    cs: customers,
    conc: concentration,
    top: topCustomer,
    W: warnings,
    dr: drivers,
    ratio: netCashRatio,
    ni: invoices.length,
    ci: customers.length,
    n: tx.length,
    repeatLateCount
  };
}

/* ---------- What-If scenario helpers (single source of truth) ---------- */
function evaluateScenario(a, sim) {
  const inf = Math.max(0, a.inflow * (1 + sim.imp / 100) - a.top.e * (sim.dly / 90));
  const sup = (a.sup + a.ea * 1.5) * (1 + sim.sup / 100);
  const opx = (a.opx + a.ea * 1.5) * (1 + sim.opx / 100);
  const out = sup + opx;
  const cl = a.open + inf - out;
  const buf = cl / Math.max(1, out);
  const oc = Math.max(1, a.oc);
  const tt = Math.max(1, a.tot);
  const rp = Math.min(1, (a.over * (1 - sim.imp / 100) + a.top.o * Math.min(1, sim.dly / 90)) / tt);
  const dp = Math.max(0, a.avg * (1 - sim.imp / 100)) + (sim.dly * a.top.o) / oc;

  const wCfg = THRESHOLDS.SCENARIO.WEAK;
  const aCfg = THRESHOLDS.SCENARIO.ATTENTION;

  const weakReasons = [
    [cl < wCfg.CLOSING_CASH_MIN, 'projected closing cash is negative'],
    [cl >= 0 && buf < wCfg.BUFFER_RATIO_MAX, 'the liquidity buffer is severely thin (' + buf.toFixed(2) + 'x of outflow)'],
    [out > inf * wCfg.OUTFLOW_TO_INFLOW_MAX, 'expected outflow materially exceeds expected inflow'],
    [rp > wCfg.OVERDUE_SHARE_MAX, 'receivables pressure is very high (' + Math.round(rp * 100) + '% overdue)']
  ]
    .filter((entry) => entry[0])
    .map((entry) => entry[1]);

  const attentionReasons = [
    [buf < aCfg.BUFFER_RATIO_MAX, 'the liquidity buffer is thin (' + buf.toFixed(2) + 'x of outflow)'],
    [out > inf * aCfg.OUTFLOW_TO_INFLOW_MAX, 'expected outflow exceeds expected inflow'],
    [rp > aCfg.OVERDUE_SHARE_MAX, 'receivables pressure is elevated (' + Math.round(rp * 100) + '%)'],
    [dp > aCfg.AVG_DELAY_DAYS_MAX, 'average payment delay exceeds ' + aCfg.AVG_DELAY_DAYS_MAX + ' days (' + dp.toFixed(0) + ' d)']
  ]
    .filter((entry) => entry[0])
    .map((entry) => entry[1]);

  const status = weakReasons.length ? 'WEAK' : attentionReasons.length ? 'ATTENTION' : 'NORMAL';
  const why = weakReasons.length
    ? weakReasons
    : attentionReasons.length
      ? attentionReasons
      : ['cash covers expected outflow with an acceptable buffer and receivables pressure is manageable'];

  return { inf, out, cl, buf, rp, dp, st: status, why };
}

function getBaselineScenario(a) {
  return evaluateScenario(a, BASELINE_SIM);
}

function describeScenarioChanges(sim) {
  const parts = [];
  if (sim.imp) parts.push('customer payments improve by ' + sim.imp + '%');
  if (sim.sup) parts.push('supplier costs rise by ' + sim.sup + '%');
  if (sim.opx) parts.push('operating expenses rise by ' + sim.opx + '%');
  if (sim.dly) parts.push('major customer delays payment by ' + sim.dly + ' days');
  return parts;
}

function renderScenarioInsightBanner(a) {
  const changes = describeScenarioChanges(S.sim);
  if (!changes.length) return '';
  const base = getBaselineScenario(a);
  const scen = evaluateScenario(a, S.sim);
  return (
    '<div class="card card-accent">' +
    '<h3>Active What-If Scenario Impact</h3>' +
    '<p>With ' + esc(changes.join(', ')) + ': status ' +
    '<strong class="st ' + statusTone(base.st) + '">' + base.st + '</strong> &rarr; ' +
    '<strong class="st ' + statusTone(scen.st) + '">' + scen.st + '</strong>, ' +
    '90-day closing cash <span class="num">' + fmtLakh(base.cl) + '</span> &rarr; ' +
    '<strong class="num ' + (scen.cl < 0 ? 'r' : 'e') + '">' + fmtLakh(scen.cl) + '</strong>.</p>' +
    '<ul>' + scen.why.map((line) => '<li>' + esc(line) + '</li>').join('') + '</ul>' +
    '</div>'
  );
}

function buildRecommendations(a) {
  const recs = [];
  if (a.over > 0) {
    recs.push([
      'Delayed customer collections',
      'Overdue receivables total ' + fmtLakh(a.over),
      'Prioritise follow-up on the oldest overdue invoices first',
      'Could ease roughly ' + fmtLakh(a.over * 0.3) + ' of pressure (illustrative 30% recovery)'
    ]);
  }
  if (a.sup > 0) {
    recs.push([
      'Supplier obligations',
      'Estimated 90-day supplier outflow is ' + fmtLakh(a.sup),
      'Review upcoming supplier due dates and negotiate staggered payment terms',
      'Smoothing outflows may reduce short-term cash dips'
    ]);
  }
  if (a.repeatLateCount > 0) {
    recs.push([
      'Repeated late payers',
      a.repeatLateCount + ' customer(s) have 3 or more late/overdue invoices',
      'Send proactive pre-due reminders and review credit limits',
      'Improves collection predictability'
    ]);
  }
  if (a.low < a.open * 0.5) {
    recs.push([
      'Cash buffer protection',
      'Lowest projected cash balance is ' + fmtLakh(a.low),
      'Maintain a working-capital buffer before committing discretionary spend',
      'Lowers liquidity crunch risk'
    ]);
  }
  if (a.opx > 0) {
    recs.push([
      'Operating expense timing',
      'Estimated 90-day operating expenses are ' + fmtLakh(a.opx),
      'Audit recurring costs and defer non-essential outflows where practical',
      'Provides modest cash-flow relief'
    ]);
  }
  return recs;
}

/* ---------- Shared customer filter/sort helper ---------- */
function filterAndSortCustomers(customers, query, sortKey) {
  const needle = String(query || '').trim().toLowerCase();
  const list = needle
    ? customers.filter((c) => c.n.toLowerCase().includes(needle))
    : customers.slice();

  list.sort((x, y) => {
    if (sortKey === 'n') return x.n.localeCompare(y.n);
    if (sortKey === 'l') return y.late - x.late || y.o - x.o;
    return y.o - x.o;
  });
  return list;
}

function renderCustomerTableHtml(customers) {
  const rows = customers.length
    ? customers
        .map((c) => {
          const avg = c.dl.length
            ? (c.dl.reduce((sum, v) => sum + v, 0) / c.dl.length).toFixed(0) + ' d'
            : '-';
          return (
            '<tr>' +
            '<td>' + esc(c.n) + '</td>' +
            '<td class="num-col">' + fmtLakh(c.o) + '</td>' +
            '<td class="num-col">' + c.c + '</td>' +
            '<td class="num-col ' + (c.late >= THRESHOLDS.WARNINGS.REPEAT_LATE_COUNT ? 'r' : '') + '">' + c.late + '</td>' +
            '<td class="num-col">' + avg + '</td>' +
            '</tr>'
          );
        })
        .join('')
    : '<tr><td colspan="5" class="mu">No matching customers found.</td></tr>';

  return (
    '<table>' +
    '<thead><tr><th>Customer</th><th class="num-col">Outstanding</th><th class="num-col">Invoices</th><th class="num-col">Late Count</th><th class="num-col">Avg Delay</th></tr></thead>' +
    '<tbody>' + rows + '</tbody></table>'
  );
}

function updateCustomerTable() {
  const org = currentOrg();
  if (!org) return;
  const a = analyzeOrg(org);
  const filtered = filterAndSortCustomers(a.cs, S.q, S.sort);
  const el = $('#customer-table-wrap');
  if (el) el.innerHTML = renderCustomerTableHtml(filtered);
}

/* ---------- Empty dataset prompt ---------- */
function renderEmptyDatasetCard() {
  return (
    '<div class="card">' +
    '<h3>No financial dataset loaded</h3>' +
    '<p class="soft">Upload a CSV/XLSX ledger, paste spreadsheet rows, enter a transaction manually, or load the synthetic demo dataset to begin analysis.</p>' +
    '<div class="row mt-md">' +
    '<button type="button" onclick="triggerFileUpload(\'add\')">Upload CSV / XLSX</button>' +
    '<button type="button" class="s" onclick="go(\'data\')">Open Data &amp; Quality</button>' +
    '<button type="button" class="ok" onclick="loadDemoButtonAction()">Load Synthetic Demo Data</button>' +
    '</div></div>'
  );
}

/* ---------- What-If output renderer ---------- */
function renderScenarioOutput(a) {
  const sim = S.sim;
  const base = getBaselineScenario(a);
  const scen = evaluateScenario(a, sim);
  const diff = (x, y) => fmtLakh(y - x);
  const pct = (v) => Math.round(v * 100) + '%';

  const compareRow = (label, fmtFn, deltaFn) =>
    '<tr>' +
    '<td>' + esc(label) + '</td>' +
    '<td class="num-col">' + fmtFn(base) + '</td>' +
    '<td class="num-col">' + fmtFn(scen) + '</td>' +
    '<td class="num-col">' + (deltaFn ? deltaFn(base, scen) : '-') + '</td>' +
    '</tr>';

  const sensitivityRows = [0, 5, 10, 15, 20, 25, 30]
    .map((imp) => {
      const r = evaluateScenario(a, { ...sim, imp });
      return (
        '<tr>' +
        '<td class="num-col" style="text-align:left">' + imp + '%</td>' +
        '<td class="num-col">' + fmtLakh(r.cl) + '</td>' +
        '<td class="st ' + statusTone(r.st) + '">' + r.st + '</td>' +
        '</tr>'
      );
    })
    .join('');

  const singleFactors = [
    ['Customer payment improvement', sim.imp, 'imp', '%'],
    ['Supplier cost increase', sim.sup, 'sup', '%'],
    ['Operating expense increase', sim.opx, 'opx', '%'],
    ['Major customer delay', sim.dly, 'dly', ' d']
  ]
    .map(([label, value, key, unit]) => {
      const r = evaluateScenario(a, { ...BASELINE_SIM, [key]: value });
      return (
        '<tr>' +
        '<td>' + esc(label) + '</td>' +
        '<td class="num-col">' + value + unit + '</td>' +
        '<td class="num-col">' + fmtLakh(r.cl) + '</td>' +
        '<td class="num-col">' + diff(base.cl, r.cl) + '</td>' +
        '<td class="st ' + statusTone(r.st) + '">' + r.st + '</td>' +
        '</tr>'
      );
    })
    .join('');

  const changes = describeScenarioChanges(sim);
  const dcl = scen.cl - base.cl;

  return (
    '<div class="card card-accent">' +
    '<h3>Baseline vs Scenario</h3>' +
    '<p class="soft">Status comparison: Baseline ' +
    '<strong class="st ' + statusTone(base.st) + '">' + base.st + '</strong> &rarr; Scenario ' +
    '<strong class="st ' + statusTone(scen.st) + '">' + scen.st + '</strong> ' +
    (Math.abs(dcl) < 1
      ? '(no change in closing cash)'
      : dcl < 0
        ? '(<span class="r">worse by ' + fmtLakh(-dcl) + '</span>)'
        : '(<span class="e">better by ' + fmtLakh(dcl) + '</span>)') +
    '</p>' +
    '<div class="w"><table>' +
    '<thead><tr><th>Metric</th><th class="num-col">Baseline</th><th class="num-col">Scenario</th><th class="num-col">Change</th></tr></thead>' +
    '<tbody>' +
    compareRow('Scenario status', (z) => '<span class="st ' + statusTone(z.st) + '">' + z.st + '</span>', (b, x) => b.st === x.st ? 'No change' : b.st + ' &rarr; ' + x.st) +
    compareRow('Projected 90d inflow', (z) => fmtLakh(z.inf), (b, x) => diff(b.inf, x.inf)) +
    compareRow('Projected 90d outflow', (z) => fmtLakh(z.out), (b, x) => diff(b.out, x.out)) +
    compareRow('Projected closing cash', (z) => fmtLakh(z.cl), (b, x) => diff(b.cl, x.cl)) +
    compareRow('Liquidity buffer', (z) => z.out < 1 ? 'n/a' : z.buf.toFixed(2) + 'x', (b, x) => (b.out < 1 || x.out < 1) ? '-' : (x.buf - b.buf).toFixed(2) + 'x') +
    compareRow('Receivables pressure', (z) => pct(z.rp), (b, x) => Math.round((x.rp - b.rp) * 100) + ' pp') +
    compareRow('Avg payment delay', (z) => z.dp.toFixed(0) + ' d', (b, x) => (x.dp - b.dp).toFixed(0) + ' d') +
    '</tbody></table></div>' +
    '</div>' +

    '<div class="card">' +
    '<h3>Why is the status ' + esc(scen.st) + '?</h3>' +
    '<ul>' +
    (changes.length ? '<li>Applied changes: ' + esc(changes.join(', ')) + '.</li>' : '<li>No changes applied (all sliders at zero).</li>') +
    scen.why.map((line) => '<li>' + esc(line) + '</li>').join('') +
    '</ul>' +
    '<p class="mu">Rule thresholds are defined in <code>js/analytics.js</code>: ' +
    'WEAK if closing cash &lt; 0, buffer &lt; 0.10x outflow, outflow &gt; 1.6x inflow, or overdue &gt; 50%; ' +
    'ATTENTION if buffer &lt; 0.35x, outflow &gt; inflow, overdue &gt; 30%, or avg delay &gt; 20 days; otherwise NORMAL. ' +
    'Rule-based estimate only, not a guaranteed prediction.</p>' +
    '</div>' +

    '<div class="card">' +
    '<h3>Impact of Each Change Alone</h3>' +
    '<div class="w"><table>' +
    '<thead><tr><th>Factor</th><th class="num-col">Setting</th><th class="num-col">Closing Cash</th><th class="num-col">vs Baseline</th><th>Status</th></tr></thead>' +
    '<tbody>' +
    singleFactors +
    '<tr><td><strong>All combined</strong></td><td class="num-col">-</td><td class="num-col"><strong>' + fmtLakh(scen.cl) + '</strong></td><td class="num-col"><strong>' + diff(base.cl, scen.cl) + '</strong></td><td class="st ' + statusTone(scen.st) + '">' + scen.st + '</td></tr>' +
    '</tbody></table></div>' +
    '</div>' +

    '<div class="card">' +
    '<h3>Sensitivity to Payment Improvement (other sliders held)</h3>' +
    '<div class="w"><table>' +
    '<thead><tr><th>Payment Improvement</th><th class="num-col">Projected Closing Cash</th><th>Status</th></tr></thead>' +
    '<tbody>' + sensitivityRows + '</tbody>' +
    '</table></div></div>'
  );
}

function renderScenarioSummaryCards(a) {
  const base = getBaselineScenario(a);
  const scen = evaluateScenario(a, S.sim);
  const deltaCash = scen.cl - base.cl;
  const deltaLabel =
    Math.abs(deltaCash) < 1
      ? 'No change vs baseline'
      : deltaCash < 0
        ? fmtLakh(-deltaCash) + ' lower than baseline'
        : fmtLakh(deltaCash) + ' higher than baseline';

  return (
    '<h3>Estimated 90-Day Impact</h3>' +
    '<p class="mu">Live rule-based estimate comparing your current baseline against the active slider assumptions.</p>' +
    '<div class="est-card">' +
    '<div class="est-title">Baseline Closing Cash (No changes)</div>' +
    '<div class="est-price">' + fmtLakh(base.cl) + '</div>' +
    '<div class="est-sub">Status: <strong class="st ' + statusTone(base.st) + '">' + base.st + '</strong> · Outflow ' + fmtLakh(base.out) + '</div>' +
    '</div>' +
    '<div class="est-card">' +
    '<div class="est-title">Scenario Expected Outflow (90d)</div>' +
    '<div class="est-price">' + fmtLakh(scen.out) + '</div>' +
    '<div class="est-sub">Expected inflow ' + fmtLakh(scen.inf) + ' · Overdue share ' + Math.round(scen.rp * 100) + '%</div>' +
    '</div>' +
    '<div class="est-card est-card-hero">' +
    '<div class="est-title">Projected Closing Cash (Active Scenario)</div>' +
    '<div class="est-price">' + fmtLakh(scen.cl) + '</div>' +
    '<div class="est-sub">Status: <strong>' + scen.st + '</strong> · ' + esc(deltaLabel) + '</div>' +
    '</div>'
  );
}

function updateScenarioSliders() {
  const org = currentOrg();
  if (!org) return;
  for (const key in S.sim) {
    const label = $('#v_' + key);
    if (label) label.textContent = S.sim[key] + (key === 'dly' ? ' d' : '%');
  }
  const a = analyzeOrg(org);
  const summary = $('#scenario-summary-cards');
  if (summary) summary.innerHTML = renderScenarioSummaryCards(a);
  const out = $('#scenario-output');
  if (out) out.innerHTML = renderScenarioOutput(a);
}

function resetScenario() {
  S.sim = { ...BASELINE_SIM };
  logEvent('SCENARIO_RUN', 'Scenario reset to baseline');
  toast('Scenario sliders reset to baseline.');
  render();
}

function updateOpeningCash() {
  const input = $('#oc');
  const raw = input ? input.value.trim() : '';
  const value = Number(raw);
  if (raw === '' || Number.isNaN(value) || value < 0) {
    return toast('Enter a valid non-negative amount for opening cash.');
  }
  currentOrg().open = value;
  saveDb();
  logEvent('DATASET_UPDATED', 'Opening cash assumption updated to ' + fmtINR(value));
  toast('Opening cash assumption updated.');
  render();
}

function updateAssumedMonthlyCost() {
  const input = $('#am');
  const raw = input ? input.value.trim() : '';
  if (raw === '') {
    currentOrg().asm = 0;
    saveDb();
    toast('Reverted to automatic estimate (assumption cleared).');
    return render();
  }
  const value = Number(raw);
  if (Number.isNaN(value) || value < 0) {
    return toast('Enter a valid non-negative monthly cost.');
  }
  currentOrg().asm = value;
  saveDb();
  logEvent('SCENARIO_RUN', 'Assumed monthly costs set to ' + fmtINR(value));
  toast('Assumed monthly cost applied.');
  render();
}

function openHealthBreakdownModal() {
  const org = currentOrg();
  if (!org) return;
  const a = analyzeOrg(org);
  openModal(
    '<h3>Financial Health Score: ' + a.hs + ' / 100</h3>' +
    '<p class="mu">Analytical estimate composed of five equally weighted components (0-20 points each). This is NOT a credit score.</p>' +
    Object.entries(a.hc)
      .map(
        ([name, score]) =>
          '<div class="bar-row">' +
          '<span class="bar-label">' + esc(name) + '</span>' +
          '<div class="bar-track"><div class="bar" style="width:' + Math.max(2, (score / 20) * 100) + '%"></div></div>' +
          '<span class="bar-val">' + score.toFixed(1) + ' / 20</span>' +
          '</div>'
      )
      .join('')
  );
}

/* ---------- Local Finance Assistant (rule-based Q&A over current dataset) ---------- */
const ASSISTANT_PROMPTS = [
  'Why am I at risk?',
  'What is my cash gap?',
  'Why are receivables high?',
  'What does 90+ days mean?',
  'Which customers need attention?',
  'What happened after my last upload?',
  'What does my health score mean?',
  'How can I improve collections?',
  'How does the forecast work?'
];

function askAssistant(rawQuestion) {
  const input = $('#ci');
  const q = String(rawQuestion || (input ? input.value : '')).trim();
  if (!q) return;

  const org = currentOrg();
  let reply;
  if (!org || !org.tx.length) {
    reply = 'I need a loaded dataset in this workspace before I can answer questions about your cash flow or receivables.';
  } else {
    const a = analyzeOrg(org);
    const z = q.toLowerCase();
    if (/why.*risk|risk|warning/.test(z)) {
      reply = a.W.length
        ? 'Main early-warning signals: ' + a.W.slice(0, 3).map((w) => w.reason).join('; ') + '.'
        : 'No active early-warning signals are triggered by your current dataset.';
    } else if (/gap|short/.test(z)) {
      reply = a.gap
        ? 'Projected 90-day cash gap is ' + fmtLakh(a.gap) + ' (lowest projected balance ' + fmtLakh(a.low) + '). This is a rule-based estimate, not a guarantee.'
        : 'No cash gap is projected. Lowest projected 90-day balance is ' + fmtLakh(a.low) + '.';
    } else if (/receivable|overdue/.test(z)) {
      reply = 'Total outstanding receivables: ' + fmtLakh(a.oc) + ', of which ' + fmtLakh(a.over) + ' is overdue and ' + fmtLakh(a.age[3]) + ' is 90+ days past due.';
    } else if (/90/.test(z)) {
      reply = '"90+ days" means unpaid invoices more than 90 days past their due date. Currently ' + fmtLakh(a.age[3]) + ' falls in this bucket.';
    } else if (/customer|attention/.test(z)) {
      const flagged = a.cs.filter((c) => c.late >= THRESHOLDS.WARNINGS.REPEAT_LATE_COUNT).slice(0, 5);
      reply = flagged.length
        ? 'Customers with 3+ late/overdue invoices: ' + flagged.map((c) => c.n + ' (' + fmtLakh(c.o) + ' outstanding)').join(', ') + '.'
        : 'No customers have 3 or more late invoices right now.';
    } else if (/upload|happened|version/.test(z)) {
      const latest = org.v[org.v.length - 1];
      reply = latest
        ? 'Latest version V' + latest.n + ' (' + latest.file + '): ' + latest.add + ' added, ' + latest.dup + ' duplicates skipped. Active total: ' + a.n + ' records.'
        : 'No upload history recorded yet.';
    } else if (/score|health/.test(z)) {
      reply = 'Your analytical estimate score is ' + a.hs + '/100 across Liquidity, Receivables, Payment Behaviour, Cash-Flow Stability, and Expense Pressure. It is NOT a credit score.';
    } else if (/collect|improve/.test(z)) {
      reply = 'Focus on the oldest overdue balances first, starting with ' + a.top.n + ' (' + fmtLakh(a.top.o) + ' outstanding), and test collection gains inside What-If Scenarios.';
    } else if (/forecast|how/.test(z)) {
      reply = 'Expected 90-day inflow weights unpaid invoices by age (90% current down to 10% for 90+ days overdue). Outflow combines unpaid payables plus a 1.5-month run-rate of paid payables. It is an analytical estimate, not a guaranteed prediction.';
    } else {
      reply = 'Try asking about risk signals, cash gap, overdue receivables, customers needing attention, last upload, health score, or how the forecast works.';
    }
  }

  S.chat.push(['me', q], ['bot', reply]);
  logEvent('CHATBOT_USED', 'Local Q&A query');
  render();
}

/* ---------- User-facing page renderers ---------- */
const Pages = {
  dash() {
    const org = currentOrg();
    if (!org || !org.tx.length) return renderEmptyDatasetCard();
    const a = analyzeOrg(org);
    const baseScen = evaluateScenario(a, S.sim);
    const healthTone =
      a.hs >= THRESHOLDS.HEALTH.HEALTHY_MIN
        ? 'e'
        : a.hs >= THRESHOLDS.HEALTH.ATTENTION_MIN
          ? 'y'
          : 'r';

    return (
      '<p class="eyebrow">Early-warning overview</p>' +
      '<h2>Dashboard</h2>' +
      '<p class="mu mb-md">Prototype analytical overview · Health score is an estimate (not a credit score) · Forecasts are rule-based estimates, not guarantees.</p>' +
      '<div class="grid">' +
      '<div class="card card-featured">' +
      '<div class="mu">Health Score (estimate)</div>' +
      '<div class="k k-lg num">' + esc(a.hs + ' / 100') + '</div>' +
      '<div class="k-sub">Not a credit score</div>' +
      '</div>' +
      kpiCard('Scenario Status', baseScen.st, statusTone(baseScen.st), 'From What-If model') +
      kpiCard('Transactions', String(a.n), '', a.ci + ' parties') +
      kpiCard('Outstanding', fmtLakh(a.oc)) +
      kpiCard('Overdue Receivables', fmtLakh(a.over), a.over > 0 ? 'r' : 'e') +
      kpiCard('Lowest Projected Cash', fmtLakh(a.low), a.low < 0 ? 'r' : 'e', '90-day estimate') +
      '</div>' +
      '<div class="row mb-md">' +
      '<button type="button" onclick="go(\'data\')">+ Add More Data</button>' +
      '<button type="button" class="s" onclick="openHealthBreakdownModal()">How score is calculated</button>' +
      '<button type="button" class="s" onclick="go(\'rep\')">View Report</button>' +
      '</div>' +
      renderScenarioInsightBanner(a) +
      '<div class="card">' +
      '<h3>Early Warnings</h3>' +
      (a.W.length
        ? '<div class="w"><table><thead><tr><th>Risk</th><th>Reason</th><th class="num-col">Amount</th><th>Area</th><th>Suggested Action</th></tr></thead><tbody>' +
          a.W.map(
            (w) =>
              '<tr>' +
              '<td><span class="st ' + (w.risk === 'HIGH' ? 'r' : w.risk === 'MEDIUM' ? 'y' : 'cy') + '">' + esc(w.risk) + '</span></td>' +
              '<td>' + esc(w.reason) + '</td>' +
              '<td class="num-col">' + (w.amt ? fmtLakh(w.amt) : '-') + '</td>' +
              '<td>' + esc(w.area) + '</td>' +
              '<td>' + esc(w.action) + '</td>' +
              '</tr>'
          ).join('') +
          '</tbody></table></div>'
        : '<p class="e">No active early warnings detected.</p>') +
      '</div>' +
      '<div class="card">' +
      '<h3>Primary Cash-Flow Drivers</h3>' +
      (a.gap
        ? '<p>Estimated 90-day shortfall: <strong class="r num">' + fmtLakh(a.gap) + '</strong></p>'
        : '<p class="e">No cash gap projected over the 90-day window.</p>') +
      '<p class="soft">1. <strong>' + esc(a.dr[0][0]) + '</strong> — <span class="num">' + fmtLakh(a.dr[0][1]) + '</span><br>' +
      '2. ' + esc(a.dr[1][0]) + ' — <span class="num">' + fmtLakh(a.dr[1][1]) + '</span><br>' +
      '3. ' + esc(a.dr[2][0]) + ' — <span class="num">' + fmtLakh(a.dr[2][1]) + '</span></p>' +
      '</div>'
    );
  },

  data() {
    const org = currentOrg();
    const q = org.q;
    const deleted = getDeletedList(org.id);

    const sampleLinks =
      '<p class="mu mt-sm">Test sample files (synthetic data only): ' +
      '<a class="link-btn" href="./assets/sample/sample_msme_ledger.csv" download>sample_msme_ledger.csv</a> · ' +
      '<a class="link-btn" href="./assets/sample/sample_msme_ledger.xlsx" download>sample_msme_ledger.xlsx</a> · ' +
      '<a class="link-btn" href="./assets/sample/sample_duplicates_and_errors.csv" download>sample_duplicates_and_errors.csv</a> · ' +
      '<a class="link-btn" href="./assets/sample/sample_invalid_missing_amount.csv" download>sample_invalid_missing_amount.csv</a>' +
      '</p>';

    const qualityCard =
      org.tx.length && q
        ? '<div class="card">' +
          '<h3>Data Quality — Last Import (' + esc(q.file) + ')</h3>' +
          '<div class="k num">' + (q.rec ? Math.round((q.valid / q.rec) * 100) : 0) + '% valid</div>' +
          '<p class="num soft mt-sm">' +
          'Received: ' + q.rec + ' · Valid added: ' + q.valid + ' · Duplicates skipped: ' + q.dup +
          ' · Validation errors: ' + (q.valErrors ?? 0) + ' (missing customer: ' + q.miss +
          ', invalid dates: ' + q.date + ', invalid amounts: ' + q.amt + ', unknown status: ' + q.st + ')' +
          ' · New parties: ' + q.newC + ' · Existing: ' + q.exC +
          '</p>' +
          '<div class="row mt-sm">' +
          '<button type="button" class="s sm" onclick="openIssuesModal()">Open Data Quality Issues (' + (q.rej ? q.rej.length : 0) + ')</button>' +
          '</div>' +
          '<p class="mu mt-sm">Cumulative rows received: ' + org.up.reduce((s, u) => s + u.rec, 0) + ' · Active dataset records: ' + org.tx.length + '</p>' +
          '</div>'
        : org.tx.length
          ? ''
          : '<div class="card"><p class="soft">No active dataset loaded. Upload a file, paste rows, enter a transaction, or load synthetic demo data.</p>' +
            '<button type="button" class="ok" onclick="loadDemoButtonAction()">Load Synthetic Demo Data</button></div>';

    const versionsCard =
      '<div class="card">' +
      '<h3>Dataset Versions</h3>' +
      '<div class="w"><table>' +
      '<thead><tr><th>Version</th><th>Source</th><th>Date</th><th class="num-col">Total Records</th><th class="num-col">Added</th><th class="num-col">Duplicates</th><th>Status</th></tr></thead>' +
      '<tbody>' +
      (org.v.length
        ? org.v
            .map(
              (v, idx) =>
                '<tr class="clickable" onclick="openVersionModal(' + idx + ')">' +
                '<td>V' + v.n + '</td>' +
                '<td>' + esc(v.file) + '</td>' +
                '<td class="num-col" style="text-align:left">' + esc(fmtTime(v.at)) + '</td>' +
                '<td class="num-col">' + v.rec + '</td>' +
                '<td class="num-col">' + v.add + '</td>' +
                '<td class="num-col">' + v.dup + '</td>' +
                '<td class="' + (v.st === 'Active' ? 'e' : v.st === 'Deleted' ? 'r' : 'mu') + '">' + esc(v.st) + '</td>' +
                '</tr>'
            )
            .join('')
        : '<tr><td colspan="7" class="mu">No versions recorded yet.</td></tr>') +
      '</tbody></table></div></div>';

    const deletedCard =
      '<div class="card">' +
      '<h3>Recently Deleted Datasets (Session Recovery)</h3>' +
      (deleted.length
        ? '<p class="mu">Deleted datasets stay recoverable here for the current browser session.</p>' +
          deleted
            .map(
              (snap) =>
                '<div class="section-divider row row-between">' +
                '<div><strong>' + esc(snap.src) + '</strong> · <span class="num">' + snap.recordCount + ' records</span><br>' +
                '<span class="mu">Deleted at ' + esc(fmtTime(snap.deletedAt)) + '</span></div>' +
                '<div class="row">' +
                '<button type="button" class="ok sm" onclick="restoreDeletedDataset(\'' + esc(snap.snapId) + '\')">Restore</button>' +
                '<button type="button" class="s sm" onclick="discardDeletedDataset(\'' + esc(snap.snapId) + '\')">Discard</button>' +
                '</div></div>'
            )
            .join('')
        : '<p class="mu">No recently deleted datasets.</p>') +
      '</div>';

    return (
      '<h2>Data &amp; Quality</h2>' +
      '<p class="mu mb-md">Active company: <strong>' + esc(currentUser().org || 'Workspace') + '</strong> · Browser localStorage only (not a real database).</p>' +
      '<div class="card">' +
      '<h3>Add More Data</h3>' +
      '<p class="soft">Upload CSV/TSV/XLSX files, paste spreadsheet rows, or enter a single transaction. Existing records stay intact unless you choose Replace.</p>' +
      '<div class="row mt-sm">' +
      '<button type="button" onclick="triggerFileUpload(\'add\')">+ Upload CSV / XLSX</button>' +
      '<button type="button" class="s" onclick="openPasteModal()">Paste Data</button>' +
      '<button type="button" class="s" onclick="openManualEntryModal()">+ Manual Entry</button>' +
      '<button type="button" class="s" onclick="triggerFileUpload(\'replace\')">Replace Dataset</button>' +
      '<button type="button" class="d" onclick="confirmDeleteDataset()">Delete Dataset</button>' +
      '<button type="button" class="s" onclick="confirmResetWorkspace()">Reset to Demo Data</button>' +
      '</div>' +
      sampleLinks +
      '<div id="ul"></div>' +
      '</div>' +
      qualityCard +
      versionsCard +
      deletedCard
    );
  },

  cash() {
    const org = currentOrg();
    if (!org || !org.tx.length) return renderEmptyDatasetCard();
    const a = analyzeOrg(org);
    const maxAbs = Math.max(Math.abs(a.open), ...a.cl3.map(Math.abs), 1);
    const bar = (label, val) =>
      '<div class="bar-row">' +
      '<span class="bar-label bar-label-sm">' + esc(label) + '</span>' +
      '<div class="bar-track"><div class="bar ' + (val < 0 ? 'bar-rd' : 'bar-em') + '" style="width:' + Math.max(2, (Math.abs(val) / maxAbs) * 100) + '%"></div></div>' +
      '<span class="bar-val ' + (val < 0 ? 'r' : 'e') + '">' + fmtLakh(val) + '</span>' +
      '</div>';

    return (
      '<h2>Cash Flow &amp; 90-Day Forecast</h2>' +
      '<div class="grid">' +
      kpiCard('Opening Cash (Assumption)', fmtLakh(a.open), '', 'Default unless edited below') +
      kpiCard('90-Day Expected Inflow', fmtLakh(a.inflow), 'e', 'Age-weighted estimate') +
      kpiCard('90-Day Expected Outflow', fmtLakh(a.outf), 'r', 'Unpaid + 1.5 mo run-rate') +
      kpiCard('Projected Closing (90d)', fmtLakh(a.cl3[2]), a.cl3[2] < 0 ? 'r' : 'e', 'Rule-based estimate') +
      '</div>' +
      '<div class="card">' +
      '<h3>30 / 60 / 90 Day Projected Closing Cash</h3>' +
      bar('Now', a.open) +
      bar('+30d', a.cl3[0]) +
      bar('+60d', a.cl3[1]) +
      bar('+90d', a.cl3[2]) +
      '<p class="mu mt-sm">Rule-based analytical estimate, not a guaranteed prediction. Opening cash is an assumption unless you enter your real balance below.</p>' +
      '<div class="row mt-md">' +
      '<label class="mb-sm" style="margin:0">Opening cash assumption (INR)' +
      '<input id="oc" type="number" min="0" class="field-inline" value="' + esc(org.open) + '" />' +
      '</label>' +
      '<button type="button" onclick="updateOpeningCash()">Update Opening Cash</button>' +
      '</div></div>' +
      '<div class="grid">' +
      kpiCard('Total Invoiced', fmtLakh(a.tot)) +
      kpiCard('Collected / Paid', fmtLakh(a.paid)) +
      kpiCard('Collection Rate', a.tot ? Math.round((a.paid / a.tot) * 100) + '%' : '-') +
      kpiCard('Supplier Outflow', fmtLakh(a.sup)) +
      kpiCard('Operating Expense Outflow', fmtLakh(a.opx)) +
      kpiCard('Net 90d Cash Impact', fmtLakh(a.inflow - a.outf), a.inflow < a.outf ? 'r' : 'e') +
      '</div>'
    );
  },

  recv() {
    const org = currentOrg();
    if (!org || !org.tx.length) return renderEmptyDatasetCard();
    const a = analyzeOrg(org);
    const filtered = filterAndSortCustomers(a.cs, S.q, S.sort);
    const labels = ['0-30 / current', '31-60 days', '61-90 days', '90+ days'];

    return (
      '<h2>Receivables &amp; Customers</h2>' +
      '<div class="grid">' +
      kpiCard('Outstanding', fmtLakh(a.oc)) +
      kpiCard('Overdue', fmtLakh(a.over), a.over > 0 ? 'r' : 'e') +
      kpiCard('Average Delay', a.avg.toFixed(0) + ' d') +
      kpiCard('Median Delay', a.med.toFixed(0) + ' d') +
      kpiCard('Delayed Invoices', String(a.delayed)) +
      kpiCard('Customers', String(a.ci)) +
      '</div>' +
      '<div class="card">' +
      '<h3>Receivables Ageing</h3>' +
      a.age
        .map(
          (val, idx) =>
            '<div class="bar-row">' +
            '<span class="bar-label">' + labels[idx] + '</span>' +
            '<div class="bar-track"><div class="bar ' + (idx === 3 ? 'bar-rd' : idx === 2 ? 'bar-go' : '') + '" style="width:' + Math.max(2, (val / Math.max(1, a.oc)) * 100) + '%"></div></div>' +
            '<span class="bar-val">' + fmtLakh(val) + '</span>' +
            '</div>'
        )
        .join('') +
      '<p class="mu">90+ days means the invoice is more than 90 days past its due date.</p>' +
      '</div>' +
      '<div class="card">' +
      '<div class="row mb-md">' +
      '<input type="search" class="field-inline" placeholder="Search customer" value="' + esc(S.q) + '" oninput="S.q=this.value;updateCustomerTable()" />' +
      '<select class="field-inline" onchange="S.sort=this.value;updateCustomerTable()">' +
      '<option value="o" ' + (S.sort === 'o' ? 'selected' : '') + '>Sort: Outstanding</option>' +
      '<option value="l" ' + (S.sort === 'l' ? 'selected' : '') + '>Sort: Late Count</option>' +
      '<option value="n" ' + (S.sort === 'n' ? 'selected' : '') + '>Sort: Name</option>' +
      '</select>' +
      '<button type="button" class="s sm" onclick="S.q=\'\';S.sort=\'o\';render()">Clear Filters</button>' +
      '</div>' +
      '<div class="w" id="customer-table-wrap">' + renderCustomerTableHtml(filtered) + '</div>' +
      '</div>'
    );
  },

  sim() {
    const org = currentOrg();
    if (!org || !org.tx.length) return renderEmptyDatasetCard();
    const a = analyzeOrg(org);
    const sim = S.sim;

    const slider = (key, label, max, unit) =>
      '<div class="calc-section">' +
      '<div class="row row-between mb-sm">' +
      '<h3>' + esc(label) + '</h3>' +
      '<strong id="v_' + key + '" class="num accent" style="font-size:1.35rem">' + sim[key] + unit + '</strong>' +
      '</div>' +
      '<input type="range" min="0" max="' + max + '" value="' + sim[key] + '" ' +
      'aria-label="' + esc(label) + '" ' +
      'oninput="S.sim.' + key + '=+this.value;updateScenarioSliders()" ' +
      'onchange="logEvent(\'SCENARIO_RUN\',\'' + key + '=\'+this.value)" />' +
      '<div class="row row-between mu num"><span>0' + unit + '</span><span>' + max + unit + '</span></div>' +
      '</div>';

    return (
      '<section id="calculator-section">' +
      '<p class="eyebrow">Interactive stress simulator</p>' +
      '<h2>What-If Scenarios</h2>' +
      '<p class="mu mb-md">Adjust assumptions on the left to inspect live 90-day cash and risk status changes on the right.</p>' +
      '<div class="split-calc">' +
      '<div class="split-calc-left">' +
      slider('imp', 'Customer payment improvement', 30, '%') +
      slider('sup', 'Supplier cost increase', 50, '%') +
      slider('opx', 'Operating expense increase', 50, '%') +
      slider('dly', 'Major customer delay', 90, ' d') +
      '<div class="calc-section">' +
      (a.est
        ? '<div class="notice">No supplier or expense rows were found. Monthly cost is <strong>assumed</strong> at 75% of expected 90-day collections (~' + fmtLakh(a.ea) + '/mo). Enter your real monthly cost below to replace it.</div>'
        : '') +
      '<div class="row">' +
      '<label class="mb-sm" style="margin:0">Assumed monthly cost (INR)' +
      '<input id="am" type="number" min="0" class="field-inline" value="' + (a.asm || '') + '" placeholder="' + (a.est ? a.ea : 0) + '" />' +
      '</label>' +
      '<button type="button" class="s" onclick="updateAssumedMonthlyCost()">Apply</button>' +
      '<button type="button" class="s" onclick="resetScenario()">Reset Sliders</button>' +
      '</div></div></div>' +
      '<div class="split-calc-right" id="scenario-summary-cards">' +
      renderScenarioSummaryCards(a) +
      '</div></div>' +
      '<div id="scenario-output">' + renderScenarioOutput(a) + '</div>' +
      '</section>'
    );
  },

  rec() {
    const org = currentOrg();
    if (!org || !org.tx.length) return renderEmptyDatasetCard();
    const a = analyzeOrg(org);
    const list = buildRecommendations(a);
    return (
      '<h2>Analytical Recommendations</h2>' +
      renderScenarioInsightBanner(a) +
      (list.length
        ? list
            .map(
              ([title, reason, action, impact]) =>
                '<div class="card">' +
                '<h3>' + esc(title) + '</h3>' +
                '<p><span class="mu">Reason:</span> ' + esc(reason) + '<br>' +
                '<span class="mu">Suggested action:</span> ' + esc(action) + '<br>' +
                '<span class="mu">Potential impact:</span> ' + esc(impact) + '</p>' +
                '</div>'
            )
            .join('')
        : '<div class="card"><p class="e">No immediate financial pressure triggers found.</p></div>') +
      '<p class="mu">Rule-based suggestions for educational/analytical review only — not financial advice or guaranteed outcomes.</p>'
    );
  },

  rep() {
    return renderReportPage();
  },

  cos() {
    const user = currentUser();
    const list = companiesOf(user);
    return (
      '<h2>My Companies</h2>' +
      '<p class="mu mb-md">Each company keeps its own isolated dataset inside this browser workspace.</p>' +
      '<div class="card"><div class="row">' +
      '<button type="button" onclick="openAddCompanyModal()">+ Add Company</button>' +
      '<button type="button" class="s" onclick="go(\'cmp\')">Compare Companies</button>' +
      '</div></div>' +
      list
        .map((c) => {
          const org = DB.orgs[c.oid] || { tx: [], v: [], src: '-' };
          const active = c.oid === user.oid;
          return (
            '<div class="card ' + (active ? 'card-accent' : '') + '">' +
            '<h3>' + esc(c.name) + (active ? ' <span class="st e">(Active)</span>' : '') + '</h3>' +
            '<p class="mu">' + esc(c.oid) + ' · ' + org.tx.length + ' records · ' + org.v.length + ' versions · ' + esc(org.tx.length ? org.src : 'NO DATA') + '</p>' +
            '<div class="row">' +
            (active ? '' : '<button type="button" class="s sm" onclick="switchCompany(\'' + esc(c.oid) + '\')">Switch Here</button>') +
            '<button type="button" class="sm" onclick="switchCompany(\'' + esc(c.oid) + '\',\'data\')">Manage Data</button>' +
            '<button type="button" class="s sm" onclick="switchCompany(\'' + esc(c.oid) + '\',\'dash\')">Open Dashboard</button>' +
            (list.length > 1
              ? '<button type="button" class="d sm" onclick="confirmDeleteCompany(\'' + esc(c.oid) + '\')">Delete</button>'
              : '') +
            '</div></div>'
          );
        })
        .join('')
    );
  },

  cmp() {
    const user = currentUser();
    const list = companiesOf(user);
    if (list.length < 2) {
      return (
        '<h2>Compare Companies</h2>' +
        '<div class="card"><p>Add at least two companies to compare their receivables and cash-flow health side by side.</p>' +
        '<button type="button" onclick="openAddCompanyModal()">+ Add Company</button></div>'
      );
    }

    const entries = list.map((c) => {
      const org = DB.orgs[c.oid];
      if (!org || !org.tx.length) return { c, none: true };
      const a = analyzeOrg(org);
      return { c, a, base: getBaselineScenario(a) };
    });

    const ready = entries.filter((e) => !e.none).sort((x, y) => y.a.hs - x.a.hs);
    const pending = entries.filter((e) => e.none);
    if (!ready.length) {
      return (
        '<h2>Compare Companies</h2>' +
        '<div class="card"><p>No company has a dataset yet. Load data into at least one company first.</p>' +
        '<button type="button" onclick="go(\'cos\')">Open My Companies</button></div>'
      );
    }

    const sumField = (key) => ready.reduce((sum, r) => sum + r.a[key], 0);
    const closingOf = (r) => r.a.cl3[2];
    const overdueShare = (r) => (r.a.tot ? Math.round((r.a.over / r.a.tot) * 100) : 0);
    const totalClosing = ready.reduce((sum, r) => sum + closingOf(r), 0);

    return (
      '<h2>Compare Companies</h2>' +
      '<div class="grid">' +
      kpiCard('Compared', ready.length + ' of ' + list.length) +
      kpiCard('Total Records', String(sumField('n'))) +
      kpiCard('Combined Outstanding', fmtLakh(sumField('oc'))) +
      kpiCard('Combined Overdue', fmtLakh(sumField('over')), 'r') +
      kpiCard('Combined 90d Closing', fmtLakh(totalClosing), totalClosing < 0 ? 'r' : 'e') +
      '</div>' +
      '<div class="card">' +
      '<h3>Ranked Comparison (Analytical Health Score Estimate)</h3>' +
      '<div class="w"><table>' +
      '<thead><tr><th>Rank</th><th>Company</th><th class="num-col">Records</th><th class="num-col">Health Score</th><th>Status</th><th class="num-col">Overdue</th><th class="num-col">Avg Delay</th><th class="num-col">Closing (90d)</th><th class="num-col">Warnings</th></tr></thead>' +
      '<tbody>' +
      ready
        .map(
          (r, i) =>
            '<tr>' +
            '<td class="num-col" style="text-align:left">' + (i + 1) + '</td>' +
            '<td>' + esc(r.c.name) + '</td>' +
            '<td class="num-col">' + r.a.n + '</td>' +
            '<td class="num-col">' + r.a.hs + '</td>' +
            '<td class="st ' + statusTone(r.base.st) + '">' + r.base.st + '</td>' +
            '<td class="num-col">' + fmtLakh(r.a.over) + ' (' + overdueShare(r) + '%)</td>' +
            '<td class="num-col">' + r.a.avg.toFixed(0) + ' d</td>' +
            '<td class="num-col ' + (closingOf(r) < 0 ? 'r' : 'e') + '">' + fmtLakh(closingOf(r)) + '</td>' +
            '<td class="num-col">' + r.a.W.length + '</td>' +
            '</tr>'
        )
        .join('') +
      '</tbody></table></div>' +
      '<p class="mu mt-sm">Health score is a prototype analytical estimate, not a credit score.</p>' +
      '</div>' +
      '<div class="card">' +
      '<h3>Health Score &amp; Overdue Share</h3>' +
      ready
        .map(
          (r) =>
            '<div class="bar-row">' +
            '<span class="bar-label">' + esc(r.c.name) + '</span>' +
            '<div class="bar-track"><div class="bar" style="width:' + Math.max(2, r.a.hs) + '%"></div></div>' +
            '<span class="bar-val">' + r.a.hs + ' / 100</span>' +
            '</div>'
        )
        .join('') +
      '<div class="section-divider">' +
      ready
        .map(
          (r) =>
            '<div class="bar-row">' +
            '<span class="bar-label">' + esc(r.c.name) + '</span>' +
            '<div class="bar-track"><div class="bar bar-rd" style="width:' + Math.max(2, overdueShare(r)) + '%"></div></div>' +
            '<span class="bar-val">' + overdueShare(r) + '% overdue</span>' +
            '</div>'
        )
        .join('') +
      '</div></div>' +
      (pending.length
        ? '<div class="card"><h3>Not Compared Yet</h3>' +
          pending
            .map(
              (r) =>
                '<p>' + esc(r.c.name) + ' has no dataset. ' +
                '<button type="button" class="s sm" onclick="switchCompany(\'' + esc(r.c.oid) + '\',\'data\')">Add Dataset</button></p>'
            )
            .join('') +
          '</div>'
        : '')
    );
  },

  chat() {
    return (
      '<h2>Local Finance Assistant</h2>' +
      '<p class="mu mb-md">Rule-based local Q&amp;A running entirely in your browser (no AI API, no external requests).</p>' +
      '<div class="card">' +
      '<div class="row mb-md">' +
      ASSISTANT_PROMPTS.map(
        (prompt) =>
          '<button type="button" class="s sm" data-assistant-q="' + esc(prompt) + '">' + esc(prompt) + '</button>'
      ).join('') +
      '</div>' +
      '<div class="chat-log">' +
      (S.chat.length
        ? S.chat.map(([role, text]) => '<div class="msg ' + role + '">' + esc(text) + '</div>').join('')
        : '<p class="mu">Pick a prompt above or type your own question about your current dataset.</p>') +
      '</div>' +
      '<div class="row mt-sm">' +
      '<input id="ci" style="flex:1;margin:0" placeholder="Ask about risk, cash gap, ageing, or forecast" onkeydown="if(event.key===\'Enter\')askAssistant()" />' +
      '<button type="button" onclick="askAssistant()">Ask</button>' +
      '</div></div>'
    );
  },

  sec() {
    const user = currentUser();
    const myEvents = DB.audit.filter((e) => e.u === user.id).length;
    return (
      '<h2>Security &amp; Privacy</h2>' +
      '<div class="grid">' +
      kpiCard('Session ID', S.ses.sid) +
      kpiCard('Role', user.role.toUpperCase()) +
      kpiCard('User ID', user.id) +
      kpiCard('Active Org', user.oid) +
      kpiCard('Last Login', fmtTime(user.last)) +
      kpiCard('Audit Events', String(myEvents)) +
      '</div>' +
      '<div class="card card-warn">' +
      '<h3>Security Event Simulation (Testing Only)</h3>' +
      '<p class="soft">Triggers a <strong>simulated</strong> security alert so you can test the owner popup and audit trail. Real intrusion detection requires a backend service.</p>' +
      '<button type="button" class="s" onclick="simulateSecurityEvent()">Simulate Unusual Activity (Test)</button>' +
      '</div>' +
      '<div class="card">' +
      '<h3>Honest Prototype Security Limits</h3>' +
      '<p class="soft">Passwords are stored as salted SHA-256 hashes in <code>localStorage</code> — never in plain text. However, browser storage is not a real database and cannot replace server-side authentication, bcrypt/Argon2, MFA, HTTPS, backend authorization, rate limiting, or true multi-tenant isolation.</p>' +
      '</div>'
    );
  },

  aud() {
    const user = currentUser();
    const events = DB.audit.filter((e) => e.u === user.id);
    return '<h2>My Audit Trail</h2>' + renderAuditTableCard(events);
  },

  /* Owner console pages (delegated to js/auth.js helpers) */
  ov() { return renderOwnerOverview(); },
  us() { return renderOwnerUsers(); },
  og() { return renderOwnerOrgs(); },
  se() { return renderOwnerSecurity(); },
  au() { return renderOwnerAudit(); }
};
