// Talks to the data store. Two backends with the same interface:
//   - Firebase: Google sign-in + a Firestore database (real use)
//   - Demo:     everything kept in this browser's localStorage (when config.js has no Firebase project)
/* global ML */

const CFG = window.MEET_CONFIG || {};
const FB_CFG = CFG.FIREBASE || {};
export const DEMO = !FB_CFG.projectId;

// ---------------- Demo backend ----------------
const DB_KEY = 'mgm-demo-db-v2';
const USER_KEY = 'mgm-demo-user';

function loadDemoDb() {
  let data;
  try { data = JSON.parse(localStorage.getItem(DB_KEY)); } catch (e) { data = null; }
  if (!data) data = {};
  ML.TABLES.forEach((t) => { if (!Array.isArray(data[t])) data[t] = []; });
  const db = {
    all: (t) => data[t],
    put: (t, row) => {
      const i = data[t].findIndex((r) => r.id === row.id);
      if (i >= 0) data[t][i] = row; else data[t].push(row);
    },
    del: (t, id) => { data[t] = data[t].filter((r) => r.id !== id); },
    save: () => localStorage.setItem(DB_KEY, JSON.stringify(data))
  };
  if (ML.seed(db)) db.save();
  return db;
}

export function resetDemo() {
  localStorage.removeItem(DB_KEY);
}

// ---------------- Firebase ----------------
const V = '10.14.1';
let fb = null; // { auth, store, A (auth module), F (firestore module) }

