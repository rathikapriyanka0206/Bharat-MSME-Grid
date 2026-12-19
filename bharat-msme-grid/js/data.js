/*
 * File: js/data.js
 * Purpose: Synthetic demo dataset, CSV/TSV/XLSX parsing, flexible column
 *          auto-detection & preview mapping, strict duplicate detection,
 *          row-level validation, versioning, and soft-delete / recovery.
 */

'use strict';

/* ---------- Column definitions & alias matching ---------- */
const COLUMN_ALIASES = {
  id: ['invoiceid', 'transactionid', 'txnid', 'invoiceno', 'invoicenumber', 'referenceno', 'reference', 'voucherno', 'id'],
  c: ['clientname', 'customername', 'customer', 'client', 'partyname', 'party', 'account', 'customerid', 'buyer'],
  supplier: ['suppliername', 'supplier', 'vendorname', 'vendor', 'payee'],
  invoiceDate: ['invoicedate', 'billdate', 'issuedate', 'txndate', 'transactiondate'],
  dueDate: ['duedate', 'due', 'maturitydate', 'paymentdue', 'date'],
  a: ['invoiceamount', 'amount', 'transactionamount', 'expenseamount', 'revenue', 'expense', 'value', 'total', 'cost', 'payment', 'debit', 'outstanding', 'balance'],
  p: ['paiddate', 'paymentdate', 'datepaid', 'receiveddate', 'settlementdate'],
  ty: ['type', 'transactiontype', 'category', 'kind'],
  st: ['status', 'paymentstatus'],
  ds: ['description', 'narration', 'remarks', 'details', 'notes']
};

const FIELD_META = [
  { key: 'id', label: 'Invoice / Transaction ID', required: false, note: 'Optional reference ID' },
  { key: 'c', label: 'Client / Customer Name', required: true, note: 'Required (or map Supplier)' },
  { key: 'supplier', label: 'Supplier / Vendor Name', required: false, note: 'Optional (separate payables)' },
  { key: 'invoiceDate', label: 'Invoice Date', required: false, note: 'Optional (fallback if no Due Date)' },
  { key: 'dueDate', label: 'Due Date / Date', required: true, note: 'Required (or map Invoice Date)' },
  { key: 'a', label: 'Invoice / Transaction Amount', required: true, note: 'Required (must be > 0)' },
  { key: 'p', label: 'Paid Date', required: false, note: 'Optional (marks record paid)' },
  { key: 'ty', label: 'Type', required: false, note: 'Optional (invoice / supplier / expense)' },
  { key: 'st', label: 'Status', required: false, note: 'Optional (paid / unpaid / overdue)' },
  { key: 'ds', label: 'Description', required: false, note: 'Optional (used in duplicate check)' }
];

