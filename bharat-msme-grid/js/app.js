/*
 * File: js/app.js
 * Purpose: Core state, localStorage persistence, hashing helpers, navigation,
 *          modal/toast UI, mobile drawer handling, and main app bootstrap.
 */

'use strict';

/* ---------- DOM & formatting helpers ---------- */
const $ = (selector) => document.querySelector(selector);

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[ch]));
}

const MS_PER_DAY = 864e5;
const SESSION_TIMEOUT_MS = 10 * 60 * 1000;
const STORAGE_KEY = 'grid1';
const SESSION_KEY = 'grid1s';
const APP_CREDIT = 'Designed & Developed by Rathika Priyanka S A';

function fmtLakh(amount) {
  const value = Number(amount) || 0;
  return (value < 0 ? '-' : '') + '₹' + (Math.abs(value) / 1e5).toFixed(1) + ' L';
}

function fmtINR(amount) {
  const value = Math.round(Number(amount) || 0);
  return (value < 0 ? '-' : '') + '₹' + Math.abs(value).toLocaleString('en-IN');
}

function fmtTime(timestamp) {
  if (!timestamp) return '-';
  return new Date(timestamp).toLocaleString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function fmtDate(timestamp) {
  if (!timestamp) return '-';
  return new Date(timestamp).toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });
}

function makeId(prefix, len = 6) {
  const rand = Math.random().toString(36).slice(2, 2 + len).toUpperCase();
  return prefix + rand;
}

/* ---------- Persistent browser storage (NOT a real database) ---------- */
function defaultDb() {
  return {
    users: [],
    orgs: {},
    audit: [],
    alerts: [],
    maps: {},
    fails: {}
  };
}

function loadDb() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!parsed || typeof parsed !== 'object') return defaultDb();
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      orgs: parsed.orgs && typeof parsed.orgs === 'object' ? parsed.orgs : {},
      audit: Array.isArray(parsed.audit) ? parsed.audit : [],
      alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
      maps: parsed.maps && typeof parsed.maps === 'object' ? parsed.maps : {},
      fails: parsed.fails && typeof parsed.fails === 'object' ? parsed.fails : {}
    };
  } catch (err) {
    return defaultDb();
  }
}

function saveDb() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(DB));
  } catch (err) {
    toast('Browser storage is full or blocked. Changes may not persist.');
  }
}

function loadSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY)) || null;
  } catch (err) {
    return null;
  }
}

function saveSession() {
  try {
    if (S.ses) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(S.ses));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch (err) {
    /* ignore storage block */
  }
}

let DB = loadDb();

// Runtime UI state (in-memory for current tab/session)
const S = {
  page: 'dash',
  hist: [],
  q: '',
  sort: 'o',
  sim: { imp: 0, sup: 0, opx: 0, dly: 0 },
  ses: loadSession(),
  view: 'land',
  tab: 'login',
  msg: '',
  msgType: 'warn',
  mode: 'add',
  pend: null,
  rows: null,
  fname: '',
  sig: '',
  chat: [],
  deleted: {}, // orgId -> array of soft-deleted snapshots (session recovery)
  issueFilter: 'all',
  ownerPopupShownFor: {},
  reportLoggedForVersion: ''
};

const currentUser = () => S.ses && DB.users.find((u) => u.id === S.ses.uid);
const currentOrg = () => {
  const u = currentUser();
  return u ? DB.orgs[u.oid] : null;
};

/* ---------- Pure JS SHA-256 fallback (for file:// where crypto.subtle may be absent) ---------- */
function sha256Fallback(message) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }

  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';
  const words = [];
  const ascii = unescape(encodeURIComponent(message));
  const asciiBitLength = ascii.length * 8;

  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};

  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let padded = ascii + '\x80';
  while ((padded.length % 64) - 56) padded += '\x00';
  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

async function hashText(text) {
  if (window.crypto && window.crypto.subtle && typeof TextEncoder !== 'undefined') {
    try {
      const data = new TextEncoder().encode(text);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      return [...new Uint8Array(digest)]
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
    } catch (err) {
      return sha256Fallback(text);
    }
  }
  return sha256Fallback(text);
}

