/*
 * File: js/auth.js
 * Purpose: Landing & authentication views, salted SHA-256 sign-up/login,
 *          isolated user workspaces, multi-company management, and the
 *          Owner Console (overview, users, orgs, security alerts, audit).
 */

'use strict';

const LAND_WORDS = [
  { key: 'detect', label: 'Detect', icon: './assets/icons/detect.svg', desc: 'Surface overdue receivables, concentration risks, and data issues early.' },
  { key: 'forecast', label: 'Forecast', icon: './assets/icons/forecast.svg', desc: 'Estimate 30 / 60 / 90 day cash balances with transparent rule-based weights.' },
  { key: 'act', label: 'Act', icon: './assets/icons/act.svg', desc: 'Test payment gains, cost hikes, and customer delays in What-If scenarios.' },
  { key: 'report', label: 'Report', icon: './assets/icons/report.svg', desc: 'Export a plain-text or printable summary with clear honesty disclaimers.' }
];

let landCycleTimer = null;
let landLeaveTimer = null;
let landWordIndex = 1; // Default to "Forecast" for reduced motion

function stopLandingCycle() {
  if (landCycleTimer) {
    clearTimeout(landCycleTimer);
    landCycleTimer = null;
  }
  if (landLeaveTimer) {
    clearTimeout(landLeaveTimer);
    landLeaveTimer = null;
  }
}

function setLandingActiveWord(index, animate) {
  const shell = $('#land-shell');
  if (!shell) return;
  const wordObj = LAND_WORDS[index];
  if (!wordObj) return;

  shell.querySelectorAll('.land-bg-layer').forEach((layer) => {
    layer.classList.toggle('active', layer.getAttribute('data-word') === wordObj.key);
  });
  shell.querySelectorAll('.land-icon-chip').forEach((chip) => {
    chip.classList.toggle('active', chip.getAttribute('data-word') === wordObj.key);
  });

  const wordEl = $('#land-active-word');
  if (!wordEl) return;
  wordEl.textContent = wordObj.label;
  wordEl.classList.remove('entering', 'leaving', 'still');

  if (!animate) {
    wordEl.classList.add('still');
    return;
  }
  void wordEl.offsetWidth;
  wordEl.classList.add('entering');
}

function initLandingCycle() {
  stopLandingCycle();
  const shell = $('#land-shell');
  if (!shell) return;

  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced) {
    landWordIndex = 1; // Hold "Forecast" still with no animation
    setLandingActiveWord(landWordIndex, false);
    return;
  }

  landWordIndex = 0; // Start cycle with "Detect"
  setLandingActiveWord(landWordIndex, true);

  const scheduleNext = () => {
    if (document.hidden || !$('#land-shell')) return;
    // Enter 0.5s + hold 1.75s = 2.25s before exit (0.42s)
    landCycleTimer = setTimeout(() => {
      if (document.hidden || !$('#land-shell')) return;
      const wordEl = $('#land-active-word');
      if (wordEl) {
        wordEl.classList.remove('entering', 'still');
        wordEl.classList.add('leaving');
      }
      landLeaveTimer = setTimeout(() => {
        if (document.hidden || !$('#land-shell')) return;
        landWordIndex = (landWordIndex + 1) % LAND_WORDS.length;
        setLandingActiveWord(landWordIndex, true);
        scheduleNext();
      }, 420);
    }, 2250);
  };

  scheduleNext();
}

document.addEventListener('visibilitychange', () => {
  if (!document.body.classList.contains('is-landing')) return;
  if (document.hidden) {
    stopLandingCycle();
  } else {
    initLandingCycle();
  }
});