/* Keep digits so headers like Amount_30 and Amount_60 never collide */
function normalizeHeader(name) {
  return String(name || '')
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function autoMapColumns(cols) {
  const mapping = {};
  const used = new Set();

  for (const field in COLUMN_ALIASES) {
    for (const alias of COLUMN_ALIASES[field]) {
      const match = cols.find((col) => normalizeHeader(col) === alias && !used.has(col));
      if (match) {
        mapping[field] = match;
        used.add(match);
        break;
      }
    }
  }
  return mapping;
}

/* ---------- Synthetic demo dataset (no real people or real companies) ---------- */
function generateDemoTransactions() {
  const now = Date.now();
  const tx = [];
  let seq = 1;

  // 90 synthetic customer invoices across 14 fictional customers
  for (let i = 0; i < 90; i++) {
    const isSlowPayer = i % 14 < 4;
    const dueDaysOffset = (i * 1.65) - 10; // deterministic spread from -10 to ~138 days ago
    const due = now - dueDaysOffset * MS_PER_DAY;
    const invoiceDate = due - 30 * MS_PER_DAY;
    const delayDays = isSlowPayer ? 42 + (i % 5) * 14 : (i % 12);
    const paidCandidate = due + delayDays * MS_PER_DAY;
    const isPaid = isSlowPayer ? i % 3 === 0 && paidCandidate < now : i % 5 !== 0 && paidCandidate < now;
    const amount = 35000 + ((i * 17300) % 210000);

    tx.push({
      id: 'INV-' + String(seq++).padStart(4, '0'),
      c: 'Demo Customer ' + String((i % 14) + 1).padStart(2, '0'),
      ty: 'invoice',
      a: Math.round(amount / 100) * 100,
      invDate: invoiceDate,
      d: due,
      p: isPaid ? paidCandidate : 0,
      ds: 'Synthetic B2B invoice #' + (i + 1),
      x: {}
    });
  }

  // 20 synthetic supplier payables across 4 fictional suppliers
  for (let i = 0; i < 20; i++) {
    const due = now + (i * 5.5 - 55) * MS_PER_DAY;
    tx.push({
      id: 'SUP-' + String(seq++).padStart(4, '0'),
      c: 'Demo Supplier ' + ((i % 4) + 1),
      ty: 'supplier',
      a: 85000 + ((i * 19000) % 120000),
      invDate: due - 25 * MS_PER_DAY,
      d: due,
      p: due < now - 18 * MS_PER_DAY ? due : 0,
      ds: 'Synthetic raw material payable',
      x: {}
    });
  }

  // 12 synthetic operating expenses
  for (let i = 0; i < 12; i++) {
    const due = now + (i * 10 - 50) * MS_PER_DAY;
    tx.push({
      id: 'EXP-' + String(seq++).padStart(4, '0'),
      c: 'Operations (Synthetic)',
      ty: 'expense',
      a: 90000,
      invDate: due,
      d: due,
      p: due < now - MS_PER_DAY ? due : 0,
      ds: 'Synthetic monthly operating cost',
      x: {}
    });
  }

  return tx;
}

function createOrgStore(oid, sourceLabel) {
  return {
    id: oid,
    src: sourceLabel || 'USER-PROVIDED DATA',
    open: 500000, // Opening cash assumption (INR 5.0 L)
    asm: 0,       // Optional user-entered monthly cost assumption
    tx: [],
    v: [],
    up: [],
    q: null
  };
}

function loadDemoIntoOrg(org) {
  const tx = generateDemoTransactions();
  org.src = 'SYNTHETIC DEMO DATA';
  org.tx = tx;
  org.v.forEach((v) => {
    if (v.st === 'Active') v.st = 'Superseded';
  });
  org.v.push({
    n: org.v.length + 1,
    at: Date.now(),
    rec: tx.length,
    add: tx.length,
    dup: 0,
    rejected: 0,
    st: 'Active',
    file: 'synthetic_demo'
  });
  org.up.push({ file: 'synthetic_demo', rec: tx.length, at: Date.now() });
  org.q = {
    file: 'synthetic_demo',
    rec: tx.length,
    valid: tx.length,
    dup: 0,
    miss: 0,
    date: 0,
    amt: 0,
    st: 0,
    newC: new Set(tx.map((item) => item.c)).size,
    exC: 0,
    rej: []
  };
}

function loadDemoButtonAction() {
  const org = currentOrg();
  if (!org) return;
  loadDemoIntoOrg(org);
  logEvent('DATASET_UPDATED', 'Loaded synthetic demo data (+' + org.tx.length + ' records)');
  toast('Synthetic demo data loaded.');
  render();
}

/* ---------- Date & CSV parsing helpers ---------- */
function parseDateSmart(raw) {
  if (raw === null || raw === undefined) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return Date.UTC(raw.getFullYear(), raw.getMonth(), raw.getDate());
  }

  const text = String(raw).trim();
  if (!text) return null;

  // ISO format: YYYY-MM-DD (or YYYY/MM/DD)
  const iso = text.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day) {
      return dt.getTime();
    }
    return null;
  }

  // Indian / DMY format: DD/MM/YYYY or DD-MM-YYYY
  const dmy = text.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmy) {
    const first = Number(dmy[1]);
    const second = Number(dmy[2]);
    const year = Number(dmy[3]);
    // Prefer DD/MM/YYYY unless second segment clearly exceeds 12 (MM/DD/YYYY)
    const day = second > 12 ? second : first;
    const month = second > 12 ? first : second;
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day) {
      return dt.getTime();
    }
    return null;
  }

  // Named months like "15 Mar 2026" or "March 15, 2026"
  if (/[a-zA-Z]{3}/.test(text)) {
    const parsed = Date.parse(text);
    if (!Number.isNaN(parsed)) {
      const dt = new Date(parsed);
      return Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate());
    }
  }

  return null;
}

function dateKeyUTC(timestamp) {
  const dt = new Date(timestamp);
  return (
    dt.getUTCFullYear() +
    '-' +
    String(dt.getUTCMonth() + 1).padStart(2, '0') +
    '-' +
    String(dt.getUTCDate()).padStart(2, '0')
  );
}

function detectDelimiter(text) {
  // Inspect only the first non-empty line outside quotes
  const firstLine = text.replace(/^\uFEFF/, '').split(/\r?\n/).find((line) => line.trim().length > 0) || '';
  let tabs = 0;
  let commas = 0;
  let inQuotes = false;
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === '\t') tabs++;
    else if (!inQuotes && ch === ',') commas++;
  }
  return tabs > commas ? '\t' : ',';
}

function parseDelimited(rawText, delimiter) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const delim = delimiter || detectDelimiter(text);
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  if (!rows.length) {
    throw new Error('no readable headers were found');
  }

  const headers = rows.shift().map((h) => h.replace(/^\uFEFF/, '').trim());
  if (!headers.some((h) => h.length > 0)) {
    throw new Error('header row is empty');
  }

  const dataRows = rows.filter((cells) => cells.some((val) => String(val).trim() !== ''));
  return dataRows.map((cells) => {
    const obj = {};
    headers.forEach((header, idx) => {
      if (header) obj[header] = String(cells[idx] ?? '').trim();
    });
    return obj;
  });
}

