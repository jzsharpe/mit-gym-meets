/*
 * Weekly task digest for the meet signup site.
 *
 * Runs in Google Apps Script under the Firebase project owner's Google account (free; mail is
 * sent from that Gmail). Every Monday morning it reads the checklists from Firestore and emails
 * each owner their overdue tasks plus the ones due in the next 7 days, grouped by meet.
 *
 * Who gets what:
 *   "Meet coords" tasks  → every meet coordinator with an email (Coordinator → This season's roles)
 *   "Exec" tasks         → the exec list address set on the site (default gymnastics-officers@mit.edu)
 *   "Treasurers" / "Social chair" tasks → the people in that role who have an email
 *   tasks owned by one person (e.g. "Bella") → that person, if they have an email
 *   anything left with nobody to send it to → the meet coordinators
 *
 * The on/off switch is on the site: Coordinator → Season → Weekly task emails.
 * Setup steps are in README.md ("Weekly task emails").
 */

var PROJECT_ID = 'mit-gym-meets-b0dc8';
var SITE_URL = 'https://jzsharpe.github.io/mit-gym-meets/';
var DEFAULT_EXEC_EMAIL = 'gymnastics-officers@mit.edu';
var DAYS_AHEAD = 7;
// Shown as the sender's name; replies go to the exec list.
var SENDER_NAME = 'MIT Gymnastics Exec';

// ---------------- Apps Script entry points ----------------

// The weekly run (the trigger calls this). Does nothing while emails are switched off on the site.
function sendWeeklyDigest() {
  var data = loadData();
  if (!(data.settings.digest && data.settings.digest.on)) { console.log('Weekly task emails are switched off on the site.'); return; }
  var mails = buildDigests(data, todayStr(), SITE_URL);
  mails.forEach(function (m) {
    MailApp.sendEmail({ to: m.to.join(','), subject: m.subject, htmlBody: m.html, body: m.text, name: SENDER_NAME, replyTo: m.replyTo });
  });
  console.log('Sent ' + mails.length + ' digest(s): ' + mails.map(function (m) { return m.to.join(', '); }).join(' | '));
}

// Try it out: sends every digest that would go out this week to you only, whether or not
// emails are switched on.
function sendSampleToMe() {
  var me = Session.getActiveUser().getEmail();
  var mails = buildDigests(loadData(), todayStr(), SITE_URL);
  if (!mails.length) { console.log('Nothing overdue or due in the next week, so no emails would go out.'); return; }
  mails.forEach(function (m) {
    MailApp.sendEmail({ to: me, subject: '[Sample for ' + m.to.join(', ') + '] ' + m.subject, htmlBody: m.html, body: m.text, name: SENDER_NAME, replyTo: m.replyTo });
  });
  console.log('Sent ' + mails.length + ' sample(s) to ' + me);
}

// Run once: schedules sendWeeklyDigest for Monday mornings (8–9am in the script's time zone).
function installWeeklyTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sendWeeklyDigest') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sendWeeklyDigest').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
  console.log('Weekly digest scheduled for Mondays, 8–9am.');
}

// ---------------- Reading Firestore ----------------

function loadData() {
  var pub = getDoc('config/public') || {};
  var priv = getDoc('config/private') || {};
  return {
    meets: listDocs('meets'),
    tasks: listDocs('tasks'),
    roles: priv.roles || [],
    settings: pub.settings || {}
  };
}

function fsUrl(path) {
  return 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/' + path;
}
function fsGet(url) {
  var res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error('Firestore said ' + res.getResponseCode() + ': ' + res.getContentText());
  return JSON.parse(res.getContentText());
}
function getDoc(path) {
  var d = fsGet(fsUrl(path));
  return d ? fromFields(d.fields || {}) : null;
}
function listDocs(collection) {
  var out = [], token = '';
  do {
    var page = fsGet(fsUrl(collection) + '?pageSize=300' + (token ? '&pageToken=' + encodeURIComponent(token) : '')) || {};
    (page.documents || []).forEach(function (d) {
      var row = fromFields(d.fields || {});
      row.id = d.name.split('/').pop();
      out.push(row);
    });
    token = page.nextPageToken || '';
  } while (token);
  return out;
}
function fromFields(fields) {
  var o = {};
  Object.keys(fields).forEach(function (k) { o[k] = fromValue(fields[k]); });
  return o;
}
function fromValue(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  return null;
}

