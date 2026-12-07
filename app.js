// App shell, sign-in and the team screens (meet list, signup form, who's going).
/* global ML */
import { html, render, useState, useEffect, useRef } from './vendor/preact-htm.js';
import { call, currentUser, demoSignIn, signOut, renderGoogleButton, resetDemo, DEMO, AuthError, authReady } from './api.js';
import { fmtDate, fmtRange, dateBlock, stateText, typeShort, Toast, QuestionField, validate, answerText, competingDisciplines, downloadCsv, useId } from './util.js';
import { SeasonPage, MeetEditPage, ChecklistPage } from './coord.js';

const CFG = window.MEET_CONFIG || {};

function useHash() {
  const [h, setH] = useState(location.hash.replace(/^#\/?/, ''));
  useEffect(() => {
    const f = () => { setH(location.hash.replace(/^#\/?/, '')); window.scrollTo(0, 0); };
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return h.split('?')[0].split('/').filter(Boolean);
}
export const go = (path) => { location.hash = '#/' + path; };

// ---------------- Shell ----------------
function App() {
  const [user, setUser] = useState(currentUser());
  const [boot, setBoot] = useState(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const route = useHash();

  const reload = async () => {
    try { const b = await call('bootstrap'); ML.setLevels(b.settings && b.settings.levels); setBoot(b); setError(''); }
    catch (e) {
      if (e instanceof AuthError) { setUser(null); setBoot(null); }
      else setError(e.message);
    }
  };
  useEffect(() => { if (user) reload(); }, [user]);

  if (!user) return html`<${SignIn} onDone=${() => setUser(currentUser())} />`;
  if (error) return html`<${Header} me=${user} route=${route} onSignOut=${() => { signOut(); setUser(null); }} />
    <main><div class="note bad">Couldn't load the meets: ${error}</div><button class="btn ghost" onClick=${reload}>Try again</button></main>`;
  if (!boot) return html`<${Header} me=${user} route=${route} /><main><p class="muted">Loading meets…</p></main>`;

  const ctx = { boot, me: boot.me, reload, notify: setToast };
  const [a, b, c, d] = route;
  let page;
  if (!a) page = html`<${MeetList} ...${ctx} />`;
  else if (a === 'meet' && b && c === 'roster') page = html`<${RosterPage} ...${ctx} meetId=${b} />`;
  else if (a === 'meet' && b && c === 'entry' && d) page = boot.me.isCoord
    ? html`<${SignupPage} ...${ctx} meetId=${b} entryId=${decodeURIComponent(d)} key=${d} />`
    : html`<main><div class="note bad">Only meet coordinators can edit other people's entries.</div><a class="back" href="#/">← All meets</a></main>`;
  else if (a === 'meet' && b) page = html`<${SignupPage} ...${ctx} meetId=${b} />`;
  else if (a === 'coord' && !boot.me.isCoord) page = html`<main><div class="note bad">Only meet coordinators can open this page. Ask a coordinator to add your email on the Season page.</div><a class="back" href="#/">← All meets</a></main>`;
  else if (a === 'coord' && b === 'meet' && c && d === 'checklist') page = html`<${ChecklistPage} ...${ctx} meetId=${c} />`;
  else if (a === 'coord' && b === 'meet' && c) page = html`<${MeetEditPage} ...${ctx} meetId=${c} />`;
  else if (a === 'coord' && b === 'season-tasks') page = html`<${ChecklistPage} ...${ctx} meetId="season" />`;
  else if (a === 'coord') page = html`<${SeasonPage} ...${ctx} />`;
  else page = html`<main><p>Page not found.</p><a href="#/">Go to all meets</a></main>`;

  return html`<${Header} me=${boot.me} route=${route} onSignOut=${() => { signOut(); setUser(null); setBoot(null); }} />
    ${page}<${Toast} msg=${toast} onDone=${() => setToast('')} />`;
}

function Header({ me, route, onSignOut }) {
  const coordOn = route[0] === 'coord';
  return html`
    ${DEMO ? html`<div class="demo-bar">Demo mode — changes are saved in this browser only.
      <button type="button" onClick=${() => { if (confirm('Reset the demo data back to the starting season?')) { resetDemo(); location.reload(); } }}>Reset demo data</button></div>` : null}
    <header class="top"><div class="in">
      <a class="brand" href="#/">${CFG.TEAM_NAME || 'MIT Gymnastics'} <span>· Meets</span></a>
      <nav aria-label="Main">
        <a href="#/" class=${!coordOn ? 'on' : ''} aria-current=${!coordOn ? 'page' : null}>Meets</a>
        ${me && me.isCoord ? html`<a href="#/coord" class=${coordOn ? 'on' : ''} aria-current=${coordOn ? 'page' : null}>Coordinator</a>` : null}
      </nav>
      ${me ? html`<div class="who">Signed in as <strong>${me.name}</strong>${me.isCoord ? ' · coordinator' : ''}
        ${onSignOut ? html`<button type="button" onClick=${onSignOut}>Sign out</button>` : null}</div>` : null}
    </div></header>`;
}

function SignIn({ onDone }) {
  const ref = useRef();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [coord, setCoord] = useState(true);
  const nameId = useId('n'), emailId = useId('e');
  useEffect(() => { if (!DEMO && ref.current) renderGoogleButton(ref.current, onDone); }, []);
  return html`<${Header} route=${[]} />
    <main class="center"><div class="card signin">
      <div class="eyebrow">${CFG.SEASON_LABEL || ''}</div>
      <h1>Meet signups</h1>
      ${DEMO ? html`
        <p class="muted">Demo mode: pick any name to try the site. Nothing is shared with anyone.</p>
        <form class="stack" onSubmit=${(e) => { e.preventDefault(); if (!name.trim() || !email.trim()) return; demoSignIn({ name: name.trim(), email: email.trim(), isCoord: coord }); onDone(); }}>
          <div class="field"><label for=${nameId}>Your name</label><input id=${nameId} value=${name} onInput=${(e) => setName(e.target.value)} placeholder="First Last" /></div>
          <div class="field"><label for=${emailId}>Email</label><input id=${emailId} type="email" value=${email} onInput=${(e) => setEmail(e.target.value)} placeholder="you@mit.edu" /></div>
          <label class="toggle"><input type="checkbox" checked=${coord} onChange=${(e) => setCoord(e.target.checked)} /> Try it as a meet coordinator</label>
          <button class="btn primary" type="submit">Continue</button>
        </form>` : html`
        <p class="muted">Sign in with your Google account to sign up for meets and edit your entries.</p>
        <div ref=${ref}></div>`}
    </div></main>`;
}

// ---------------- Meet list ----------------
function MeetList({ boot, me }) {
  const [filter, setFilter] = useState('upcoming');
  const today = boot.today;
  const all = boot.meets;
  const needs = (m) => !boot.mine[m.id] && ['open', 'late'].includes(ML.signupState(m, today));
  const shown = all.filter((m) => {
    const past = (m.end || m.start) && (m.end || m.start) < today;
    if (filter === 'upcoming') return !past;
    if (filter === 'needs') return needs(m);
    if (filter === 'mine') return boot.mine[m.id];
    return true;
  });
  const signable = all.filter((m) => m.status !== 'none');
  const mineCount = signable.filter((m) => boot.mine[m.id]).length;
  const next = all.filter(needs).filter((m) => m.deadline).sort((a, b) => a.deadline.localeCompare(b.deadline))[0];
  const filters = [['upcoming', 'Upcoming'], ['needs', 'Needs my signup'], ['mine', 'My signups'], ['all', 'Whole season']];

  return html`<main>
    <div class="row between">
      <div class="stack">
        <div class="eyebrow">${CFG.SEASON_LABEL || ''}</div>
        <h1>Meet signups</h1>
        <p class="lede">Sign up for each meet before its deadline. You can edit your entry until signups close.</p>
      </div>
      <div class="row">
        <div class="stat"><div class="k">You're signed up for</div><div class="v">${mineCount} <span class="small muted" style="font-weight:500">of ${signable.length}</span></div></div>
        ${next ? html`<div class="stat" style="background:var(--red-bg);border-color:#f2c9d0"><div class="k" style="color:var(--red-dk)">Your next deadline</div>
          <div class="v" style="color:var(--red-dk)">${fmtDate(next.deadline, false)} <span class="small" style="font-weight:500">${next.name}</span></div></div>` : null}
      </div>
    </div>
    <div class="row">
      <div class="pills" role="group" aria-label="Filter meets">
        ${filters.map(([k, l]) => html`<button type="button" class=${'pill dark' + (filter === k ? ' on' : '')} aria-pressed=${filter === k} onClick=${() => setFilter(k)}>${l}</button>`)}
      </div>
      ${me.isCoord ? html`<a class="btn coord" style="margin-left:auto" href="#/coord">+ Add or remove meets</a>` : null}
    </div>
    <div class="stack" style="gap:12px">
      ${shown.length ? shown.map((m) => html`<${MeetRow} m=${m} boot=${boot} me=${me} />`) : html`<p class="muted">No meets here.</p>`}
    </div>
    <p class="small muted">${boot.settings.contact || ''}</p>
  </main>`;
}

function MeetRow({ m, boot, me }) {
  const db = dateBlock(m);
  const mine = boot.mine[m.id];
  const st = ML.signupState(m, boot.today);
  const s = stateText(m, mine, boot.today);
  const n = boot.counts[m.id] || 0;
  const past = (m.end || m.start) && (m.end || m.start) < boot.today;
  return html`<article class=${'meet' + (past ? ' past' : '')}>
    <div class="date"><div class="m">${db.m}</div><div class="d">${db.d}</div></div>
    <div class="info">
      <div class="row" style="gap:8px">
        <h2>${m.name}</h2>
        <span class=${'chip ' + m.type}>${typeShort(m.type)}</span>
        ${(m.disciplines || []).length ? html`<span class="chip line">${m.disciplines.join(' · ')}</span>` : null}
      </div>
      <div class="muted small">${[m.location, m.time].filter(Boolean).join(' · ')}</div>
    </div>
    <div class="state">
      <strong class=${s.cls}>${s.text}</strong>
      ${m.status !== 'none' ? html`<span>${n} signed up</span>` : null}
    </div>
    <div class="acts">
      ${me.isCoord ? html`<a class="btn coord sm" href=${'#/coord/meet/' + m.id}>Edit meet</a>` : null}
      ${m.status !== 'none' && n ? html`<a class="btn ghost sm" href=${'#/meet/' + m.id + '/roster'}>Who's going</a>` : null}
      ${mine ? html`<a class="btn mine sm" href=${'#/meet/' + m.id}>✓ Edit my entry</a>`
        : (st === 'open' || st === 'late') ? html`<a class="btn primary sm" href=${'#/meet/' + m.id}>Sign up</a>` : null}
    </div>
  </article>`;
}

// ---------------- Signup form ----------------
function MeetInfo({ meet, boot }) {
  const competing = ['away', 'home', 'regionals', 'nationals'].includes(meet.type);
  return html`<aside class="side info-dark">
    <span class=${'chip ' + meet.type} style="align-self:flex-start">${typeShort(meet.type)}</span>
    <h1 style="font-size:30px">${meet.name}</h1>
    <dl>
      <dt>When</dt><dd>${fmtRange(meet.start, meet.end)}${meet.time ? ' · ' + meet.time : ''}</dd>
      <dt>Where</dt><dd>${meet.location || 'TBA'}</dd>
      ${(meet.disciplines || []).length ? html`<dt>Events</dt><dd>${meet.disciplines.join(', ')}</dd>` : null}
      ${meet.deadline ? html`<dt>Deadline</dt><dd style="color:#f2a7b3;font-weight:600">${fmtDate(meet.deadline)}${meet.lateDeadline ? ' · late until ' + fmtDate(meet.lateDeadline, false) : ''}</dd>` : null}
    </dl>
    ${meet.intro ? html`<p>${meet.intro}</p>` : null}
    ${competing && boot.settings.points ? html`<p>${boot.settings.points}</p>` : null}
    ${boot.settings.contact ? html`<p>${boot.settings.contact}</p>` : null}
    ${boot.counts[meet.id] ? html`<a href=${'#/meet/' + meet.id + '/roster'}>See who's signed up (${boot.counts[meet.id]}) →</a>` : null}
  </aside>`;
}

// entryId: a coordinator editing someone else's entry ('new' = adding someone).
function SignupPage({ boot, me, meetId, entryId, reload, notify }) {
  const meet = boot.meets.find((m) => m.id === meetId);
  const other = !!entryId, adding = entryId === 'new';
  const [email, setEmail] = useState('');
  const emailId = useId('em');
  const [loaded, setLoaded] = useState(false);
  const [existing, setExisting] = useState(null);
  const [name, setName] = useState(other ? '' : me.name || '');
  const [answers, setAnswers] = useState({});
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState('');
  const nameId = useId('nm');

  useEffect(() => {
    if (!meet) return;
    const load = adding ? Promise.resolve(null) : other ? call('coordGetSignup', { id: entryId }) : call('mySignup', { meetId });
    load.then((s) => {
      if (s) { setExisting(s); setName(s.name); setAnswers(s.answers || {}); }
      else if (other && !adding) setFail('That entry no longer exists.');
      setLoaded(true);
    }).catch((e) => { setFail(e.message); setLoaded(true); });
  }, [meetId]);

  if (!meet) return html`<main><p>That meet isn't on the schedule anymore.</p><a href="#/">All meets</a></main>`;
  const st = ML.signupState(meet, boot.today);
  const canEdit = st === 'open' || st === 'late' || me.isCoord;
  const toRoster = () => { location.hash = '#/meet/' + meetId + '/roster'; };

  const save = async (e) => {
    e.preventDefault();
    const v = validate(meet, answers);
    if (!name.trim()) v._name = other ? 'Please enter their name.' : 'Please enter your name.';
    if (adding && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) v._email = 'Please enter their Google email.';
    setErrs(v);
    if (Object.keys(v).length) { setFail('A few answers are missing — see the highlighted questions.'); return; }
    setBusy(true); setFail('');
    // Keep Men+/Women+ only for the disciplines they're actually competing.
    const discs = competingDisciplines(meet, answers);
    const out = { ...answers };
    (meet.questions || []).filter((q) => q.type === 'category' && out[q.id]).forEach((q) => {
      out[q.id] = Object.fromEntries(Object.entries(out[q.id]).filter(([d]) => discs.includes(d)));
    });
    try {
      if (other) {
        await call('coordSaveSignup', { meetId, id: adding ? undefined : entryId, name, email, answers: out });
        await reload();
        notify(adding ? name.trim() + ' is signed up.' : name.trim() + '’s entry is updated.');
      } else {
        await call('saveSignup', { meetId, name, answers: out });
        await reload();
        notify(existing ? 'Your entry is updated.' : 'You’re signed up!');
      }
      toRoster();
    } catch (err) { setFail(err.message); }
    setBusy(false);
  };
  const withdraw = async () => {
    if (other) {
      if (!confirm('Remove ' + existing.name + ' from ' + meet.name + '? Their answers will be deleted.')) return;
      setBusy(true);
      try { await call('coordWithdraw', { id: existing.id }); await reload(); notify(existing.name + ' was removed from ' + meet.name + '.'); toRoster(); }
      catch (err) { setFail(err.message); }
      setBusy(false);
      return;
    }
    if (!confirm('Take yourself off the list for ' + meet.name + '?')) return;
    setBusy(true);
    try { await call('withdraw', { meetId }); await reload(); notify('You’ve been removed from ' + meet.name + '.'); location.hash = '#/'; }
    catch (err) { setFail(err.message); }
    setBusy(false);
  };

  const visible = (meet.questions || []).filter((q) => ML.isVisible(q, answers));
  return html`<main>
    ${other ? html`<a class="back" href=${'#/meet/' + meetId + '/roster'}>← Who's going</a>` : html`<a class="back" href="#/">← All meets</a>`}
    <div class="cols">
      <${MeetInfo} meet=${meet} boot=${boot} />
      <form class="grow stack" style="gap:18px" onSubmit=${save} novalidate>
        ${st === 'none' ? html`<div class="note warn">No signup needed for this one — just show up!</div>` : null}
        ${st === 'soon' ? html`<div class="note warn">Signups for this meet aren't open yet.${me.isCoord ? ' (You can still test the form as a coordinator.)' : ''}</div>` : null}
        ${st === 'closed' && !me.isCoord ? html`<div class="note bad">Signups are closed. Message a meet coordinator if you need a change.</div>` : null}
        ${st === 'late' ? html`<div class="note warn">The regular deadline has passed — late signups are still open until ${fmtDate(meet.lateDeadline)} (late fee may apply).</div>` : null}
        ${other ? html`<div class="note warn">${adding ? 'Adding someone to this meet as a coordinator.' : html`Editing <strong>${existing ? existing.name : '…'}</strong>’s entry as a coordinator.`} You can do this even after signups close.</div>` : null}
        ${existing && !other ? html`<div class="note ok">You're signed up. Changes save to your existing entry${meet.deadline ? html` — you can edit until <strong>${fmtDate(meet.lateDeadline || meet.deadline)}</strong>` : ''}.</div>` : null}
        ${!loaded ? html`<p class="muted">Loading your entry…</p>` : st === 'none' ? null : html`
          <section class="card">
            <div class="field">
              <label for=${nameId}>${other ? 'Their name' : 'Your name'} <span class="req" aria-hidden="true">*</span></label>
              <input id=${nameId} value=${name} disabled=${!canEdit} onInput=${(e) => setName(e.target.value)} />
              ${other ? (existing ? html`<div class="help">${existing.email}</div>` : null) : html`<div class="help">Signed in as ${me.email}</div>`}
              ${errs._name ? html`<div class="err">${errs._name}</div>` : null}
            </div>
            ${adding ? html`<div class="field">
              <label for=${emailId}>Their Google email <span class="req" aria-hidden="true">*</span></label>
              <input id=${emailId} type="email" value=${email} onInput=${(e) => setEmail(e.target.value)} placeholder="name@gmail.com" />
              <div class="help">The one they sign in with, so they can see and edit this entry later.</div>
              ${errs._email ? html`<div class="err">${errs._email}</div>` : null}
            </div>` : null}
            ${visible.map((q) => html`<${QuestionField} key=${q.id} q=${q} meet=${meet} answers=${answers} value=${answers[q.id]} error=${errs[q.id]}
              onChange=${(v) => setAnswers({ ...answers, [q.id]: v })} />`)}
          </section>
          ${fail ? html`<div class="note bad" role="alert">${fail}</div>` : null}
          ${canEdit ? html`<div class="row">
            <button class="btn primary" type="submit" disabled=${busy}>${busy ? 'Saving…' : other ? (adding ? 'Add to meet' : 'Save changes') : existing ? 'Save my changes' : 'Sign me up'}</button>
            ${existing ? html`<button class="btn danger" type="button" disabled=${busy} onClick=${withdraw}>${other ? 'Remove from meet' : 'Take me off this meet'}</button>` : null}
          </div>` : null}`}
      </form>
    </div>
  </main>`;
}

// ---------------- Who's going ----------------
function RosterPage({ boot, me, meetId, reload, notify }) {
  const [data, setData] = useState(null);
  const [fail, setFail] = useState('');
  const [q, setQ] = useState('');
  const searchId = useId('s');
  const load = () => call('roster', { meetId }).then(setData).catch((e) => setFail(e.message));
  useEffect(() => { load(); }, [meetId]);
  const remove = async (s) => {
    if (!confirm('Remove ' + s.name + ' from ' + data.meet.name + '? Their answers will be deleted.')) return;
    try { await call('coordWithdraw', { id: s.id }); await reload(); await load(); notify(s.name + ' was removed.'); }
    catch (e) { notify('Not removed: ' + e.message); }
  };
  const entryLink = (s) => (s.mine ? '#/meet/' + meetId : '#/meet/' + meetId + '/entry/' + encodeURIComponent(s.id));
  if (fail) return html`<main><div class="note bad">${fail}</div><a href="#/">All meets</a></main>`;
  if (!data) return html`<main><p class="muted">Loading…</p></main>`;

  const meet = data.meet;
  const st = ML.signupState(meet, boot.today);
  const qs = (meet.questions || []).filter((x) => me.isCoord || !x.private);
  const rows = data.signups.filter((s) => !q || s.name.toLowerCase().includes(q.toLowerCase()));

  // Summary tiles
  const tiles = [['Signed up', data.signups.length]];
  qs.forEach((x) => {
    if (x.type === 'compete') {
      (meet.disciplines || []).forEach((d) => {
        const people = data.signups.filter((s) => ((s.answers[x.id] || {}).disciplines || []).includes(d));
        tiles.push([d + ' athletes', people.length]);
        if (people.length) (ML.EVENTS[d] || []).forEach((e) => tiles.push([d + ' ' + e, people.filter((s) => ((s.answers[x.id][d] || {}).events || []).includes(e)).length]));
      });
    } else if (x.type === 'choice' && x.options.length <= 4 && !x.private) {
      x.options.forEach((o) => tiles.push([o, data.signups.filter((s) => s.answers[x.id] === o).length]));
    } else if (x.type === 'multi' && x.id === 'sessions') {
      x.options.forEach((o) => tiles.push([o, data.signups.filter((s) => (s.answers[x.id] || []).includes(o)).length]));
    }
  });

  const cell = (x, s) => {
    const v = s.answers[x.id];
    if (x.type === 'compete' && v) {
      return (v.disciplines || []).map((d) => d === 'T&T'
        ? html`<div><strong>T&T</strong> ${Object.entries(v.TT || {}).filter(([, l]) => l !== 'Not competing').map(([e, l]) => e + ' (' + l + ')').join(', ')}</div>`
        : html`<div><strong>${d}</strong> ${(v[d] || {}).level || ''}<br />${((v[d] || {}).events || []).map((e) => html`<span class="ev">${e}</span>`)}</div>`);
    }
    if (x.type === 'priority' && v) {
      return Object.entries(v).map(([d, evs]) => {
        const list = Object.entries(evs).filter(([, p]) => p !== ML.PRIORITY[2]);
        return list.length ? html`<div><strong>${d}</strong> ${list.map(([e, p]) => html`<span class=${'ev' + (p === ML.PRIORITY[1] ? ' maybe' : '')} title=${p}>${e}</span>`)}</div>` : null;
      });
    }
    return answerText(x, v);
  };
  const exportCsv = () => {
    const head = ['Name', 'Email', ...meet.questions.map((x) => x.label), 'Signed up', 'Last change'];
    const body = data.signups.map((s) => [s.name, s.email, ...meet.questions.map((x) => answerText(x, s.answers[x.id])), s.createdAt, s.updatedAt]);
    downloadCsv(meet.name.replace(/[^\w]+/g, '-') + '-signups.csv', [head, ...body]);
  };

  return html`<main>
    <a class="back" href="#/">← All meets</a>
    <div class="row between">
      <div class="stack">
        <div class="row" style="gap:8px"><span class=${'chip ' + meet.type}>${typeShort(meet.type)}</span>
          <span class="small muted">${fmtRange(meet.start, meet.end)} · ${meet.location || ''}${meet.deadline ? ' · signups close ' + fmtDate(meet.deadline, false) : ''}</span></div>
        <h1>${meet.name} — who's going</h1>
      </div>
      <div class="row">
        ${me.isCoord ? html`<button type="button" class="btn ghost" onClick=${exportCsv}>Download CSV</button>
          <a class="btn coord" href=${'#/meet/' + meet.id + '/entry/new'}>+ Add someone</a>` : null}
        ${boot.mine[meet.id] ? html`<a class="btn mine" href=${'#/meet/' + meet.id}>✓ Edit my entry</a>`
          : (st === 'open' || st === 'late') ? html`<a class="btn primary" href=${'#/meet/' + meet.id}>Sign up</a>` : null}
      </div>
    </div>
    <div class="stats">${tiles.map(([k, v]) => html`<div class="stat"><div class="k">${k}</div><div class="v">${v}</div></div>`)}</div>
    <section class="card flush">
      <div class="row" style="padding:14px 16px;justify-content:space-between;border-bottom:1px solid var(--line)">
        <label class="sr" for=${searchId}>Search names</label>
        <input id=${searchId} placeholder="Search names" style="max-width:260px" value=${q} onInput=${(e) => setQ(e.target.value)} />
        <span class="small muted">${me.isCoord ? 'You see every answer as a coordinator.' : 'Only you and the coordinators can see or edit your private answers.'}</span>
      </div>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Name</th>${me.isCoord ? html`<th>Email</th>` : null}${qs.map((x) => html`<th>${x.label.length > 34 ? x.label.slice(0, 32) + '…' : x.label}</th>`)}<th><span class="sr">Actions</span></th></tr></thead>
        <tbody>${rows.length ? rows.map((s) => html`<tr class=${s.mine ? 'me' : ''}>
          <td style="font-weight:600;white-space:nowrap">${s.name}${s.mine ? ' (you)' : ''}</td>
          ${me.isCoord ? html`<td class="small">${s.email}</td>` : null}
          ${qs.map((x) => html`<td>${cell(x, s)}</td>`)}
          <td style="text-align:right;white-space:nowrap">${me.isCoord ? html`<a class=${'btn sm ' + (s.mine ? 'mine' : 'ghost')} href=${entryLink(s)}>Edit</a>
              <button type="button" class="btn sm danger" style="margin-left:6px" aria-label=${'Remove ' + s.name} onClick=${() => remove(s)}>Remove</button>`
            : s.mine ? html`<a class="btn mine sm" href=${'#/meet/' + meet.id}>Edit</a>` : null}</td>
        </tr>`) : html`<tr><td colspan="20" class="muted">Nobody yet.</td></tr>`}</tbody>
      </table></div>
    </section>
  </main>`;
}

authReady
  .then(() => render(html`<${App} />`, document.getElementById('app')))
  .catch((e) => { document.getElementById('app').innerHTML = '<main><div class="note bad">The site couldn’t start. Check your internet connection and reload.</div></main>'; console.error(e); });