/* ---------- Duplicate fingerprint (exact required rule) ---------- */
function recordFingerprint(customer, dateMs, amount, type, description) {
  return [
    String(customer || '').trim().toLowerCase(),
    dateKeyUTC(dateMs),
    (Number(amount) || 0).toFixed(2),
    String(type || '').trim().toLowerCase(),
    String(description || '').trim().toLowerCase()
  ].join('|');
}

/* ---------- Row validation & import processor ---------- */
function processRows(rows, baseOrg, mapping) {
  if (!rows.length) {
    throw new Error('the file has no data rows');
  }

  const cols = Object.keys(rows[0]);
  const usedCols = new Set(Object.values(mapping).filter(Boolean));
  const seenFingerprints = new Set(
    (baseOrg.tx || []).map((t) => recordFingerprint(t.c, t.d, t.a, t.ty, t.ds || ''))
  );
  const knownParties = new Set((baseOrg.tx || []).map((t) => t.c));
  const newParties = new Set();
  const existingParties = new Set();
  const validRecords = [];

  const quality = {
    file: '',
    rec: rows.length,
    valid: 0,
    dup: 0,
    valErrors: 0,
    miss: 0,
    date: 0,
    amt: 0,
    st: 0,
    newC: 0,
    exC: 0,
    rej: []
  };

  const allowedStatuses = ['paid', 'unpaid', 'pending', 'overdue', 'partial', 'open'];

  rows.forEach((row, index) => {
    const rowNum = index + 2; // 1-indexed including header row
    const get = (field) => (mapping[field] ? String(row[mapping[field]] ?? '').trim() : '');

    const rawId = get('id');
    const rawClient = get('c');
    const rawSupplier = get('supplier');
    const rawType = get('ty');
    const rawAmount = get('a');
    const rawDue = get('dueDate');
    const rawInvDate = get('invoiceDate');
    const rawPaid = get('p');
    const rawStatus = normalizeHeader(get('st'));
    const rawDesc = get('ds');

    const reject = (kind, reason) => {
      quality.rej.push({
        row: rowNum,
        id: rawId || '-',
        kind,
        why: reason
      });
    };

    // Determine party name and default transaction type
    const hasClient = rawClient.length > 0;
    const hasSupplier = rawSupplier.length > 0;
    const party = hasClient ? rawClient : rawSupplier;

    if (!party) {
      quality.miss++;
      quality.valErrors++;
      return reject('Validation', 'Missing customer / party name');
    }

    const amount = parseFloat(rawAmount.replace(/[₹$,\s]/g, ''));
    if (Number.isNaN(amount) || amount <= 0) {
      quality.amt++;
      quality.valErrors++;
      return reject('Validation', 'Amount must be greater than zero (got "' + (rawAmount || 'empty') + '")');
    }

    const dueMs = rawDue ? parseDateSmart(rawDue) : null;
    const invMs = rawInvDate ? parseDateSmart(rawInvDate) : null;

    if ((rawDue && dueMs === null) || (!rawDue && rawInvDate && invMs === null)) {
      quality.date++;
      quality.valErrors++;
      return reject('Validation', 'Invalid date value ("' + (rawDue || rawInvDate) + '")');
    }

    const effectiveDate = dueMs !== null ? dueMs : invMs;
    if (effectiveDate === null) {
      quality.date++;
      quality.valErrors++;
      return reject('Validation', 'Missing due date / invoice date');
    }

    let paidMs = 0;
    if (rawPaid) {
      const parsedPaid = parseDateSmart(rawPaid);
      if (parsedPaid !== null) {
        paidMs = parsedPaid;
      }
    } else if (rawStatus === 'paid') {
      paidMs = effectiveDate;
    }

    let type = 'invoice';
    if (rawType) {
      if (/sup|vendor|payable/i.test(rawType)) type = 'supplier';
      else if (/exp|opex|cost|debit|rent|salary/i.test(rawType)) type = 'expense';
      else type = 'invoice';
    } else if (!hasClient && hasSupplier) {
      type = 'supplier';
    } else if (/expense|cost|debit/.test(normalizeHeader(mapping.a || ''))) {
      type = 'expense';
    } else if (/vendor|supplier/.test(normalizeHeader(mapping.c || ''))) {
      type = 'supplier';
    }

    if (rawStatus && !allowedStatuses.includes(rawStatus)) {
      quality.st++;
    }

    const fp = recordFingerprint(party, effectiveDate, amount, type, rawDesc);
    if (seenFingerprints.has(fp)) {
      quality.dup++;
      return reject('Duplicate', 'Matches existing customer, date, amount, type, and description');
    }

    seenFingerprints.add(fp);

    // Keep any unmapped columns alongside each record
    const extra = {};
    cols.forEach((col) => {
      if (!usedCols.has(col) && row[col] !== '') {
        extra[col] = row[col];
      }
    });

    const recordId = rawId || 'IMP-' + makeId('', 5);
    validRecords.push({
      id: recordId,
      c: party,
      ty: type,
      a: amount,
      invDate: invMs !== null ? invMs : effectiveDate,
      d: effectiveDate,
      p: paidMs,
      ds: rawDesc,
      x: extra
    });

    if (knownParties.has(party)) existingParties.add(party);
    else newParties.add(party);
  });

  quality.valid = validRecords.length;
  quality.newC = newParties.size;
  quality.exC = existingParties.size;

  return { ok: validRecords, q: quality };
}

