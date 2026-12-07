// Talks to the data store. Two backends with the same interface:
//   - Sheets: the Apps Script web app in front of the team's Google Sheet (real use)
//   - Demo:   everything kept in this browser's localStorage (when APPS_SCRIPT_URL is empty)
/* global ML, google */

const CFG = window.MEET_CONFIG || {};
export const DEMO = !CFG.APPS_SCRIPT_URL;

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

// ---------------- Google sign-in (Sheets mode) ----------------
const TOKEN_KEY = 'mgm-id-token';

function decodeJwt(token) {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(decodeURIComponent(escape(atob(part))));
  } catch (e) { return null; }
}

function storedToken() {
  const t = sessionStorage.getItem(TOKEN_KEY);
  if (!t) return null;
  const p = decodeJwt(t);
  if (!p || p.exp * 1000 < Date.now() + 60000) { sessionStorage.removeItem(TOKEN_KEY); return null; }
  return t;
}

// ---------------- Public interface ----------------
export function currentUser() {
  if (DEMO) {
    try { return JSON.parse(localStorage.getItem(USER_KEY)); } catch (e) { return null; }
  }
  const t = storedToken();
  if (!t) return null;
  const p = decodeJwt(t);
  return { email: p.email, name: p.name || p.email };
}

export function demoSignIn(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function signOut() {
  if (DEMO) localStorage.removeItem(USER_KEY);
  else {
    sessionStorage.removeItem(TOKEN_KEY);
    try { google.accounts.id.disableAutoSelect(); } catch (e) { /* not loaded */ }
  }
}

// Renders the "Sign in with Google" button into `el`; calls onDone() after sign-in.
export function renderGoogleButton(el, onDone) {
  const start = () => {
    google.accounts.id.initialize({
      client_id: CFG.GOOGLE_CLIENT_ID,
      auto_select: true,
      callback: (resp) => { sessionStorage.setItem(TOKEN_KEY, resp.credential); onDone(); }
    });
    google.accounts.id.renderButton(el, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with' });
    google.accounts.id.prompt();
  };
  if (window.google && google.accounts && google.accounts.id) start();
  else {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = start;
    document.head.appendChild(s);
  }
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
  const idToken = storedToken();
  if (!idToken) throw new AuthError('Please sign in again.');
  const res = await fetch(CFG.APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, args, idToken })
  });
  const body = await res.json();
  if (body.auth) { sessionStorage.removeItem(TOKEN_KEY); throw new AuthError(body.error || 'Please sign in again.'); }
  if (!body.ok) throw new Error(body.error || 'Something went wrong.');
  return body.data;
}
