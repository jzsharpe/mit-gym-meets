/**
 * MIT Gymnastics meet signups — Google Sheets backend.
 *
 * Paste this file as "Code.gs" and ../logic.js as "Logic.gs" into the Apps Script project
 * attached to the team's Google Sheet. README.md has the step-by-step setup.
 *
 * Script properties (Project Settings → Script properties):
 *   GOOGLE_CLIENT_ID   the OAuth client ID the website uses for "Sign in with Google"  (required)
 *   ADMIN_EMAILS       optional, comma-separated emails that always have coordinator access
 */

var SHEETS = {
  meets: ['id', 'name', 'type', 'start', 'end', 'time', 'location', 'disciplines', 'status', 'deadline', 'lateDeadline', 'intro', 'questions', 'archived', 'updatedAt'],
  signups: ['id', 'meetId', 'email', 'name', 'answers', 'createdAt', 'updatedAt', 'late'],
  tasks: ['id', 'meetId', 'title', 'daysBefore', 'due', 'owner', 'status', 'note', 'sort'],
  roles: ['id', 'role', 'name', 'email'],
  templates: ['id', 'questions', 'tasks'],
  settings: ['id', 'value']
};

// ---------- Run once from the editor: creates the tabs and fills in this season ----------
function setup() {
  var db = sheetDb();
  Object.keys(SHEETS).forEach(function (name) { db.all(name); }); // creates any missing tab
  var seeded = ML.seed(db);
  db.flush();
  Logger.log(seeded ? 'Created the tabs and added the 2026–27 season.' : 'Tabs already have meets — nothing added.');
}

// ---------- Web app entry points ----------
function doGet() {
  return json({ ok: true, message: 'MIT Gymnastics meets backend is running.' });
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json({ ok: false, error: 'Bad request.' }); }

  var who = verifyToken(req.idToken);
  if (!who) return json({ ok: false, auth: true, error: 'Please sign in again.' });

  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var db = sheetDb();
    var admins = (prop('ADMIN_EMAILS') || '').split(',').concat([Session.getEffectiveUser().getEmail()]);
    var user = { email: ML.lc(who.email), name: who.name || who.email, isCoord: ML.isCoordinator(db, who.email, admins) };
    var handlers = ML.api(db, user);
    if (!handlers[req.action]) return json({ ok: false, error: 'Unknown action.' });
    var data = handlers[req.action](req.args || {});
    db.flush();
    return json({ ok: true, data: data === undefined ? null : data });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

// ---------- Google sign-in check ----------
// The website sends the ID token Google gave it; we ask Google whether it's genuine and meant for our site.
function verifyToken(token) {
  if (!token) return null;
  var cache = CacheService.getScriptCache();
  var key = 'tok_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) return null;
  var info = JSON.parse(res.getContentText());
  if (info.aud !== prop('GOOGLE_CLIENT_ID')) return null;
  if (String(info.email_verified) !== 'true') return null;
  if (Number(info.exp) * 1000 < Date.now()) return null;
  var who = { email: info.email, name: info.name || info.email };
  var ttl = Math.max(60, Math.min(3000, Number(info.exp) - Math.floor(Date.now() / 1000) - 60));
  cache.put(key, JSON.stringify(who), ttl);
  return who;
}

// ---------- The sheet as a tiny database ----------
// Each table is one tab with a header row. Lists and objects are stored as JSON text.
function sheetDb() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var cache = {}, dirty = {};

  function tab(name) {
    var sh = ss.getSheetByName(name);
    if (!sh) {
      sh = ss.insertSheet(name);
      sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    return sh;
  }
  function load(name) {
    if (cache[name]) return cache[name];
    var sh = tab(name);
    var values = sh.getDataRange().getValues();
    var head = values.shift() || SHEETS[name];
    cache[name] = values.filter(function (r) { return r[0] !== ''; }).map(function (r) {
      var o = {};
      head.forEach(function (h, i) { o[h] = decode(r[i], h); });
      return o;
    });
    return cache[name];
  }
  // Cells are stored as plain text, so true/false and numbers come back as text: turn them back.
  var BOOL_COLS = { archived: 1, late: 1 }, NUM_COLS = { daysBefore: 1, sort: 1 };
  function decode(v, col) {
    if (v instanceof Date) return Utilities.formatDate(v, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    if (typeof v === 'string' && /^[\[{]/.test(v)) { try { return JSON.parse(v); } catch (e) { return v; } }
    if (BOOL_COLS[col]) return v === true || String(v).toLowerCase() === 'true';
    if (NUM_COLS[col]) return v === '' || v === null ? '' : Number(v);
    return v;
  }
  function encode(v) {
    if (v === undefined || v === null) return '';
    if (typeof v === 'object') return JSON.stringify(v);
    return v;
  }
  return {
    all: function (name) { return load(name); },
    put: function (name, row) {
      var rows = load(name);
      var i = -1;
      for (var k = 0; k < rows.length; k++) if (rows[k].id === row.id) { i = k; break; }
      if (i >= 0) rows[i] = row; else rows.push(row);
      dirty[name] = true;
    },
    del: function (name, id) {
      cache[name] = load(name).filter(function (r) { return r.id !== id; });
      dirty[name] = true;
    },
    flush: function () {
      Object.keys(dirty).forEach(function (name) {
        var sh = tab(name), cols = SHEETS[name], rows = cache[name];
        var last = sh.getLastRow();
        if (last > 1) sh.getRange(2, 1, last - 1, cols.length).clearContent();
        if (rows.length) {
          // Plain text format keeps dates like 2027-02-06 from being turned into Date cells.
          var range = sh.getRange(2, 1, rows.length, cols.length);
          range.setNumberFormat('@');
          range.setValues(rows.map(function (r) { return cols.map(function (c) { return encode(r[c]); }); }));
        }
      });
      dirty = {};
    }
  };
}

function prop(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