/* ---------- Upload, Paste, Mapping Preview & Manual Entry UI ---------- */
function triggerFileUpload(mode) {
  S.mode = mode || 'add';
  let input = $('#fi');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'fi';
    input.accept = '.csv,.tsv,.txt,.xlsx,.xls';
    input.style.display = 'none';
    input.onchange = () => handleUploadedFile(input.files[0]);
    document.body.appendChild(input);
  }
  input.value = '';
  input.click();
}

async function handleUploadedFile(file) {
  if (!file) return;
  if (!$('#ul')) {
    go('data');
    await new Promise((r) => setTimeout(r, 30));
  }

  logEvent('UPLOAD_STARTED', file.name);

  try {
    let rows;
    if (/\.xlsx?$/i.test(file.name)) {
      if (!window.XLSX) {
        throw new Error('the XLSX library could not load (check internet connection or upload a CSV file)');
      }
      const buffer = await file.arrayBuffer();
      const workbook = window.XLSX.read(buffer, { cellDates: true });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      rows = window.XLSX.utils.sheet_to_json(firstSheet, {
        raw: false,
        dateNF: 'yyyy-mm-dd',
        defval: ''
      });
    } else if (/\.(csv|tsv|txt)$/i.test(file.name)) {
      const text = await file.text();
      rows = parseDelimited(text, /\.tsv$/i.test(file.name) ? '\t' : null);
    } else {
      throw new Error('this file type is not supported (use CSV, TSV, TXT, XLS, or XLSX)');
    }

    showColumnMapping(rows, file.name);
  } catch (err) {
    showUploadError(err);
  }
}

function showUploadError(err) {
  const message = String((err && err.message) || err).replace(/^Error:\s*/i, '');
  const container = $('#ul');
  if (container) {
    container.innerHTML =
      '<div class="notice notice-danger mt-md">' +
      '<strong>Unable to import data:</strong> ' + esc(message) + '.' +
      '</div>';
  }
  logEvent('UPLOAD_COMPLETED', 'FAILED: ' + message);

  DB.fails.upload = (DB.fails.upload || 0) + 1;
  saveDb();
  if (DB.fails.upload >= 3) {
    recordSecurityEvent(currentUser(), 'Repeated failed upload attempts (3 consecutive errors)');
    DB.fails.upload = 0;
    saveDb();
  }
}

function showColumnMapping(rows, fileName) {
  if (!rows.length || !Object.keys(rows[0]).some((k) => k.trim().length > 0)) {
    throw new Error('no readable headers or data rows were found');
  }

  const cols = Object.keys(rows[0]);
  const sig = cols.map(normalizeHeader).join('|');
  const saved = DB.maps && DB.maps[sig];
  const savedValid = saved && Object.values(saved).every((col) => !col || cols.includes(col));
  const mapping = savedValid ? saved : autoMapColumns(cols);

  S.rows = rows;
  S.fname = fileName;
  S.sig = sig;

  const used = Object.values(mapping).filter(Boolean);
  const extraCols = cols.filter((c) => !used.includes(c));
  const previewRows = rows.slice(0, 5);

  const mappingTableRows = FIELD_META.map((field) => {
    const selected = mapping[field.key] || '';
    const statusText = selected
      ? '<span class="st e">Mapped</span>'
      : field.required
        ? '<span class="st r">Required</span>'
        : '<span class="mu">Optional</span>';
    return (
      '<tr>' +
      '<td><strong>' + esc(field.label) + '</strong><br><span class="mu">' + esc(field.note) + '</span></td>' +
      '<td><select id="mp_' + field.key + '" aria-label="' + esc(field.label) + '">' +
      '<option value="">-- not mapped --</option>' +
      cols
        .map(
          (col) =>
            '<option value="' + esc(col) + '" ' + (selected === col ? 'selected' : '') + '>' +
            esc(col) +
            '</option>'
        )
        .join('') +
      '</select></td>' +
      '<td>' + statusText + '</td>' +
      '</tr>'
    );
  }).join('');

  const previewTableHtml =
    '<table>' +
    '<thead><tr>' + cols.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead>' +
    '<tbody>' +
    previewRows
      .map((r) => '<tr>' + cols.map((c) => '<td>' + esc(r[c]) + '</td>').join('') + '</tr>')
      .join('') +
    '</tbody></table>';

  const container = $('#ul');
  if (!container) return;

  container.innerHTML =
    '<div class="section-divider">' +
    '<h3>Column Mapping: ' + esc(fileName) + '</h3>' +
    '<p class="mu">' +
    rows.length + ' data rows · ' + cols.length + ' columns · ' +
    (savedValid ? 'saved mapping restored' : 'auto-detected headers') +
    '. Adjust any dropdown before confirming.</p>' +
    '<div id="map-error"></div>' +
    '<div class="w mt-sm">' +
    '<table>' +
    '<thead><tr><th>App Field</th><th>File Column</th><th>Status</th></tr></thead>' +
    '<tbody>' + mappingTableRows + '</tbody>' +
    '</table>' +
    '</div>' +
    '<h4 class="mt-md">Preview of first ' + previewRows.length + ' rows</h4>' +
    '<div class="w">' + previewTableHtml + '</div>' +
    '<p class="mu mt-sm">Unmapped columns kept with each record: ' +
    (extraCols.length ? extraCols.map(esc).join(', ') : 'none') +
    '</p>' +
    '<div class="row mt-md">' +
    '<button type="button" class="ok" onclick="confirmColumnMapping()">Confirm Mapping &amp; Validate</button>' +
    '<button type="button" class="s" onclick="cancelMapping()">Cancel</button>' +
    '</div></div>';
}