function scrollToLandingDetails() {
  const el = $('#land-details');
  if (el) el.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

function renderLandingView() {
  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const initialIndex = prefersReduced ? 1 : 0; // Forecast when reduced motion, Detect otherwise
  const initialWord = LAND_WORDS[initialIndex];

  const bgLayers = LAND_WORDS.map(
    (w, i) =>
      '<div class="land-bg-layer land-bg-' + w.key + (i === initialIndex ? ' active' : '') + '" data-word="' + w.key + '" aria-hidden="true"></div>'
  ).join('');

  const iconChips = LAND_WORDS.map(
    (w, i) =>
      '<span class="land-icon-chip' + (i === initialIndex ? ' active' : '') + '" data-word="' + w.key + '">' +
      '<span class="land-icon-frame" aria-hidden="true">' +
      '<img src="' + w.icon + '" alt="" width="18" height="18" />' +
      '<span class="land-icon-tint land-tint-' + w.key + '"></span>' +
      '</span>' +
      '<span>' + esc(w.label) + '</span>' +
      '</span>'
  ).join('');

  const detailCards = LAND_WORDS.map(
    (w) =>
      '<div class="land-detail-card">' +
      '<h3>' + esc(w.label) + '</h3>' +
      '<p>' + esc(w.desc) + '</p>' +
      '</div>'
  ).join('');

  const sproutSvg =
    '<svg class="land-sprout-svg" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M24 41V22" />' +
    '<path d="M12 41h24" />' +
    '<path d="M24 27c0-7-5-12-13-12 0 7 5 12 13 12z" />' +
    '<path d="M24 22c0-7 5-12 13-12 0 7-5 12-13 12z" />' +
    '</svg>';

  return (
    '<div class="land-shell" id="land-shell">' +
    '<div class="land-stage">' +
    '<section class="land-hero" aria-label="Bharat MSME Financial Early-Warning Grid">' +
    bgLayers +
    '<div class="land-grain" aria-hidden="true"></div>' +
    '<div class="land-hero-content">' +
    '<header class="land-nav">' +
    '<div class="land-brand">' +
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 20v-9" /><path d="M12 14c0-4-3-6.5-7-6.5 0 4 3 6.5 7 6.5z" /><path d="M12 11c0-4 3-6.5 7-6.5 0 4-3 6.5-7 6.5z" />' +
    '</svg>' +
    '<span>Bharat MSME Grid</span>' +
    '</div>' +
    '<nav class="land-nav-actions" aria-label="Account actions">' +
    '<button type="button" class="land-btn land-btn-outline" onclick="openAuthView(\'login\')">Sign In</button>' +
    '<button type="button" class="land-btn" onclick="openAuthView(\'create\')">Sign Up</button>' +
    '<button type="button" class="land-btn land-btn-subtle" onclick="launchDemoUser()">Explore Demo</button>' +
    '</nav>' +
    '</header>' +
    '<div class="land-headline-block">' +
    '<div class="land-word-strip" aria-hidden="true">' + iconChips + '</div>' +
    '<h1 class="land-h1">' +
    '<span class="land-cycle-slot">' +
    '<span id="land-active-word" class="land-word ' + (prefersReduced ? 'still' : 'entering') + '">' + esc(initialWord.label) + '</span>' +
    '</span>' +
    '<span class="land-static-line">in your terms</span>' +
    '</h1>' +
    '</div>' +
    '<div class="land-hero-footer">' +
    '<p class="land-lead">Static browser-only prototype for MSME receivables, payables, 90-day cash flow estimates, and What-If scenarios.</p>' +
    '<div class="land-cta-row">' +
    '<button type="button" class="land-btn" onclick="openAuthView(\'login\')">Sign In</button>' +
    '<button type="button" class="land-btn land-btn-outline" onclick="openAuthView(\'create\')">Create Account</button>' +
    '<button type="button" class="land-btn land-btn-subtle" onclick="launchDemoUser()">Explore Demo Data</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '</section>' +
    '<div class="land-notch-wrap">' +
    '<div class="land-notch-outer">' +
    '<svg class="land-notch-svg" viewBox="0 0 1440 62" preserveAspectRatio="none" aria-hidden="true">' +
    '<path class="land-notch-path" d="M0 62 H1062 C1092 62 1098 54 1116 34 C1138 9 1146 1 1178 1 H1440 V62 Z" />' +
    '</svg>' +
    '<button type="button" class="land-scroll-hint" onclick="scrollToLandingDetails()">Scroll to learn more</button>' +
    '</div>' +
    '</div>' +
    '<section class="land-strip" aria-label="Prototype summary">' +
    '<div class="land-strip-inner">' +
    '<div class="land-sprout-row">' +
    sproutSvg +
    '<div>' +
    '<p class="land-strip-title">Bharat MSME Financial Early-Warning Grid</p>' +
    '<p class="land-strip-sub">CSV / XLSX mapping · Duplicate detection · What-If scenarios · Recoverable datasets</p>' +
    '</div>' +
    '</div>' +
    '<p class="land-honesty">Prototype. Browser storage only. Not financial advice. Health score is an analytical estimate, not a credit score.</p>' +
    '</div>' +
    '</section>' +
    '</div>' +
    '<section id="land-details" class="land-details" aria-label="Included capabilities">' +
    '<div class="land-details-inner">' +
    '<h2 style="font-family:var(--land-font);font-weight:500;font-size:clamp(24px,3vw,34px);color:var(--land-ink);margin:0;">What works inside this browser prototype</h2>' +
    '<div class="land-details-grid">' + detailCards + '</div>' +
    '<div class="land-details-foot">' +
    '<span>' + esc(APP_CREDIT) + '</span>' +
    '<div class="land-cta-row">' +
    '<button type="button" class="land-btn land-btn-outline" onclick="openAuthView(\'login\')">Sign In</button>' +
    '<button type="button" class="land-btn" onclick="openAuthView(\'create\')">Create Account</button>' +
    '<button type="button" class="land-btn land-btn-subtle" onclick="launchDemoUser()">Explore Demo Data</button>' +
    '</div>' +
    '</div>' +
    '</div>' +
    '</section>' +
    '</div>'
  );
}

function openAuthView(tab) {
  S.view = 'auth';
  S.tab = tab || 'login';
  S.msg = '';
  render();
}

function renderAuthView() {
  const isCreate = S.tab === 'create';
  const msgHtml = S.msg
    ? '<div class="notice ' + (S.msgType === 'danger' ? 'notice-danger' : 'notice-ok') + '">' + esc(S.msg) + '</div>'
    : '';

  return (
    '<div class="auth-wrap">' +
    '<div class="card">' +
    '<h2 class="g" style="margin-bottom:6px">MSME Grid</h2>' +
    '<p class="mu mb-md">Prototype authentication · Data stays strictly in this browser</p>' +
    '<div class="tabs">' +
    '<button type="button" class="tab-btn ' + (!isCreate ? 'active' : '') + '" onclick="openAuthView(\'login\')">Login</button>' +
    '<button type="button" class="tab-btn ' + (isCreate ? 'active' : '') + '" onclick="openAuthView(\'create\')">Create Account</button>' +
    '</div>' +
    msgHtml +
    '<form onsubmit="event.preventDefault();' + (isCreate ? 'signupUser()' : 'loginUser()') + '">' +
    (isCreate
      ? '<label>Full Name<input id="nm" type="text" autocomplete="name" placeholder="e.g. Aarav Demo" required /></label>' +
        '<label>Company / Organisation Name<input id="on" type="text" autocomplete="organization" placeholder="e.g. Kaveri Textiles" required /></label>'
      : '') +
    '<label>Email<input id="em" type="email" autocomplete="email" placeholder="you@example.com" required /></label>' +
    '<label>Password<input id="pw" type="password" autocomplete="' + (isCreate ? 'new-password' : 'current-password') + '" placeholder="Minimum 6 characters" required /></label>' +
    (isCreate
      ? '<label>Confirm Password<input id="pc" type="password" autocomplete="new-password" placeholder="Re-enter password" required /></label>'
      : '') +
    '<div class="row mt-md">' +
    '<button type="submit">' + (isCreate ? 'Sign Up' : 'Login') + '</button>' +
    '<button type="button" class="ok" onclick="launchDemoUser()">Explore Demo</button>' +
    '<button type="button" class="s" onclick="S.view=\'land\';S.msg=\'\';render()">Home</button>' +
    '</div>' +
    '</form>' +
    '<div class="notice mt-md">' +
    '<strong>Browser Prototype Notice:</strong> Passwords are stored only as salted SHA-256 hashes (never plain text). However, browser <code>localStorage</code> is not a real database and is not suitable for sensitive real-world accounts.<br><br>' +
    '<strong>Demo Owner Console (testing):</strong> <code>owner@grid.demo</code> / <code>Owner@123</code>' +
    '</div>' +
    '</div></div>'
  );
}

function setAuthError(message) {
  S.msg = message;
  S.msgType = 'danger';
  render();
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/* ---------- Sign up, Login, Demo & Logout ---------- */
async function signupUser() {
  const name = ($('#nm') && $('#nm').value.trim()) || '';
  const orgName = ($('#on') && $('#on').value.trim()) || '';
  const email = ($('#em') && $('#em').value.trim().toLowerCase()) || '';
  const password = ($('#pw') && $('#pw').value) || '';
  const confirm = ($('#pc') && $('#pc').value) || '';

  DB = loadDb();
  if (!name || !orgName || !email) {
    return setAuthError('Name, company name, and email are required.');
  }
  if (!isValidEmail(email)) {
    return setAuthError('Please enter a valid email address.');
  }
  if (password.length < 6) {
    return setAuthError('Password must be at least 6 characters long.');
  }
  if (password !== confirm) {
    return setAuthError('Passwords do not match.');
  }
  if (DB.users.some((u) => u.email === email)) {
    return setAuthError('That email is already registered in this browser.');
  }

  const salt = makeId('', 8);
  const passwordHash = await hashText(salt + password);
  const oid = makeId('ORG-');
  const user = {
    id: makeId('USR-'),
    role: 'user',
    name,
    org: orgName,
    email,
    oid,
    cos: [{ oid, name: orgName }],
    salt,
    ph: passwordHash,
    st: 'ACTIVE',
    policy: false,
    last: Date.now()
  };

  DB.users.push(user);
  DB.orgs[oid] = createOrgStore(oid, 'USER-PROVIDED DATA');
  saveDb();
  logEvent('ACCOUNT_CREATED', 'Workspace created (' + orgName + ')', user);
  startSession(user);
  toast('Account created. Welcome!');
}

async function loginUser() {
  const email = ($('#em') && $('#em').value.trim().toLowerCase()) || '';
  const password = ($('#pw') && $('#pw').value) || '';
  DB = loadDb();

  const user = DB.users.find((u) => u.email === email && !u.demo);
  if (!user) {
    return setAuthError('Invalid email or password.');
  }

  const candidateHash = await hashText(user.salt + password);
  if (candidateHash !== user.ph) {
    DB.fails[user.id] = (DB.fails[user.id] || 0) + 1;
    saveDb();
    logEvent('LOGIN', 'FAILED (attempt ' + DB.fails[user.id] + ')', user);
    if (DB.fails[user.id] >= 3) {
      recordSecurityEvent(user, 'Repeated failed login attempts (3 failures)');
      DB.fails[user.id] = 0;
      saveDb();
    }
    return setAuthError('Invalid email or password.');
  }

  DB.fails[user.id] = 0;
  startSession(user);
}

function startSession(user) {
  S.ses = { uid: user.id, sid: makeId('SES-'), t: Date.now() };
  user.last = Date.now();
  saveSession();
  saveDb();
  logEvent('LOGIN', 'OK', user);
  S.msg = '';
  S.hist = [];
  S.chat = [];
  S.pend = null;
  S.rows = null;
  S.reportLoggedForVersion = '';
  S.page = user.role === 'owner' ? 'ov' : 'dash';
  render();
}

function launchDemoUser() {
  DB = loadDb();
  const demoIndex = DB.users.filter((u) => u.demo).length + 1;
  const oid = makeId('ORG-');
  const orgName = 'Demo Enterprise ' + String(demoIndex).padStart(2, '0');
  const user = {
    id: makeId('USR-'),
    role: 'user',
    name: 'Demo User',
    demo: 1,
    org: orgName,
    oid,
    cos: [{ oid, name: orgName }],
    st: 'ACTIVE',
    policy: false,
    last: Date.now()
  };

  DB.users.push(user);
  const org = (DB.orgs[oid] = createOrgStore(oid, 'SYNTHETIC DEMO DATA'));
  loadDemoIntoOrg(org);
  saveDb();
  logEvent('ACCOUNT_CREATED', 'Demo workspace launched', user);
  logEvent('DATASET_UPDATED', 'Loaded ' + org.tx.length + ' synthetic demo records', user);
  startSession(user);
}

function logoutUser() {
  const user = currentUser();
  if (user) logEvent('LOGOUT', 'OK', user);
  S.ses = null;
  saveSession();
  S.view = 'land';
  S.msg = '';
  S.pend = null;
  S.rows = null;
  S.reportLoggedForVersion = '';
  render();
}

function acceptPrivacyPolicy() {
  const user = currentUser();
  if (!user) return;
  user.policy = true;
  saveDb();
  logEvent('POLICY_ACCEPTED', 'OK', user);
  render();
}

/* ---------- Multi-company workspace management ---------- */
function companiesOf(user) {
  if (!user) return [];
  if (!Array.isArray(user.cos) || !user.cos.length) {
    user.cos = [{ oid: user.oid, name: user.org || 'Workspace' }];
  }
  return user.cos;
}

function switchCompany(oid, targetPage) {
  const user = currentUser();
  if (!user) return;
  const target = companiesOf(user).find((c) => c.oid === oid);
  if (!target) return;

  user.oid = target.oid;
  user.org = target.name;
  S.chat = [];
  S.pend = null;
  S.rows = null;
  S.q = '';
  S.reportLoggedForVersion = '';
  saveDb();
  logEvent('COMPANY_SWITCHED', target.name);

  if (targetPage) {
    S.hist.push(S.page);
    S.page = targetPage;
  }
  render();
}

function openAddCompanyModal() {
  openModal(
    '<h3>Add Company Workspace</h3>' +
    '<p class="mu">Each company keeps its own isolated dataset and versions inside your account.</p>' +
    '<div id="company-err"></div>' +
    '<label>Company Name<input id="cn" type="text" placeholder="e.g. Deccan Packaging LLP" /></label>' +
    '<div class="row mt-md"><button type="button" class="ok" onclick="createCompany()">Create Company</button></div>'
  );
}

function createCompany() {
  const user = currentUser();
  const input = $('#cn');
  const name = input ? input.value.trim() : '';
  const errBox = $('#company-err');
  if (!name) {
    if (errBox) errBox.innerHTML = '<div class="notice notice-danger">Please enter a company name.</div>';
    return;
  }
  const list = companiesOf(user);
  if (list.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    if (errBox) errBox.innerHTML = '<div class="notice notice-danger">You already have a company with this name.</div>';
    return;
  }

  const oid = makeId('ORG-');
  DB.orgs[oid] = createOrgStore(oid, 'USER-PROVIDED DATA');
  list.push({ oid, name });
  user.oid = oid;
  user.org = name;
  S.chat = [];
  S.pend = null;
  S.rows = null;
  S.reportLoggedForVersion = '';
  saveDb();
  logEvent('COMPANY_ADDED', name);
  closeModal();
  toast('Company created. Add a dataset to start analysis.');
  go('data');
}

function confirmDeleteCompany(oid) {
  const user = currentUser();
  const target = companiesOf(user).find((c) => c.oid === oid);
  if (!target) return;
  const org = DB.orgs[oid] || { tx: [] };
  openModal(
    '<h3>Delete Company "' + esc(target.name) + '"?</h3>' +
    '<p>This removes the company workspace and its ' + org.tx.length + ' records from this browser. Other companies are unaffected.</p>' +
    '<div class="row mt-md">' +
    '<button type="button" class="d" onclick="deleteCompany(\'' + esc(oid) + '\')">Delete Company</button>' +
    '<button type="button" class="s" onclick="closeModal()">Cancel</button>' +
    '</div>',
    true
  );
}

function deleteCompany(oid) {
  const user = currentUser();
  const list = companiesOf(user);
  const idx = list.findIndex((c) => c.oid === oid);
  if (idx === -1) return;
  if (list.length < 2) {
    closeModal();
    return toast('Keep at least one company. Use Delete Dataset to clear its data.');
  }

  const [removed] = list.splice(idx, 1);
  delete DB.orgs[oid];
  delete S.deleted[oid];

  if (user.oid === oid) {
    user.oid = list[0].oid;
    user.org = list[0].name;
    S.chat = [];
    S.pend = null;
    S.q = '';
    S.reportLoggedForVersion = '';
  }

  saveDb();
  logEvent('COMPANY_DELETED', removed.name);
  closeModal();
  toast('Company deleted.');
  render();
}

/* ---------- Owner Console (strictly owner role only) ---------- */
function requireOwner() {
  const user = currentUser();
  return Boolean(user && user.role === 'owner');
}

function renderOwnerOverview() {
  if (!requireOwner()) return '<div class="card"><p class="r">Owner access required.</p></div>';
  const users = DB.users.filter((u) => u.role !== 'owner');
  const orgs = Object.values(DB.orgs);
  const totalTx = orgs.reduce((sum, o) => sum + o.tx.length, 0);
  const totalUploads = orgs.reduce((sum, o) => sum + o.up.length, 0);
  const openAlerts = DB.alerts.filter((a) => a.st === 'Needs Review').length;

  return (
    '<h2>Owner Console — Overview</h2>' +
    '<p class="mu mb-md">Prototype monitoring view · Shows pseudonymous IDs, company names, and record counts only (never individual transactions).</p>' +
    '<div class="grid">' +
    kpiCard('Users', String(users.length)) +
    kpiCard('Active Users', String(users.filter((u) => u.st === 'ACTIVE').length), 'e') +
    kpiCard('Suspended Users', String(users.filter((u) => u.st === 'SUSPENDED').length), users.some((u) => u.st === 'SUSPENDED') ? 'r' : '') +
    kpiCard('Organisations', String(orgs.length)) +
    kpiCard('Records Processed', String(totalTx)) +
    kpiCard('Uploads Logged', String(totalUploads)) +
    kpiCard('Open Alerts', String(openAlerts), openAlerts > 0 ? 'y' : 'e') +
    kpiCard('Audit Events', String(DB.audit.length)) +
    '</div>' +
    '<div class="row">' +
    '<button type="button" onclick="go(\'se\')">Review Security Events (' + openAlerts + ')</button>' +
    '<button type="button" class="s" onclick="go(\'us\')">Manage Users</button>' +
    '<button type="button" class="s" onclick="go(\'au\')">View Full Audit Trail</button>' +
    '</div>'
  );
}

function renderOwnerUsers() {
  if (!requireOwner()) return '<div class="card"><p class="r">Owner access required.</p></div>';
  const users = DB.users.filter((u) => u.role !== 'owner');

  return (
    '<h2>Users</h2>' +
    '<div class="card"><div class="w"><table>' +
    '<thead><tr><th>User ID</th><th>Primary Company</th><th class="num-col">Companies</th><th>Status</th><th>Last Active</th><th class="num-col">Uploads</th><th class="num-col">Records</th><th class="num-col">Alerts</th><th>Actions</th></tr></thead>' +
    '<tbody>' +
    (users.length
      ? users
          .map((u) => {
            const cos = companiesOf(u);
            const totalUploads = cos.reduce((s, c) => s + ((DB.orgs[c.oid] && DB.orgs[c.oid].up.length) || 0), 0);
            const totalRecords = cos.reduce((s, c) => s + ((DB.orgs[c.oid] && DB.orgs[c.oid].tx.length) || 0), 0);
            const alertCount = DB.alerts.filter((a) => a.u === u.id).length;
            return (
              '<tr>' +
              '<td>' + esc(u.id) + '</td>' +
              '<td>' + esc(u.org || '-') + '</td>' +
              '<td class="num-col">' + cos.length + '</td>' +
              '<td class="st ' + (u.st === 'ACTIVE' ? 'e' : 'r') + '">' + esc(u.st) + '</td>' +
              '<td class="num-col" style="text-align:left">' + esc(fmtTime(u.last)) + '</td>' +
              '<td class="num-col">' + totalUploads + '</td>' +
              '<td class="num-col">' + totalRecords + '</td>' +
              '<td class="num-col">' + alertCount + '</td>' +
              '<td><div class="row">' +
              '<button type="button" class="s sm" onclick="viewUserActivity(\'' + esc(u.id) + '\')">Activity</button>' +
              '<button type="button" class="s sm" onclick="reviewUser(\'' + esc(u.id) + '\')">Review</button>' +
              (u.st === 'ACTIVE'
                ? '<button type="button" class="d sm" onclick="setUserSuspended(\'' + esc(u.id) + '\',true)">Suspend</button>'
                : '<button type="button" class="ok sm" onclick="setUserSuspended(\'' + esc(u.id) + '\',false)">Restore</button>') +
              '</div></td>' +
              '</tr>'
            );
          })
          .join('')
      : '<tr><td colspan="9" class="mu">No user accounts created yet.</td></tr>') +
    '</tbody></table></div></div>'
  );
}

function renderOwnerOrgs() {
  if (!requireOwner()) return '<div class="card"><p class="r">Owner access required.</p></div>';
  const rows = DB.users
    .filter((u) => u.role !== 'owner')
    .flatMap((u) =>
      companiesOf(u).map((c) => ({
        user: u,
        company: c,
        org: DB.orgs[c.oid] || { src: '-', tx: [], v: [], up: [] }
      }))
    );

  return (
    '<h2>Organisations</h2>' +
    '<div class="card"><div class="w"><table>' +
    '<thead><tr><th>User ID</th><th>Org ID</th><th>Company</th><th>Data Source</th><th class="num-col">Records</th><th class="num-col">Versions</th><th class="num-col">Uploads</th><th>Status</th></tr></thead>' +
    '<tbody>' +
    (rows.length
      ? rows
          .map(
            (r) =>
              '<tr>' +
              '<td>' + esc(r.user.id) + '</td>' +
              '<td>' + esc(r.company.oid) + '</td>' +
              '<td>' + esc(r.company.name) + '</td>' +
              '<td>' + esc(r.org.src) + '</td>' +
              '<td class="num-col">' + r.org.tx.length + '</td>' +
              '<td class="num-col">' + r.org.v.length + '</td>' +
              '<td class="num-col">' + r.org.up.length + '</td>' +
              '<td class="st ' + (r.user.st === 'ACTIVE' ? 'e' : 'r') + '">' + esc(r.user.st) + '</td>' +
              '</tr>'
          )
          .join('')
      : '<tr><td colspan="8" class="mu">No organisations yet.</td></tr>') +
    '</tbody></table></div></div>'
  );
}

function renderOwnerSecurity() {
  if (!requireOwner()) return '<div class="card"><p class="r">Owner access required.</p></div>';
  markOwnerAlertsSeen();

  return (
    '<h2>Security Events (Prototype Monitoring)</h2>' +
    '<p class="mu mb-md">Simulated events are explicitly labelled for testing. Every owner action below is logged to the audit trail.</p>' +
    (DB.alerts.length
      ? DB.alerts
          .map(
            (a) =>
              '<div class="card ' + (a.st === 'Needs Review' ? 'card-warn' : '') + '">' +
              '<h3>' + esc(a.id) + (a.simulated ? ' <span class="y">(Simulated)</span>' : '') + '</h3>' +
              '<p><strong>User:</strong> ' + esc(a.u) + ' · <strong>Org:</strong> ' + esc(a.o) + '<br>' +
              '<strong>Event:</strong> ' + esc(a.ev) + '<br>' +
              '<strong>Time:</strong> ' + esc(fmtTime(a.t)) + ' · <strong>Status:</strong> ' + esc(a.st) + '</p>' +
              '<div class="row">' +
              '<button type="button" class="s sm" onclick="handleAlertAction(\'' + esc(a.id) + '\',\'r\')">Review</button>' +
              '<button type="button" class="ok sm" onclick="handleAlertAction(\'' + esc(a.id) + '\',\'a\')">Acknowledge</button>' +
              '<button type="button" class="d sm" onclick="handleAlertAction(\'' + esc(a.id) + '\',\'x\')">Restrict Access</button>' +
              '</div></div>'
          )
          .join('')
      : '<div class="card"><p class="mu">No security events recorded.</p></div>')
  );
}

function renderOwnerAudit() {
  if (!requireOwner()) return '<div class="card"><p class="r">Owner access required.</p></div>';
  return '<h2>Audit Trail (All Users, Pseudonymous)</h2>' + renderAuditTableCard(DB.audit);
}

/* ---------- Owner action handlers ---------- */
function viewUserActivity(uid) {
  if (!requireOwner()) return;
  const events = DB.audit.filter((e) => e.u === uid);
  openModal('<h3>Activity Log: ' + esc(uid) + '</h3><div class="w">' + renderAuditRows(events) + '</div>');
}

function reviewUser(uid) {
  if (!requireOwner()) return;
  const user = DB.users.find((u) => u.id === uid);
  if (!user) return toast('User not found.');
  logEvent('ALERT_REVIEWED', 'Owner reviewed user ' + uid, user);
  const cos = companiesOf(user);
  openModal(
    '<h3>User Review: ' + esc(user.id) + '</h3>' +
    '<p><strong>Primary Org:</strong> ' + esc(user.oid) + ' (' + esc(user.org || '-') + ')<br>' +
    '<strong>Companies:</strong> ' + cos.length + '<br>' +
    '<strong>Status:</strong> ' + esc(user.st) + '<br>' +
    '<strong>Alerts:</strong> ' + DB.alerts.filter((a) => a.u === uid).length + '<br>' +
    '<strong>Audit Events:</strong> ' + DB.audit.filter((e) => e.u === uid).length + '<br>' +
    '<strong>Last Active:</strong> ' + esc(fmtTime(user.last)) + '</p>'
  );
}

function setUserSuspended(uid, shouldSuspend) {
  if (!requireOwner()) return;
  const user = DB.users.find((u) => u.id === uid);
  if (!user) return toast('User not found.');

  user.st = shouldSuspend ? 'SUSPENDED' : 'ACTIVE';
  addUserNotice(
    user,
    shouldSuspend
      ? 'Your account has been suspended by the owner in this prototype environment.'
      : 'Your account access has been restored by the owner.'
  );
  logEvent(shouldSuspend ? 'USER_SUSPENDED' : 'USER_RESTORED', 'Owner action on ' + uid, user);
  toast(shouldSuspend ? 'User suspended.' : 'User restored.');
  render();
}

function handleAlertAction(alertId, action, fromPopup = false) {
  if (!requireOwner()) return;
  const alert = DB.alerts.find((a) => a.id === alertId);
  if (!alert) return toast('Alert not found.');

  if (action === 'r') {
    logEvent('ALERT_REVIEWED', 'Owner inspected alert ' + alert.id, currentUser());
    return openModal(
      '<h3>Security Alert ' + esc(alert.id) + '</h3>' +
      '<p><strong>User:</strong> ' + esc(alert.u) + ' · <strong>Org:</strong> ' + esc(alert.o) + '<br>' +
      '<strong>Event:</strong> ' + esc(alert.ev) + '<br>' +
      '<strong>Time:</strong> ' + esc(fmtTime(alert.t)) + '<br>' +
      '<strong>Status:</strong> ' + esc(alert.st) + '</p>'
    );
  }

  alert.seenByOwner = true;
  if (action === 'a') {
    alert.st = 'Acknowledged';
    logEvent('ALERT_ACKNOWLEDGED', 'Alert ' + alert.id + ' acknowledged (' + alert.u + ')', currentUser());
    toast('Alert acknowledged and logged.');
  } else if (action === 'x') {
    alert.st = 'Restricted';
    const targetUser = DB.users.find((u) => u.id === alert.u);
    if (targetUser) {
      targetUser.st = 'SUSPENDED';
      addUserNotice(targetUser, 'Your account has been temporarily restricted following alert ' + alert.id + '.');
      logEvent('USER_SUSPENDED', 'Restricted via alert ' + alert.id, targetUser);
      toast('User access restricted and logged.');
    } else {
      logEvent('ALERT_ACKNOWLEDGED', 'Alert ' + alert.id + ' marked Restricted (user missing)', currentUser());
      toast('Alert marked Restricted (user record no longer exists).');
    }
  }

  saveDb();
  if (fromPopup) closeModal();
  render();
}