// Resolves once we know whether someone is already signed in.
export const authReady = DEMO ? Promise.resolve() : (async () => {
  const [{ initializeApp }, A, F] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`)
  ]);
  const app = initializeApp(FB_CFG);
  const store = F.initializeFirestore(app, { localCache: F.persistentLocalCache() });
  fb = { auth: A.getAuth(app), store, A, F };
  await new Promise((resolve) => { const off = A.onAuthStateChanged(fb.auth, () => { off(); resolve(); }); });
})();

// ---------------- Public interface ----------------
export function currentUser() {
  if (DEMO) {
    try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch (e) { return null; }
  }
  const u = fb && fb.auth.currentUser;
  return u ? { email: u.email, name: u.displayName || u.email } : null;
}

export function demoSignIn(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function signOut() {
  coordCache = null;
  if (DEMO) localStorage.removeItem(USER_KEY);
  else fb.A.signOut(fb.auth);
}

// Renders a "Sign in with Google" button into `el`; calls onDone() after sign-in.
export function renderGoogleButton(el, onDone) {
  el.innerHTML = '';
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'btn primary';
  b.textContent = 'Sign in with Google';
  const msg = document.createElement('p');
  msg.className = 'muted';
  b.onclick = async () => {
    msg.textContent = '';
    try {
      const provider = new fb.A.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await fb.A.signInWithPopup(fb.auth, provider);
      onDone();
    } catch (e) {
      if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') msg.textContent = 'Sign-in didn’t work: ' + (e.message || e.code);
    }
  };
  el.append(b, msg);
}

export class AuthError extends Error {}

// call('bootstrap'), call('saveSignup', {...}) …
export async function call(action, args = {}) {
  if (DEMO) {
    const db = loadDemoDb();
    const u = currentUser();
    if (!u) throw new AuthError('Please sign in.');
    const user = { email: ML.lc(u.email), name: u.name, isCoord: !!u.isCoord };
    const result = ML.api(db, user)[action](args);
    db.save();
    await new Promise((r) => setTimeout(r, 120));
    return ML.copy(result === undefined ? null : result);
  }
  await authReady;
  if (!fb.auth.currentUser) throw new AuthError('Please sign in again.');
  if (!actions[action]) throw new Error('Unknown action.');
  try {
    const result = await actions[action](args);
    return ML.copy(result === undefined ? null : result);
  } catch (e) {
    if (e && e.code === 'permission-denied') throw new Error('You don’t have permission to do that. If signups just closed, message a meet coordinator.');
    throw e;
  }
}

// ---------------- Firestore storage ----------------
// Collections: meets, tasks, templates, signups (full, private), roster (team-visible copy of each signup),
// config/public { roles (no emails), settings }, config/private { roles (with emails), coordEmails }.
const JSON_FIELDS = ['questions', 'answers', 'tasks']; // stored as JSON text (Firestore can't hold lists of lists)

function toDoc(table, row) {
  const d = {};
  Object.keys(row).forEach((k) => {
    const v = row[k];
    if (v === undefined) return;
    d[k] = JSON_FIELDS.includes(k) && v !== null && typeof v === 'object' ? JSON.stringify(v) : v;
  });
  if (table === 'meets') {
    // What the security rules check before letting someone sign up or withdraw.
    const end = row.lateDeadline || row.deadline;
    d.signupOpen = row.status === 'open' && !row.archived;
    d.closesAt = fb.F.Timestamp.fromDate(end ? new Date(end + 'T23:59:59') : new Date('2100-01-01T00:00:00'));
  }
  return d;
}

function fromDoc(snap) {
  const d = { ...snap.data() };
  JSON_FIELDS.forEach((k) => { if (typeof d[k] === 'string') { try { d[k] = JSON.parse(d[k]); } catch (e) { /* leave as text */ } } });
  delete d.signupOpen; delete d.closesAt;
  if (!d.id) d.id = snap.id;
  return d;
}

const col = (name) => fb.F.collection(fb.store, name);
const ref = (name, id) => fb.F.doc(fb.store, name, id);
const getAll = async (q) => (await fb.F.getDocs(q)).docs.map(fromDoc);
const getOne = async (name, id) => { const s = await fb.F.getDoc(ref(name, id)); return s.exists() ? fromDoc(s) : null; };

async function commit(writes) { // writes: [['set'|'del', table, id, row?]]
  for (let i = 0; i < writes.length; i += 400) {
    const batch = fb.F.writeBatch(fb.store);
    writes.slice(i, i + 400).forEach(([op, table, id, row]) => {
      if (op === 'set') batch.set(ref(table, id), toDoc(table, row));
      else batch.delete(ref(table, id));
    });
    await batch.commit();
  }
}

// Coordinators are whoever may read config/private (the security rules decide).
let coordCache = null; // { email, isCoord, priv }
async function access() {
  const u = fb.auth.currentUser;
  if (coordCache && coordCache.email === u.email) return coordCache;
  let priv = null, isCoord = false;
  try {
    const s = await fb.F.getDoc(ref('config', 'private'));
    isCoord = true;
    priv = s.exists() ? s.data() : null;
  } catch (e) {
    if (e.code !== 'permission-denied') throw e;
  }
  coordCache = { email: u.email, isCoord, priv };
  return coordCache;
}

async function me() {
  const u = fb.auth.currentUser;
  const a = await access();
  return { uid: u.uid, email: ML.lc(u.email), name: u.displayName || u.email, isCoord: a.isCoord };
}

function requireCoord(user) { if (!user.isCoord) throw new Error('Only meet coordinators can do that.'); }

// Runs one of the shared handlers in logic.js against an in-memory copy of some tables, then saves what changed.
async function runShared(action, args, tables) {
  const user = await me();
  requireCoord(user);
  const data = {};
  await Promise.all(tables.map(async (t) => { data[t] = await getAll(col(t)); }));
  const writes = new Map();
  const db = {
    all: (t) => data[t] || [],
    put: (t, row) => {
      data[t] = data[t] || [];
      const i = data[t].findIndex((r) => r.id === row.id);
      if (i >= 0) data[t][i] = row; else data[t].push(row);
      writes.set(t + '/' + row.id, ['set', t, row.id, row]);
    },
    del: (t, id) => { data[t] = (data[t] || []).filter((r) => r.id !== id); writes.set(t + '/' + id, ['del', t, id]); }
  };
  const result = ML.api(db, user)[action](args);
  await commit([...writes.values()]);
  return result;
}

// First coordinator sign-in on an empty database: fill in this season.
async function seed() {
  const data = {};
  const db = {
    all: (t) => data[t] || [],
    put: (t, row) => { (data[t] = data[t] || []).push(row); },
    del: () => {}
  };
  ML.seed(db);
  const roles = db.all('roles');
  const settings = {};
  db.all('settings').forEach((r) => { settings[r.id] = r.value; });
  await commit([...db.all('meets').map((m) => ['set', 'meets', m.id, m]), ...db.all('tasks').map((t) => ['set', 'tasks', t.id, t])]);
  await savePeople(roles, settings);
}

async function savePeople(roles, settings) {
  const clean = roles.map((r) => ({ id: r.id || ML.uid('r'), role: r.role, name: String(r.name || '').trim(), email: ML.lc(r.email) }));
  const coordEmails = clean.filter((r) => r.role === 'coord' && r.email).map((r) => r.email);
  await fb.F.setDoc(ref('config', 'private'), { roles: clean, coordEmails });
  const pub = { roles: clean.map(({ id, role, name }) => ({ id, role, name })) };
  if (settings) pub.settings = settings;
  await fb.F.setDoc(ref('config', 'public'), pub, { merge: true });
  coordCache = null;
  return clean;
}

const sigId = (meetId, uid) => meetId + '__' + uid;
const mineQuery = (user, meetId) => fb.F.query(col('signups'), fb.F.where('email', '==', user.email),
  ...(meetId ? [fb.F.where('meetId', '==', meetId)] : []));
// My entry for a meet: one I made, or one a coordinator added under my email.
const findMine = async (user, meetId) => (await getAll(mineQuery(user, meetId)))[0] || null;
const sharedAnswers = (meet, answers) => {
  const out = {};
  (meet.questions || []).forEach((q) => { if (!q.private && answers[q.id] !== undefined) out[q.id] = answers[q.id]; });
  return out;
};

function checkOpen(meet, user, verb) {
  const st = ML.signupState(meet);
  if (user.isCoord || st === 'open' || st === 'late') return st;
  if (verb === 'withdraw') throw new Error('Signups are closed, so message a meet coordinator to be taken off.');
  throw new Error(st === 'soon' ? 'Signups for this meet aren’t open yet.' : 'Signups for this meet are closed. Message a meet coordinator.');
}

async function meetById(id) {
  const m = await getOne('meets', id);
  if (!m) throw new Error('That meet no longer exists.');
  return m;
}

const actions = {
  async bootstrap() {
    const user = await me();
    let meets = await getAll(col('meets'));
    if (!meets.length && user.isCoord) { await seed(); meets = await getAll(col('meets')); }
    const [pub, roster, own] = await Promise.all([getOne('config', 'public'), getAll(col('roster')), getAll(mineQuery(user))]);
    const counts = {}, mine = {};
    roster.forEach((r) => { counts[r.meetId] = (counts[r.meetId] || 0) + 1; });
    own.forEach((s) => { mine[s.meetId] = true; });
    const priv = (await access()).priv;
    const roles = user.isCoord && priv ? priv.roles : (pub && pub.roles) || [];
    meets = meets.filter((m) => !m.archived).sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'));
    const { uid, ...meOut } = user;
    return { me: meOut, meets, counts, mine, roles, settings: (pub && pub.settings) || {}, today: ML.todayStr() };
  },

  async roster({ meetId }) {
    const user = await me();
    const meet = await meetById(meetId);
    const byMeet = (name) => fb.F.query(col(name), fb.F.where('meetId', '==', meetId));
    let rows;
    if (user.isCoord) {
      rows = (await getAll(byMeet('signups'))).map((s) => ({ ...s, mine: s.email === user.email }));
    } else {
      const [pubRows, own] = await Promise.all([getAll(byMeet('roster')), findMine(user, meetId)]);
      rows = pubRows.map((r) => (own && r.id === own.id ? { ...own, mine: true } : { ...r, mine: false }));
    }
    rows.sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
    return {
      meet,
      signups: rows.map((s, i) => (user.isCoord || s.mine
        ? { id: s.id, name: s.name, email: s.email, answers: s.answers || {}, createdAt: s.createdAt, updatedAt: s.updatedAt, mine: s.mine }
        : { id: 'r' + i, name: s.name, answers: s.answers || {}, createdAt: s.createdAt, mine: false }))
    };
  },

  async mySignup({ meetId }) {
    return findMine(await me(), meetId);
  },

  async saveSignup({ meetId, name, answers: given }) {
    const user = await me();
    const meet = await meetById(meetId);
    const st = checkOpen(meet, user, 'save');
    name = String(name || '').trim();
    if (!name) throw new Error('Please enter your name.');
    const answers = {};
    (meet.questions || []).forEach((q) => { if (given && given[q.id] !== undefined && ML.isVisible(q, given)) answers[q.id] = given[q.id]; });
    const shared = sharedAnswers(meet, answers);
    const prev = await findMine(user, meetId);
    const id = prev ? prev.id : sigId(meetId, user.uid);
    const now = new Date().toISOString();
    const row = { id, meetId, uid: user.uid, email: user.email, name, answers,
      createdAt: prev ? prev.createdAt : now, updatedAt: now, late: prev ? !!prev.late : st === 'late' };
    await commit([
      ['set', 'signups', id, row],
      ['set', 'roster', id, { meetId, uid: user.uid, name, answers: shared, createdAt: row.createdAt, updatedAt: now }]
    ]);
    return row;
  },

  async withdraw({ meetId }) {
    const user = await me();
    checkOpen(await meetById(meetId), user, 'withdraw');
    const prev = await findMine(user, meetId);
    if (prev) await commit([['del', 'signups', prev.id], ['del', 'roster', prev.id]]);
    return true;
  },

  // ----- coordinator only -----
  async coordGetSignup({ id }) {
    requireCoord(await me());
    return getOne('signups', id);
  },

  // Add someone, or change anyone's entry (any time, even after signups close).
  async coordSaveSignup({ meetId, id, name, email, answers: given }) {
    requireCoord(await me());
    const meet = await meetById(meetId);
    name = String(name || '').trim();
    if (!name) throw new Error('Please enter their name.');
    let prev = id ? await getOne('signups', id) : null;
    if (id && !prev) throw new Error('That entry no longer exists.');
    email = prev ? prev.email : ML.lc(email);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error('Please enter their Google email, so the entry is theirs when they sign in.');
    if (!prev) {
      const dup = await findMine({ email }, meetId);
      if (dup) throw new Error(dup.name + ' is already signed up for this meet. Use Edit on their row instead.');
    }
    const answers = {};
    (meet.questions || []).forEach((q) => { if (given && given[q.id] !== undefined && ML.isVisible(q, given)) answers[q.id] = given[q.id]; });
    const now = new Date().toISOString();
    const sid = prev ? prev.id : meetId + '__add_' + ML.uid('s');
    const row = { id: sid, meetId, uid: prev ? prev.uid || '' : '', email, name, answers,
      createdAt: prev ? prev.createdAt : now, updatedAt: now, late: prev ? !!prev.late : ML.signupState(meet) === 'late' };
    await commit([
      ['set', 'signups', sid, row],
      ['set', 'roster', sid, { meetId, uid: row.uid, name, answers: sharedAnswers(meet, answers), createdAt: row.createdAt, updatedAt: now }]
    ]);
    return row;
  },

  async coordWithdraw({ id }) {
    requireCoord(await me());
    await commit([['del', 'signups', id], ['del', 'roster', id]]);
    return true;
  },

  // ----- coordinator only (shared logic in logic.js) -----
  saveMeet: (a) => runShared('saveMeet', a, a.meet && a.meet.id ? ['meets'] : ['meets', 'templates']),
  archiveMeet: (a) => runShared('archiveMeet', a, ['meets']),
  tasks: async ({ meetId }) => {
    requireCoord(await me());
    const list = await getAll(fb.F.query(col('tasks'), fb.F.where('meetId', '==', meetId)));
    return list.sort((x, y) => (x.sort || 0) - (y.sort || 0));
  },
  allTasks: (a) => runShared('allTasks', a, ['tasks']),
  saveTask: async ({ task }) => {
    requireCoord(await me());
    if (!task.id) {
      const same = await getAll(fb.F.query(col('tasks'), fb.F.where('meetId', '==', task.meetId)));
      task = { ...task, id: ML.uid('t'), status: task.status || 'todo',
        sort: same.length ? Math.max(...same.map((x) => x.sort || 0)) + 1 : 0 };
    }
    await commit([['set', 'tasks', task.id, task]]);
    return task;
  },
  deleteTask: async ({ taskId }) => {
    requireCoord(await me());
    await commit([['del', 'tasks', taskId]]);
    return true;
  },
  templates: (a) => runShared('templates', a, ['templates']),
  saveTemplate: (a) => runShared('saveTemplate', a, ['templates']),

  async saveRoles({ roles }) {
    requireCoord(await me());
    return savePeople(roles || []);
  },

  async saveSettings({ settings }) {
    requireCoord(await me());
    const pub = (await getOne('config', 'public')) || {};
    const next = { ...(pub.settings || {}), ...(settings || {}) };
    await fb.F.setDoc(ref('config', 'public'), { settings: next }, { merge: true });
    return next;
  }
};