function cancelMapping() {
  S.rows = null;
  S.pend = null;
  const container = $('#ul');
  if (container) container.innerHTML = '';
}

function confirmColumnMapping() {
  const errBox = $('#map-error');
  const setErr = (msg) => {
    if (errBox) {
      errBox.innerHTML = '<div class="notice notice-danger">' + esc(msg) + '</div>';
    }
    logEvent('UPLOAD_COMPLETED', 'REJECTED_MAPPING: ' + msg);
  };

  try {
    const mapping = {};
    FIELD_META.forEach((field) => {
      const el = $('#mp_' + field.key);
      if (el && el.value) mapping[field.key] = el.value;
    });

    // Reject if required fields are unmapped
    const missingReq = [];
    if (!mapping.a) missingReq.push('Invoice / Transaction Amount');
    if (!mapping.c && !mapping.supplier) missingReq.push('Client / Customer Name (or Supplier)');
    if (!mapping.dueDate && !mapping.invoiceDate) missingReq.push('Due Date (or Invoice Date)');

    if (missingReq.length) {
      return setErr(
        'Import blocked — please map required field(s): ' + missingReq.join(', ') + '.'
      );
    }

    // Prevent mapping one file column to multiple app fields
    const chosen = Object.values(mapping);
    if (new Set(chosen).size < chosen.length) {
      return setErr('Import blocked — the same file column cannot be mapped to more than one field.');
    }

    DB.maps[S.sig] = mapping;
    saveDb();

    const org = currentOrg();
    const base = S.mode === 'replace' ? { tx: [] } : org;
    const result = processRows(S.rows, base, mapping);
    result.q.file = S.fname;
    S.pend = { result, file: S.fname, mode: S.mode };

    const q = result.q;
    const existingCount = base.tx.length;

    $('#ul').innerHTML =
      '<div class="section-divider">' +
      '<h3>Validation Summary: ' + esc(S.fname) + '</h3>' +
      '<p class="num">' +
      'Existing: <strong>' + existingCount + '</strong> · ' +
      'Received: <strong>' + q.rec + '</strong> · ' +
      'Valid new: <strong class="e">' + q.valid + '</strong> · ' +
      'Duplicates skipped: <strong class="y">' + q.dup + '</strong> · ' +
      'Validation errors: <strong class="' + (q.valErrors ? 'r' : 'e') + '">' + q.valErrors + '</strong> · ' +
      'New parties: <strong>' + q.newC + '</strong>' +
      '</p>' +
      (q.rej.length
        ? '<p><button type="button" class="s sm" onclick="openIssuesModal(S.pend.result.q)">Inspect ' +
          q.rej.length + ' skipped/rejected rows</button></p>'
        : '') +
      '<p>Resulting dataset size: <strong class="num">' + (existingCount + q.valid) + '</strong> records.</p>' +
      '<div class="row mt-md">' +
      '<button type="button" class="ok" onclick="commitPendingImport()" ' + (q.valid ? '' : 'disabled') + '>' +
      (S.mode === 'replace' ? 'Replace Dataset with ' : 'Add ') + q.valid + ' Record' + (q.valid === 1 ? '' : 's') +
      '</button>' +
      '<button type="button" class="s" onclick="cancelMapping()">Cancel</button>' +
      '</div></div>';

    logEvent('UPLOAD_COMPLETED', q.rec + ' rows validated (' + q.valid + ' valid, ' + q.dup + ' dup, ' + q.valErrors + ' invalid)');
    if (q.dup > 0) logEvent('DUPLICATE_DETECTED', q.dup + ' duplicate rows skipped');
    if (q.valErrors > 0) logEvent('DATA_CLEANED', q.valErrors + ' invalid rows rejected');
    if (q.rec > 5 && q.dup > q.rec / 2) {
      recordSecurityEvent(currentUser(), 'High duplicate ratio in upload (' + q.dup + ' of ' + q.rec + ' rows)');
    }
    DB.fails.upload = 0;
    saveDb();
  } catch (err) {
    showUploadError(err);
  }
}

