/*
 * File: js/report.js
 * Purpose: Dedicated Financial Health Report page with close-to-dashboard
 *          navigation, plain-text download with blocked-download handling,
 *          reliable clipboard copy fallback, and printable layout support.
 */

'use strict';

function buildReportText() {
  const org = currentOrg();
  const user = currentUser();
  const a = analyzeOrg(org);
  const base = getBaselineScenario(a);
  const scen = evaluateScenario(a, S.sim);
  const recs = buildRecommendations(a);
  const latestVer = org.v[org.v.length - 1];

  return [
    '====================================================================',
    '  BHARAT MSME FINANCIAL EARLY-WARNING GRID  (PROTOTYPE REPORT)',
    '====================================================================',
    'Company:        ' + (user.org || '-'),
    'Workspace ID:   ' + user.oid + '   |   User ID: ' + user.id,
    'Data Source:    ' + org.src + (latestVer ? ' (' + latestVer.file + ', V' + latestVer.n + ')' : ''),
    'Records Used:   ' + a.n + ' transactions across ' + a.ci + ' parties',
    'Generated At:   ' + fmtTime(Date.now()),
    '--------------------------------------------------------------------',
    '',
    '1. EXECUTIVE SUMMARY',
    a.gap
      ? '   Cash-flow pressure detected. Lowest projected 90-day balance: ' + fmtLakh(a.low) +
        ' (shortfall of ' + fmtLakh(a.gap) + '). Primary driver: ' + a.dr[0][0] +
        ' (' + fmtLakh(a.dr[0][1]) + ').'
      : '   No 90-day cash gap projected under current assumptions. Lowest projected balance: ' +
        fmtLakh(a.low) + '. Largest driver: ' + a.dr[0][0] + ' (' + fmtLakh(a.dr[0][1]) + ').',
    '',
    '2. FINANCIAL POSITION & HEALTH ESTIMATE',
    '   Opening cash (ASSUMPTION):       ' + fmtLakh(a.open),
    '   Health Score (analytical est.):  ' + a.hs + ' / 100  (NOT a credit score)',
    '   Breakdown (0-20 each):           ' +
      Object.entries(a.hc).map(([k, v]) => k + ' ' + v.toFixed(1)).join(', '),
    '',
    '3. 90-DAY CASH-FLOW ESTIMATE (Rule-Based, NOT Guaranteed)',
    '   Expected 90d inflow:             ' + fmtLakh(a.inflow),
    '   Expected 90d outflow:            ' + fmtLakh(a.outf) +
      ' (Suppliers ' + fmtLakh(a.sup) + ', Opex ' + fmtLakh(a.opx) + ')',
    '   Projected closing (+30d / +60d / +90d): ' +
      fmtLakh(a.cl3[0]) + ' / ' + fmtLakh(a.cl3[1]) + ' / ' + fmtLakh(a.cl3[2]),
    '',
    '4. RECEIVABLES & AGEING',
    '   Total invoiced:                  ' + fmtLakh(a.tot),
    '   Paid / collected:                ' + fmtLakh(a.paid),
    '   Outstanding:                     ' + fmtLakh(a.oc),
    '   Overdue:                         ' + fmtLakh(a.over),
    '   Ageing (0-30 / 31-60 / 61-90 / 90+): ' + a.age.map(fmtLakh).join(' / '),
    '   Average / median delay:          ' + a.avg.toFixed(0) + ' d / ' + a.med.toFixed(0) + ' d',
    '   Delayed invoices:                ' + a.delayed,
    '   Repeat late customers (3+):      ' + a.repeatLateCount,
    '',
    '5. EARLY WARNINGS (' + a.W.length + ')',
    a.W.length
      ? a.W.map((w) => '   [' + w.risk + '] ' + w.reason + ' -> ' + w.action).join('\n')
      : '   None triggered.',
    '',
    '6. WHAT-IF SCENARIO COMPARISON',
    '   Baseline status:                 ' + base.st + ' (closing cash ' + fmtLakh(base.cl) + ')',
    '   Active sliders:                  Payment +' + S.sim.imp + '%, Supplier +' + S.sim.sup +
      '%, Opex +' + S.sim.opx + '%, Delay +' + S.sim.dly + ' d',
    '   Scenario status:                 ' + scen.st + ' (closing cash ' + fmtLakh(scen.cl) + ')',
    '   Reason:                          ' + scen.why.join('; '),
    '',
    '7. SUGGESTED ACTIONS',
    recs.length
      ? recs.map((r) => '   - ' + r[0] + ': ' + r[2]).join('\n')
      : '   - Continue monitoring collections and supplier due dates.',
    '',
    '8. DATA QUALITY',
    org.q
      ? '   Last import (' + org.q.file + '): Received ' + org.q.rec +
        ', Valid ' + org.q.valid + ', Duplicates skipped ' + org.q.dup +
        ', Validation errors ' + (org.q.valErrors ?? 0) + '.'
      : '   Manual/legacy records active (' + a.n + ' records).',
    '',
    '9. METHODOLOGY, HONESTY & PRIVACY NOTES',
    '   - This is a static browser-only student prototype (localStorage only).',
    '   - Browser storage is NOT a real database and NOT production security.',
    '   - The health score is an analytical estimate, NOT a credit score.',
    '   - Forecasts are rule-based estimates, NOT guaranteed predictions.',
    '   - Opening cash is an assumption unless manually entered by the user.',
    '   - No claim of certification, government approval, or partnerships.',
    '',
    '--------------------------------------------------------------------',
    'DISCLAIMER: This report output is not financial advice.',
    APP_CREDIT,
    '===================================================================='
  ].join('\n');
}