/* ---------- Modal, toast, and mobile drawer ---------- */
let toastTimer = null;
function toast(message, durationMs = 3400) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), durationMs);
}

function openModal(html, hideCloseBtn = false) {
  const body = $('#mb');
  const modal = $('#mod');
  if (!body || !modal) return;
  body.innerHTML =
    html +
    (hideCloseBtn
      ? ''
      : '<div class="row mt-md"><button type="button" class="s" onclick="closeModal()">Close</button></div>');
  modal.classList.add('open');
}

function closeModal() {
  const modal = $('#mod');
  if (modal) modal.classList.remove('open');
}

function toggleMobileNav() {
  const side = $('#side');
  const backdrop = $('#nav-backdrop');
  const btn = $('#hb');
  if (!side) return;
  const open = side.classList.toggle('open');
  if (backdrop) backdrop.classList.toggle('open', open);
  if (btn) btn.setAttribute('aria-expanded', String(open));
}

function closeMobileNav() {
  const side = $('#side');
  const backdrop = $('#nav-backdrop');
  const btn = $('#hb');
  if (side) side.classList.remove('open');
  if (backdrop) backdrop.classList.remove('open');
  if (btn) btn.setAttribute('aria-expanded', 'false');
}

/* ---------- Navigation ---------- */
function go(page) {
  if (S.page !== page) {
    S.hist.push(S.page);
  }
  S.page = page;
  S.q = '';
  closeMobileNav();
  render();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function goBack() {
  const user = currentUser();
  const fallback = user && user.role === 'owner' ? 'ov' : 'dash';
  S.page = S.hist.pop() || fallback;
  closeMobileNav();
  render();
}

function dismissUserNote() {
  const user = currentUser();
  if (!user || !Array.isArray(user.notes)) return;
  user.notes.shift();
  saveDb();
  render();
}

function kpiCard(label, value, toneClass = '', subText = '') {
  return (
    '<div class="card">' +
    '<div class="mu">' + esc(label) + '</div>' +
    '<div class="k num ' + toneClass + '">' + esc(value) + '</div>' +
    (subText ? '<div class="k-sub">' + esc(subText) + '</div>' : '') +
    '</div>'
  );
}

function animateKpis() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.querySelectorAll('.k').forEach((el) => {
    const text = el.textContent || '';
    if (/[A-Z]{3}|:/.test(text)) return;
    const match = text.match(/\d+(\.\d+)?/);
    if (!match) return;
    const target = parseFloat(match[0]);
    if (!Number.isFinite(target) || target === 0) return;
    const decimals = match[1] ? match[1].length - 1 : 0;
    const prefix = text.slice(0, match.index);
    const suffix = text.slice(match.index + match[0].length);
    const start = performance.now();
    const duration = 380;

    function tick(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = prefix + (target * eased).toFixed(decimals) + suffix;
      if (progress < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  });
}

/* ---------- Main render loop ---------- */
function render() {
  DB = loadDb();
  const user = currentUser();
  if (S.ses && !user) {
    S.ses = null;
    saveSession();
  }

  const hamburger = $('#hb');
  if (!S.ses || !user) {
    if (hamburger) hamburger.style.display = 'none';
    closeMobileNav();
    const isLanding = S.view !== 'auth';
    document.body.classList.toggle('is-landing', isLanding);
    if (isLanding) {
      $('#app').innerHTML = renderLandingView();
      initLandingCycle();
    } else {
      stopLandingCycle();
      $('#app').innerHTML = renderAuthView();
    }
    return;
  }

  document.body.classList.remove('is-landing');
  stopLandingCycle();

  if (hamburger) hamburger.style.display = '';

  if (user.st === 'SUSPENDED') {
    $('#app').innerHTML =
      '<div class="hero">' +
      '<div class="card card-danger" style="max-width:520px;margin:0 auto">' +
      '<h2>Account Access Suspended</h2>' +
      '<p class="soft">Your account has been temporarily restricted in this browser prototype environment.</p>' +
      '<p class="mu">User ID: ' + esc(user.id) + '</p>' +
      '<div class="row mt-md" style="justify-content:center">' +
      '<button type="button" onclick="logoutUser()">Logout</button>' +
      '</div></div></div>';
    return;
  }

  if (!user.policy) {
    $('#app').innerHTML =
      '<div class="hero">' +
      '<div class="card card-accent" style="max-width:600px;margin:0 auto;text-align:left">' +
      '<h2>Privacy &amp; Data Use Notice</h2>' +
      '<p class="soft">This is a static, browser-only student prototype with no backend server, no database, and no tracking. All data stays in this browser\'s localStorage.</p>' +
      '<ul class="soft">' +
      '<li>Data minimisation and purpose limitation (early-warning analysis only).</li>' +
      '<li>Owner Console displays pseudonymous IDs, company names, and dataset counts only — never individual transactions.</li>' +
      '<li>Designed with privacy-by-design principles (DPDP Act framework &amp; GDPR concepts), not legally verified as compliant.</li>' +
      '</ul>' +
      '<div class="row mt-md">' +
      '<button type="button" class="ok" onclick="acceptPrivacyPolicy()">I Accept &amp; Continue</button>' +
      '<button type="button" class="s" onclick="logoutUser()">Decline &amp; Logout</button>' +
      '</div></div></div>';
    return;
  }

  const isOwner = user.role === 'owner';
  const navItems = isOwner
    ? [
        ['ov', 'Overview'],
        ['us', 'Users'],
        ['og', 'Organizations'],
        ['se', 'Security Events'],
        ['au', 'Audit Trail']
      ]
    : [
        ['dash', 'Dashboard'],
        ['data', 'Data & Quality'],
        ['cash', 'Cash & Forecast'],
        ['recv', 'Receivables'],
        ['sim', 'What-If Scenarios'],
        ['rec', 'Recommendations'],
        ['rep', 'Report'],
        ['cos', 'My Companies'],
        ['cmp', 'Compare Companies'],
        ['chat', 'Finance Assistant'],
        ['sec', 'Security & Privacy'],
        ['aud', 'Audit Trail']
      ];

  const allowedOwner = ['ov', 'us', 'og', 'se', 'au'];
  if (isOwner && !allowedOwner.includes(S.page)) S.page = 'ov';
  if (!isOwner && allowedOwner.includes(S.page)) S.page = 'dash';

  const openAlertsCount = DB.alerts.filter((a) => a.st === 'Needs Review').length;
  const pageRenderer = Pages[S.page];
  const pageHtml = pageRenderer ? pageRenderer() : '<div class="card">Page not found.</div>';
  const org = currentOrg();
  const dataLabel = org && org.tx.length ? org.src : 'NO DATA LOADED';

  const companySwitcher = isOwner
    ? ''
    : '<label class="mb-sm"><span class="mu">Active company</span>' +
      '<select onchange="switchCompany(this.value)">' +
      companiesOf(user)
        .map(
          (c) =>
            '<option value="' +
            esc(c.oid) +
            '" ' +
            (c.oid === user.oid ? 'selected' : '') +
            '>' +
            esc(c.name) +
            '</option>'
        )
        .join('') +
      '</select></label>';

  const userNotes = (user.notes || [])
    .slice(0, 1)
    .map(
      (n) =>
        '<div class="card card-warn no-print">' +
        '<div class="row row-between">' +
        '<span><strong>Notice:</strong> ' + esc(n.m) + '</span>' +
        '<button type="button" class="s sm" onclick="dismissUserNote()">Dismiss</button>' +
        '</div></div>'
    )
    .join('');

  $('#app').innerHTML =
    '<aside id="side" aria-label="Primary navigation">' +
    '<div class="brand g">MSME Grid</div>' +
    '<div class="meta">' +
    (isOwner
      ? 'OWNER CONSOLE<br>Prototype Admin · ' + esc(user.oid)
      : '<strong>' + esc(user.org || 'Workspace') + '</strong><br>' + esc(user.id) + ' · ' + esc(user.oid)) +
    '</div>' +
    companySwitcher +
    '<nav>' +
    navItems
      .map(([id, label]) => {
        const alertSuffix =
          isOwner && id === 'se' && openAlertsCount > 0
            ? '<span class="st y num">' + openAlertsCount + '</span>'
            : '';
        return (
          '<a href="#' +
          id +
          '" class="' +
          (S.page === id ? 'on' : '') +
          '" onclick="event.preventDefault();go(\'' +
          id +
          '\')"><span>' +
          esc(label) +
          '</span>' +
          alertSuffix +
          '</a>'
        );
      })
      .join('') +
    '<div class="nav-sep"><a href="#logout" onclick="event.preventDefault();logoutUser()">Logout</a></div>' +
    '</nav>' +
    '<div class="side-footer">' +
    esc(APP_CREDIT) +
    '<br>Browser Prototype Only' +
    '</div>' +
    '</aside>' +
    '<main id="main">' +
    '<div class="topbar no-print">' +
    '<div class="row">' +
    '<button type="button" class="s sm" onclick="goBack()">&larr; Back</button>' +
    '<span class="mu">Browser prototype</span>' +
    '</div>' +
    '<div class="topbar-meta">' +
    (isOwner
      ? '<span class="st-alert">Owner Console (Demo)</span>'
      : '<span class="st-alert">' + esc(dataLabel) + '</span>') +
    '</div>' +
    '</div>' +
    userNotes +
    pageHtml +
    '<footer class="ft">' +
    '<div>' + esc(APP_CREDIT) + '</div>' +
    '<div class="ft-honesty">Prototype analytical tool · Browser storage is not a real database · Output is not financial advice or a credit score.</div>' +
    '</footer>' +
    '</main>';

  animateKpis();
  bindPageHandlers();

  if (isOwner) {
    maybeShowOwnerAlertPopup();
  }
}

function bindPageHandlers() {
  // Attach safe click listeners for assistant preset buttons
  document.querySelectorAll('[data-assistant-q]').forEach((btn) => {
    btn.addEventListener('click', () => {
      askAssistant(btn.getAttribute('data-assistant-q') || '');
    });
  });
}

/* ---------- Boot & lifecycle listeners ---------- */
async function boot() {
  DB = loadDb();
  if (!DB.users.find((u) => u.role === 'owner')) {
    const salt = makeId('', 8);
    DB.users.push({
      id: 'OWNER-0001',
      role: 'owner',
      email: 'owner@grid.demo',
      name: 'Owner (Demo Prototype)',
      oid: 'ORG-OWNER',
      salt,
      ph: await hashText(salt + 'Owner@123'),
      st: 'ACTIVE',
      policy: true,
      last: 0
    });
    saveDb();
  }

  if (S.ses && Date.now() - S.ses.t > SESSION_TIMEOUT_MS) {
    S.ses = null;
    saveSession();
    S.msg = 'Your session expired after 10 minutes of inactivity. Please log in again.';
    S.msgType = 'warn';
    S.view = 'auth';
  }

  render();
}

setInterval(() => {
  if (S.ses && Date.now() - S.ses.t > SESSION_TIMEOUT_MS) {
    S.ses = null;
    saveSession();
    S.msg = 'Your session expired after 10 minutes of inactivity. Please log in again.';
    S.msgType = 'warn';
    S.view = 'auth';
    render();
  }
}, 10000);

['click', 'keydown'].forEach((evt) => {
  document.addEventListener(evt, () => {
    if (S.ses) {
      S.ses.t = Date.now();
      saveSession();
    }
  });
});

document.addEventListener('keydown', (evt) => {
  if (evt.key === 'Escape') {
    closeModal();
    closeMobileNav();
  }
});

// Start app once all deferred scripts finish loading
document.addEventListener('DOMContentLoaded', () => {
  boot();
});