// ---------------- Building the emails (no Apps Script calls below here) ----------------

var GROUP_OF_ROLE = { coord: 'Meet coords', treas: 'Treasurers', social: 'Social chair' };
var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function todayStr() {
  var d = new Date();
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function parseDay(s) { var p = String(s).slice(0, 10).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function addDays(s, n) {
  var d = parseDay(s); d.setDate(d.getDate() + n);
  return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
}
function daysBetween(a, b) { return Math.round((parseDay(b) - parseDay(a)) / 86400000); }
function fmtDay(s) { var d = parseDay(s); return DAYS[d.getDay()] + ' ' + MONTHS[d.getMonth()] + ' ' + d.getDate(); }
function taskDue(t, meet) {
  if (t.due) return t.due;
  if (meet && meet.start && t.daysBefore !== '' && t.daysBefore != null) return addDays(meet.start, -Number(t.daysBefore));
  return '';
}
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function lc(s) { return String(s || '').trim().toLowerCase(); }

// data: { meets, tasks, roles, settings } → [{ to: [emails], subject, html, text }]
function buildDigests(data, today, siteUrl) {
  var meets = {};
  data.meets.forEach(function (m) { meets[m.id] = m; });
  var horizon = addDays(today, DAYS_AHEAD);
  var digest = data.settings.digest || {};
  var execEmail = lc(digest.execEmail) || DEFAULT_EXEC_EMAIL;

  // Tasks that are open and overdue or due within the week
  var due = [];
  data.tasks.forEach(function (t) {
    if (t.status === 'done' || t.status === 'skip') return;
    var meet = t.meetId === 'season' ? null : meets[t.meetId];
    if (t.meetId !== 'season' && (!meet || meet.archived === true || meet.archived === 'true')) return;
    var d = taskDue(t, meet);
    if (!d || d > horizon) return;
    due.push({ t: t, meet: meet, due: d });
  });

  // Who owns what: email → { owners: { name: true }, coord: bool }
  var people = {};
  var add = function (email, owner, isCoord) {
    email = lc(email); if (!email) return;
    var p = people[email] = people[email] || { owners: {}, coord: false };
    p.owners[owner] = true;
    if (isCoord) p.coord = true;
  };
  (data.roles || []).forEach(function (r) {
    if (!r.email) return;
    if (r.name) add(r.email, r.name, r.role === 'coord');
    if (GROUP_OF_ROLE[r.role]) add(r.email, GROUP_OF_ROLE[r.role], r.role === 'coord');
  });
  add(execEmail, 'Exec', false);

  // Tasks nobody would get go to the meet coordinators
  var owned = {};
  Object.keys(people).forEach(function (e) { Object.keys(people[e].owners).forEach(function (o) { owned[o] = true; }); });

  // One email per address (one email address can hold several roles)
  var mails = [];
  Object.keys(people).sort().forEach(function (email) {
    var p = people[email];
    var mine = due.filter(function (x) { return p.owners[x.t.owner] || (p.coord && !owned[x.t.owner]); });
    if (!mine.length) return;
    mails.push(renderDigest([email], mine, today, siteUrl, Object.keys(p.owners), execEmail));
  });
  return mails;
}

function renderDigest(to, items, today, siteUrl, owners, replyTo) {
  var overdue = items.filter(function (x) { return x.due < today; });
  var soon = items.filter(function (x) { return x.due >= today; });
  var subject = 'Meet tasks: ' + [overdue.length ? overdue.length + ' overdue' : '', soon.length ? soon.length + ' due this week' : '']
    .filter(Boolean).join(', ');

  var html = '<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1a1a1a;max-width:640px">' +
    '<h1 style="font-size:20px;margin:0 0 4px">Your meet tasks this week</h1>' +
    '<p style="color:#555;margin:0 0 18px">Week of ' + fmtDay(today) + ' · for ' + esc(owners.join(', ')) + '</p>';
  var text = 'Your meet tasks this week (week of ' + fmtDay(today) + ')\n';

  var section = function (title, color, list) {
    if (!list.length) return;
    html += '<h2 style="font-size:16px;margin:22px 0 8px;padding:6px 10px;border-radius:6px;background:' + color.bg + ';color:' + color.fg + '">' +
      esc(title) + ' (' + list.length + ')</h2>';
    text += '\n== ' + title + ' (' + list.length + ') ==\n';
    groupByEvent(list).forEach(function (g) {
      var link = siteUrl + (g.meet ? '#/coord/meet/' + g.meet.id + '/checklist' : '#/coord/season-tasks');
      html += '<h3 style="font-size:15px;margin:14px 0 6px">' + esc(g.name) +
        ' <a href="' + esc(link) + '" style="font-size:13px;font-weight:normal;color:#a31f34">Open checklist →</a></h3>' +
        '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse;width:100%">';
      text += '\n' + g.name + ' — ' + link + '\n';
      g.items.forEach(function (x) {
        var late = x.due < today ? daysBetween(x.due, today) : 0;
        var ahead = daysBetween(today, x.due);
        var when = late ? (late === 1 ? '1 day overdue' : late + ' days overdue') : ahead === 0 ? 'Due today' : ahead === 1 ? 'Due tomorrow' : 'In ' + ahead + ' days';
        html += '<tr><td style="padding:6px 10px 6px 0;border-bottom:1px solid #efede8;white-space:nowrap;vertical-align:top;color:' + (late ? '#a31f34' : '#555') +
          ';font-weight:' + (late ? 'bold' : 'normal') + '">' + fmtDay(x.due) + '</td>' +
          '<td style="padding:6px 10px 6px 0;border-bottom:1px solid #efede8;vertical-align:top">' + esc(x.t.title) +
          (x.t.status === 'doing' ? ' <span style="font-size:12px;background:#fff1dd;color:#7a4a00;border-radius:8px;padding:1px 6px">In progress</span>' : '') +
          (x.t.note ? '<div style="font-size:12px;color:#6b6760">' + esc(x.t.note) + '</div>' : '') + '</td>' +
          '<td style="padding:6px 0;border-bottom:1px solid #efede8;white-space:nowrap;vertical-align:top;font-size:12px;color:#6b6760">' + esc(x.t.owner) + '<br>' + when + '</td></tr>';
        text += '  - ' + fmtDay(x.due) + ': ' + x.t.title + ' [' + x.t.owner + '] ' + (x.t.status === 'doing' ? '(in progress) ' : '') + '— ' + when + '\n';
      });
      html += '</table>';
    });
  };
  section('Overdue', { bg: '#fbedef', fg: '#7a1626' }, overdue);
  section('Due in the next ' + DAYS_AHEAD + ' days', { bg: '#eef7f1', fg: '#155c34' }, soon);

  html += '<p style="color:#6b6760;font-size:12px;margin-top:24px">Mark tasks done on the checklist and they drop off next week’s email. ' +
    'Coordinators can switch these emails off at <a href="' + esc(siteUrl + '#/coord') + '" style="color:#a31f34">Coordinator → Season</a>.</p></div>';
  text += '\nMark tasks done on the checklist and they drop off next week\'s email.\n';
  return { to: to, subject: subject, html: html, text: text, replyTo: replyTo };
}

// Group by meet; meets with the earliest due task first, earliest tasks first within a meet.
function groupByEvent(list) {
  var groups = {};
  list.forEach(function (x) {
    var key = x.meet ? x.meet.id : 'season';
    var g = groups[key] = groups[key] || { meet: x.meet, name: x.meet ? x.meet.name + (x.meet.start ? ' (' + fmtDay(x.meet.start) + ')' : '') : 'Season-wide', items: [] };
    g.items.push(x);
  });
  var out = Object.keys(groups).map(function (k) { return groups[k]; });
  out.forEach(function (g) { g.items.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : (a.t.sort || 0) - (b.t.sort || 0); }); });
  out.sort(function (a, b) { return a.items[0].due < b.items[0].due ? -1 : a.items[0].due > b.items[0].due ? 1 : a.name.localeCompare(b.name); });
  return out;
}

if (typeof module !== 'undefined') module.exports = { buildDigests: buildDigests };
