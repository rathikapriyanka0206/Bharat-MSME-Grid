/*
 * File: js/audit.js
 * Purpose: Audit trail logging, security event monitoring, simulated test events,
 *          and in-app owner popup notifications for unreviewed security alerts.
 */

'use strict';

function logEvent(action, detail, userOverride) {
  const user = userOverride || currentUser();
  if (!user) return;
  DB.audit.unshift({
    t: Date.now(),
    u: user.id,
    o: user.oid,
    a: action,
    s: String(detail ?? '')
  });
  // Keep audit log bounded so localStorage stays healthy in long demo sessions
  if (DB.audit.length > 2000) {
    DB.audit.length = 2000;
  }
  saveDb();
}

function addUserNotice(user, message) {
  if (!user) return;
  user.notes = Array.isArray(user.notes) ? user.notes : [];
  user.notes.unshift({ t: Date.now(), m: message });
  if (user.notes.length > 20) user.notes.length = 20;
  saveDb();
}

function recordSecurityEvent(user, description, options = {}) {
  const isSimulated = Boolean(options.simulated);
  const label = isSimulated && !/simulated/i.test(description)
    ? description + ' (simulated)'
    : description;

  const alert = {
    id: makeId('AL-'),
    u: user ? user.id : 'UNKNOWN',
    o: user ? user.oid : '-',
    ev: label,
    t: Date.now(),
    st: 'Needs Review',
    simulated: isSimulated,
    seenByOwner: false
  };

  DB.alerts.unshift(alert);
  logEvent('SECURITY_EVENT', label, user || { id: 'UNKNOWN', oid: '-' });

  if (user) {
    addUserNotice(
      user,
      isSimulated
        ? 'Simulated security event created for testing. Owner alert queued.'
        : 'Unusual account activity detected and flagged for owner review.'
    );
  }

  saveDb();

  // If the owner is actively signed in, pop up the alert immediately
  const active = currentUser();
  if (active && active.role === 'owner') {
    maybeShowOwnerAlertPopup(true);
  }

  return alert;
}

function simulateSecurityEvent() {
  const user = currentUser();
  if (!user) return;
  recordSecurityEvent(
    user,
    'Repeated unusual upload attempts (simulated event for testing)',
    { simulated: true }
  );
  toast('Simulated security event logged. Owner popup queued.');
  render();
}

/* ---------- Owner in-app security popup ---------- */
function maybeShowOwnerAlertPopup(force = false) {
  const user = currentUser();
  if (!user || user.role !== 'owner') return;

  const unseen = DB.alerts.filter((a) => a.st === 'Needs Review' && !a.seenByOwner);
  if (!unseen.length) return;

  // Avoid repeatedly interrupting if the modal is already open unless forced
  const modal = $('#mod');
  if (!force && modal && modal.classList.contains('open')) return;

  const latest = unseen[0];
  if (!force && S.ownerPopupShownFor[latest.id]) return;

  unseen.forEach((a) => {
    S.ownerPopupShownFor[a.id] = true;
  });

  openModal(
    '<h3>Owner Security Alert' + (latest.simulated ? ' (Simulated Test Event)' : '') + '</h3>' +
    '<div class="notice notice-danger">' +
    '<strong>' + unseen.length + ' unreviewed alert' + (unseen.length === 1 ? '' : 's') + '.</strong> ' +
    'Prototype monitoring only — review does not imply confirmed fraud.' +
    '</div>' +
    '<p><strong>Alert ID:</strong> ' + esc(latest.id) + '<br>' +
    '<strong>User:</strong> ' + esc(latest.u) + ' · <strong>Org:</strong> ' + esc(latest.o) + '<br>' +
    '<strong>Event:</strong> ' + esc(latest.ev) + '<br>' +
    '<strong>Time:</strong> ' + esc(fmtTime(latest.t)) + '</p>' +
    '<div class="row mt-md">' +
    '<button type="button" onclick="markOwnerAlertsSeen();closeModal();go(\'se\')">Open Security Events</button>' +
    '<button type="button" class="ok" onclick="handleAlertAction(\'' + esc(latest.id) + '\',\'a\',true)">Acknowledge</button>' +
    '<button type="button" class="s" onclick="markOwnerAlertsSeen();closeModal()">Dismiss</button>' +
    '</div>',
    true
  );
}

function markOwnerAlertsSeen() {
  DB.alerts.forEach((a) => {
    if (a.st === 'Needs Review') a.seenByOwner = true;
  });
  saveDb();
}

/* ---------- Audit table rendering & filtering ---------- */
function renderAuditRows(events) {
  const capped = events.slice(0, 200);
  const rowsHtml = capped.length
    ? capped
        .map(
          (e) =>
            '<tr>' +
            '<td class="num-col" style="text-align:left">' + esc(fmtTime(e.t)) + '</td>' +
            '<td>' + esc(e.u) + '</td>' +
            '<td>' + esc(e.o) + '</td>' +
            '<td>' + esc(e.a) + '</td>' +
            '<td>' + esc(e.s) + '</td>' +
            '</tr>'
        )
        .join('')
    : '<tr><td colspan="5" class="mu">No matching audit events found.</td></tr>';

  const capNote =
    events.length > 200
      ? '<p class="mu mt-sm">Showing latest 200 of ' + events.length + ' matching events.</p>'
      : '';

  return (
    '<table>' +
    '<thead><tr><th>Time</th><th>User ID</th><th>Org ID</th><th>Action</th><th>Details</th></tr></thead>' +
    '<tbody>' + rowsHtml + '</tbody>' +
    '</table>' +
    capNote
  );
}

function renderAuditTableCard(events, placeholder = 'Filter by action, user ID, org ID, or details') {
  return (
    '<div class="card">' +
    '<label class="mb-md">Filter events' +
    '<input type="search" placeholder="' + esc(placeholder) + '" oninput="filterAuditTable(this.value)" />' +
    '</label>' +
    '<div class="w" id="audit-table-wrap">' + renderAuditRows(events) + '</div>' +
    '</div>'
  );
}

function filterAuditTable(query) {
  const user = currentUser();
  if (!user) return;
  const base = user.role === 'owner'
    ? DB.audit
    : DB.audit.filter((entry) => entry.u === user.id);
  const needle = String(query || '').trim().toLowerCase();
  const filtered = needle
    ? base.filter((e) =>
        [fmtTime(e.t), e.u, e.o, e.a, e.s].join(' ').toLowerCase().includes(needle)
      )
    : base;
  const wrap = $('#audit-table-wrap');
  if (wrap) wrap.innerHTML = renderAuditRows(filtered);
}