function commitPendingImport() {
  const pending = S.pend;
  const org = currentOrg();
  if (!pending || !org) return;

  const q = pending.result.q;
  const nextTx = pending.mode === 'replace' ? pending.result.ok : org.tx.concat(pending.result.ok);

  org.src = 'USER-PROVIDED DATA';
  org.v.forEach((v) => {
    if (v.st === 'Active') v.st = 'Superseded';
  });
  org.tx = nextTx;
  org.v.push({
    n: org.v.length + 1,
    at: Date.now(),
    rec: nextTx.length,
    add: q.valid,
    dup: q.dup,
    rejected: q.valErrors,
    st: 'Active',
    file: pending.file
  });
  org.up.push({ file: pending.file, rec: q.rec, at: Date.now() });
  org.q = q;
  S.pend = null;
  S.rows = null;

  logEvent(
    'DATASET_UPDATED',
    pending.mode === 'replace'
      ? 'Replaced with ' + q.valid + ' records from ' + pending.file
      : '+' + q.valid + ' records added from ' + pending.file + ' (' + q.dup + ' duplicates skipped)'
  );
  toast('Import complete: ' + q.valid + ' added, ' + q.dup + ' duplicates skipped.');
  render();
}

/* ---------- Paste data modal ---------- */
function openPasteModal() {
  openModal(
    '<h3>Paste Spreadsheet or CSV Data</h3>' +
    '<p class="mu">Paste tab-separated rows copied from Excel/Sheets or comma-separated CSV text. The first row must contain column headers.</p>' +
    '<label>Raw data' +
    '<textarea id="paste-box" placeholder="Invoice_ID,Client Name,Invoice Date,Due Date,Invoice Amount,Paid Date,Status,Description"></textarea>' +
    '</label>' +
    '<div class="row mt-md">' +
    '<button type="button" class="ok" onclick="processPastedData()">Preview &amp; Map Columns</button>' +
    '</div>'
  );
}

async function processPastedData() {
  const el = $('#paste-box');
  const raw = el ? el.value.trim() : '';
  if (!raw) return toast('Paste spreadsheet or CSV rows first.');
  closeModal();
  S.mode = 'add';
  if (!$('#ul')) {
    go('data');
    await new Promise((r) => setTimeout(r, 30));
  }
  logEvent('UPLOAD_STARTED', 'pasted_data');
  try {
    const rows = parseDelimited(raw, null);
    showColumnMapping(rows, 'pasted_data');
  } catch (err) {
    showUploadError(err);
  }
}

/* ---------- Manual single-transaction entry ---------- */
function openManualEntryModal() {
  openModal(
    '<h3>Add Single Transaction</h3>' +
    '<p class="mu">Enter one receivable invoice, supplier payable, or operating expense. Duplicate entries matching customer, date, amount, type, and description are rejected.</p>' +
    '<div id="manual-err"></div>' +
    '<div class="grid-2">' +
    '<label>Customer / Supplier / Party *<input id="ma_c" type="text" placeholder="e.g. Shakti Components Pvt Ltd" /></label>' +
    '<label>Transaction Type *<select id="ma_ty">' +
    '<option value="invoice">Invoice (receivable)</option>' +
    '<option value="supplier">Supplier payable</option>' +
    '<option value="expense">Operating expense</option>' +
    '</select></label>' +
    '<label>Due / Transaction Date *<input id="ma_d" type="date" /></label>' +
    '<label>Amount (INR) *<input id="ma_a" type="number" min="0.01" step="0.01" placeholder="e.g. 45000" /></label>' +
    '<label>Status<select id="ma_st" onchange="toggleManualPaidDate()">' +
    '<option value="unpaid">Unpaid</option>' +
    '<option value="paid">Paid</option>' +
    '</select></label>' +
    '<label>Paid Date (optional)<input id="ma_p" type="date" /></label>' +
    '</div>' +
    '<label>Description (optional)<input id="ma_ds" type="text" placeholder="e.g. Monthly component supply" /></label>' +
    '<div class="row mt-md">' +
    '<button type="button" class="ok" onclick="saveManualTransaction()">Save Transaction</button>' +
    '</div>'
  );
}