function renderReportPage() {
  const org = currentOrg();
  if (!org || !org.tx.length) {
    return '<h2>Financial Health Report</h2>' + renderEmptyDatasetCard();
  }

  const reportKey = org.id + ':' + org.v.length + ':' + org.tx.length;
  if (S.reportLoggedForVersion !== reportKey) {
    logEvent('REPORT_GENERATED', 'Financial Health Report opened (' + org.tx.length + ' records)');
    S.reportLoggedForVersion = reportKey;
  }

  const text = buildReportText();

  return (
    '<h2>Financial Health Report</h2>' +
    '<div class="notice no-print">' +
    '<strong>Prototype Report:</strong> Analytical estimate only — not a credit score, not a guaranteed prediction, and not financial advice.' +
    '</div>' +
    '<div class="card">' +
    '<div class="row row-between mb-md no-print">' +
    '<div class="row">' +
    '<button type="button" onclick="downloadReport()">Download Report (.txt)</button>' +
    '<button type="button" class="s" onclick="copyReport()">Copy Report</button>' +
    '<button type="button" class="s" onclick="window.print()">Print / Save PDF</button>' +
    '</div>' +
    '<button type="button" class="s" onclick="closeReportToDashboard()">Close Report</button>' +
    '</div>' +
    '<div id="report-status" class="no-print"></div>' +
    '<pre id="report-pre" class="report-doc">' + esc(text) + '</pre>' +
    '<p class="mu mt-md"><strong>Footer Disclaimer:</strong> Output is not financial advice. Opening cash is an assumption unless updated on the Cash &amp; Forecast page. Browser storage is not a real database.</p>' +
    '</div>'
  );
}

function closeReportToDashboard() {
  S.reportLoggedForVersion = '';
  toast('Report closed.');
  go('dash');
}

function showReportStatus(message, isError = false) {
  const box = $('#report-status');
  if (!box) return;
  box.innerHTML =
    '<div class="notice ' + (isError ? 'notice-danger' : 'notice-ok') + ' mb-md">' +
    esc(message) +
    '</div>';
}

function downloadReport() {
  const user = currentUser();
  const org = currentOrg();
  if (!user || !org || !org.tx.length) {
    return toast('Load a dataset before downloading a report.');
  }

  let objectUrl = null;
  try {
    const content = buildReportText();
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    objectUrl = URL.createObjectURL(blob);

    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = 'MSME_Health_Report_' + user.oid + '.txt';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);

    setTimeout(() => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    }, 1500);

    showReportStatus(
      'Download initiated. If your browser blocks file downloads, use the Copy Report button instead.'
    );
    toast('Report download started.');
  } catch (err) {
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    showReportStatus(
      'Your browser blocked the file download. Use the "Copy Report" button to copy the full text instead.',
      true
    );
    toast('Download blocked — use Copy Report instead.');
  }
}

function fallbackCopyText(text) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch (err) {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

function copyReport() {
  const org = currentOrg();
  if (!org || !org.tx.length) {
    return toast('Load a dataset before copying a report.');
  }
  const text = buildReportText();

  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        showReportStatus('Report copied to clipboard.');
        toast('Report copied.');
      })
      .catch(() => {
        if (fallbackCopyText(text)) {
          showReportStatus('Report copied to clipboard.');
          toast('Report copied.');
        } else {
          showReportStatus('Copy was blocked by the browser. Select the text below and press Ctrl+C / Cmd+C.', true);
          toast('Select report text manually to copy.');
        }
      });
  } else if (fallbackCopyText(text)) {
    showReportStatus('Report copied to clipboard.');
    toast('Report copied.');
  } else {
    showReportStatus('Copy is unavailable here. Select the report text below and press Ctrl+C / Cmd+C.', true);
    toast('Select report text manually to copy.');
  }
}