function toggleManualPaidDate() {
  const st = $('#ma_st');
  const p = $('#ma_p');
  const d = $('#ma_d');
  if (st && p && d && st.value === 'paid' && !p.value && d.value) {
    p.value = d.value;
  }
}

function saveManualTransaction() {
  const org = currentOrg();
  if (!org) return;
  const val = (id) => ($('#' + id) ? $('#' + id).value.trim() : '');
  const showErr = (msg) => {
    const box = $('#manual-err');
    if (box) box.innerHTML = '<div class="notice notice-danger">' + esc(msg) + '</div>';
  };

  const customer = val('ma_c');
  const type = val('ma_ty') || 'invoice';
  const rawDate = val('ma_d');
  const rawAmount = val('ma_a');
  const status = val('ma_st');
  const rawPaid = val('ma_p');
  const desc = val('ma_ds');

  if (!customer) return showErr('Customer / party name is required.');
  const amount = parseFloat(rawAmount);
  if (Number.isNaN(amount) || amount <= 0) return showErr('Amount must be greater than zero.');
  const dateMs = parseDateSmart(rawDate);
  if (dateMs === null) return showErr('Please enter a valid date.');

  let paidMs = 0;
  if (rawPaid) {
    const parsedPaid = parseDateSmart(rawPaid);
    if (parsedPaid === null) return showErr('Paid date is invalid.');
    paidMs = parsedPaid;
  } else if (status === 'paid') {
    paidMs = dateMs;
  }

  const fp = recordFingerprint(customer, dateMs, amount, type, desc);
  const isDup = org.tx.some((t) => recordFingerprint(t.c, t.d, t.a, t.ty, t.ds || '') === fp);
  if (isDup) {
    return showErr('Duplicate record — matches an existing transaction (customer, date, amount, type, description).');
  }

  org.src = 'USER-PROVIDED DATA';
  org.tx.push({
    id: 'MAN-' + makeId('', 5),
    c: customer,
    ty: type,
    a: amount,
    invDate: dateMs,
    d: dateMs,
    p: paidMs,
    ds: desc,
    x: {}
  });
  org.v.forEach((v) => {
    if (v.st === 'Active') v.st = 'Superseded';
  });
  org.v.push({
    n: org.v.length + 1,
    at: Date.now(),
    rec: org.tx.length,
    add: 1,
    dup: 0,
    rejected: 0,
    st: 'Active',
    file: 'manual_entry'
  });
  org.up.push({ file: 'manual_entry', rec: 1, at: Date.now() });

  logEvent('DATASET_UPDATED', '+1 manual entry (' + type + ') for ' + customer);
  closeModal();
  toast('Transaction added and analytics updated.');
  render();
}

/* ---------- Data Quality Issues & Version modals ---------- */
function openIssuesModal(qualityObj) {
  const q = qualityObj || (currentOrg() && currentOrg().q);
  if (!q) return;
  S.issueFilter = 'all';
  window._lastIssuesQ = q;
  renderIssuesModal();
}

function setIssueFilter(filter) {
  S.issueFilter = filter;
  renderIssuesModal();
}

function renderIssuesModal() {
  const q = window._lastIssuesQ;
  if (!q) return;
  const all = q.rej || [];
  const list =
    S.issueFilter === 'all'
      ? all
      : all.filter((item) => item.kind.toLowerCase() === S.issueFilter);

  openModal(
    '<h3>Data Quality Issues (' + esc(q.file || 'Upload') + ')</h3>' +
    '<div class="tabs">' +
    '<button type="button" class="sm tab-btn ' + (S.issueFilter === 'all' ? 'active' : '') + '" onclick="setIssueFilter(\'all\')">All (' + all.length + ')</button>' +
    '<button type="button" class="sm tab-btn ' + (S.issueFilter === 'validation' ? 'active' : '') + '" onclick="setIssueFilter(\'validation\')">Validation (' + q.valErrors + ')</button>' +
    '<button type="button" class="sm tab-btn ' + (S.issueFilter === 'duplicate' ? 'active' : '') + '" onclick="setIssueFilter(\'duplicate\')">Duplicates (' + q.dup + ')</button>' +
    '</div>' +
    '<div class="w">' +
    '<table>' +
    '<thead><tr><th>Row</th><th>ID</th><th>Category</th><th>Reason</th></tr></thead>' +
    '<tbody>' +
    (list.length
      ? list
          .map(
            (item) =>
              '<tr>' +
              '<td class="num-col" style="text-align:left">' + esc(item.row) + '</td>' +
              '<td>' + esc(item.id) + '</td>' +
              '<td class="' + (item.kind === 'Duplicate' ? 'y' : 'r') + '"><strong>' + esc(item.kind) + '</strong></td>' +
              '<td>' + esc(item.why) + '</td>' +
              '</tr>'
          )
          .join('')
      : '<tr><td colspan="4" class="mu">No issues in this category.</td></tr>') +
    '</tbody></table></div>'
  );
}

function openVersionModal(index) {
  const org = currentOrg();
  const v = org && org.v[index];
  if (!v) return;
  openModal(
    '<h3>Dataset Version V' + esc(v.n) + '</h3>' +
    '<p><strong>Source:</strong> ' + esc(v.file) + '<br>' +
    '<strong>Date:</strong> ' + esc(fmtTime(v.at)) + '<br>' +
    '<strong>Total records:</strong> ' + esc(v.rec) + '<br>' +
    '<strong>Records added:</strong> ' + esc(v.add) + '<br>' +
    '<strong>Duplicates skipped:</strong> ' + esc(v.dup) + '<br>' +
    '<strong>Validation errors:</strong> ' + esc(v.rejected ?? 0) + '<br>' +
    '<strong>Status:</strong> ' + esc(v.st) + '</p>'
  );
}

/* ---------- Soft-delete & recover dataset (Feature 8) ---------- */
function getDeletedList(oid) {
  S.deleted[oid] = S.deleted[oid] || [];
  return S.deleted[oid];
}

function confirmDeleteDataset() {
  const org = currentOrg();
  if (!org || !org.tx.length) return toast('No active dataset to delete.');
  openModal(
    '<h3>Move Dataset to Recently Deleted?</h3>' +
    '<p>This clears the active workspace (' + org.tx.length + ' records) and places a recoverable snapshot in <strong>Recently Deleted</strong> for the current session.</p>' +
    '<div class="row mt-md">' +
    '<button type="button" class="d" onclick="deleteDatasetSoft()">Delete Dataset</button>' +
    '<button type="button" class="s" onclick="closeModal()">Cancel</button>' +
    '</div>',
    true
  );
}

function deleteDatasetSoft() {
  const org = currentOrg();
  if (!org) return;

  const snapshot = {
    snapId: makeId('DEL-'),
    deletedAt: Date.now(),
    recordCount: org.tx.length,
    src: org.src,
    open: org.open,
    asm: org.asm || 0,
    tx: JSON.parse(JSON.stringify(org.tx)),
    q: org.q ? JSON.parse(JSON.stringify(org.q)) : null,
    v: JSON.parse(JSON.stringify(org.v)),
    up: JSON.parse(JSON.stringify(org.up))
  };

  getDeletedList(org.id).unshift(snapshot);
  org.tx = [];
  org.q = null;
  org.v.forEach((v) => {
    v.st = 'Deleted';
  });

  logEvent('DATASET_DELETED', 'Moved ' + snapshot.recordCount + ' records to Recently Deleted');
  closeModal();
  toast('Dataset moved to Recently Deleted. You can restore it this session.');
  render();
}

function restoreDeletedDataset(snapId) {
  const org = currentOrg();
  if (!org) return;
  const list = getDeletedList(org.id);
  const idx = list.findIndex((item) => item.snapId === snapId);
  if (idx === -1) return toast('Snapshot is no longer available.');

  const snap = list.splice(idx, 1)[0];
  org.src = snap.src;
  org.open = snap.open;
  org.asm = snap.asm || 0;
  org.tx = snap.tx;
  org.q = snap.q;
  org.v = snap.v;
  org.up = snap.up;

  logEvent('DATASET_RESTORED', 'Restored ' + snap.recordCount + ' records from Recently Deleted');
  toast('Dataset restored (' + snap.recordCount + ' records).');
  render();
}

function discardDeletedDataset(snapId) {
  const org = currentOrg();
  if (!org) return;
  const list = getDeletedList(org.id);
  const idx = list.findIndex((item) => item.snapId === snapId);
  if (idx === -1) return;
  list.splice(idx, 1);
  toast('Deleted snapshot removed from session recovery list.');
  render();
}

/* ---------- Reset workspace to demo data ---------- */
function confirmResetWorkspace() {
  const user = currentUser();
  openModal(
    '<h3>Reset Workspace to Demo Data?</h3>' +
    '<p>This replaces the current dataset in <strong>' + esc(user.org || user.oid) + '</strong> with fresh synthetic demo records. Your other companies are unaffected.</p>' +
    '<div class="row mt-md">' +
    '<button type="button" class="ok" onclick="resetWorkspaceConfirmed()">Yes, Reset to Demo</button>' +
    '<button type="button" class="s" onclick="closeModal()">Cancel</button>' +
    '</div>',
    true
  );
}

function resetWorkspaceConfirmed() {
  const org = currentOrg();
  if (!org) return;
  org.v = [];
  org.up = [];
  org.open = 500000;
  org.asm = 0;
  loadDemoIntoOrg(org);
  logEvent('WORKSPACE_RESET', 'Reloaded synthetic demo dataset (' + org.tx.length + ' records)');
  closeModal();
  toast('Workspace reset to synthetic demo data.');
  render();
}
