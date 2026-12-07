// Coordinator screens: season setup, edit a meet (details + form), checklists.
/* global ML */
import { html, useState, useEffect } from './vendor/preact-htm.js';
import { call } from './api.js';
import { fmtDate, fmtRange, daysLabel, typeName, typeShort, useId } from './util.js';

const STATUS = [['none', 'No signup'], ['draft', 'Not open yet'], ['open', 'Open'], ['closed', 'Closed']];
// Checklist task status: todo → doing (in progress) → done → skip
const isDone = (t) => t.status === 'done' || t.status === 'skip';
const STATUS_LABEL = { todo: 'To do', doing: 'In progress', done: 'Done', skip: 'Skipped' };

const statusChip = (m, today) => {
  const st = ML.signupState(m, today);
  return { none: ['wait', 'No signup'], soon: ['wait', 'Not open yet'], open: ['ok', 'Open'], late: ['ok', 'Late signups'], closed: ['wait', 'Closed'] }[st];
};

function MeetTabs({ meet, on }) {
  const tabs = [['details', 'Details & signup form', '#/coord/meet/' + meet.id], ['checklist', 'Checklist', '#/coord/meet/' + meet.id + '/checklist'],
    ['roster', 'Signups', '#/meet/' + meet.id + '/roster']];
  return html`<nav class="tabs" aria-label="Meet sections">${tabs.map(([k, l, h]) => html`<a href=${h} class=${on === k ? 'on' : ''} aria-current=${on === k ? 'page' : null}>${l}</a>`)}</nav>`;
}

// ---------------- Season ----------------
export function SeasonPage({ boot, reload, notify }) {
  const [tasks, setTasks] = useState([]);
  const [adding, setAdding] = useState(false);
  useEffect(() => { call('allTasks').then(setTasks).catch(() => {}); }, [boot]);

  const prog = (id) => {
    const list = tasks.filter((t) => t.meetId === id);
    return [list.filter((t) => isDone(t)).length, list.length];
  };
  const remove = async (m) => {
    const n = boot.counts[m.id] || 0;
    if (!confirm('Remove ' + m.name + ' from the season?' + (n ? ' Its ' + n + ' signups are kept (archived), but the team won’t see the meet anymore.' : ''))) return;
    await call('archiveMeet', { meetId: m.id });
    await reload();
    notify(m.name + ' removed.');
  };
  const [sd, st] = prog('season');

  return html`<main>
    <div class="row between">
      <div class="stack"><div class="eyebrow">Coordinator</div><h1>${(window.MEET_CONFIG || {}).SEASON_LABEL || 'Season'}</h1></div>
      <button type="button" class="btn primary" onClick=${() => setAdding(!adding)} aria-expanded=${adding}>${adding ? 'Cancel' : '+ Add meet'}</button>
    </div>
    ${adding ? html`<${AddMeet} reload=${reload} notify=${notify} onDone=${() => setAdding(false)} />` : null}
    <div class="cols">
      <section class="grow card flush">
        <div class="mlist">${boot.meets.map((m) => {
          const [d, t] = prog(m.id);
          const [cls, label] = statusChip(m, boot.today);
          return html`<div class="mrow" key=${m.id}>
            <div class="mdate muted">${fmtRange(m.start, m.end)}</div>
            <div class="mmain">
              <div class="row" style="gap:8px"><strong>${m.name}</strong><span class=${'chip ' + m.type}>${typeShort(m.type)}</span></div>
              <div class="small muted">${m.location || ''}</div>
              <div class="mmeta small">
                <span><span class=${'chip ' + cls}>${label}</span>${m.status === 'none' ? '' : ' ' + (boot.counts[m.id] || 0) + ' signed up'}${m.deadline && m.status !== 'none' ? ' · due ' + fmtDate(m.deadline, false) : ''}</span>
                <span class="muted" title="Checklist progress"><span class="mini-bar"><div style=${'width:' + (t ? Math.round(100 * d / t) : 0) + '%'}></div></span> ${d}/${t} tasks</span>
              </div>
            </div>
            <div class="mact">
              <a class="btn ghost sm" href=${'#/coord/meet/' + m.id}>Edit meet</a>
              <a class="btn ghost sm" href=${'#/coord/meet/' + m.id + '/checklist'}>Checklist</a>
              <button type="button" class="btn danger sm" onClick=${() => remove(m)} aria-label=${'Remove ' + m.name}>Remove</button>
            </div>
          </div>`;
        })}</div>
      </section>
      <div class="side stack" style="gap:16px">
        <${RolesCard} boot=${boot} reload=${reload} notify=${notify} />
        <section class="card">
          <h2>Season-wide tasks</h2>
          <p class="small muted">Things that aren't tied to one meet.</p>
          <div class="bar"><div style=${'width:' + (st ? Math.round(100 * sd / st) : 0) + '%'}></div></div>
          <div class="small muted">${sd} of ${st} done</div>
          <a class="btn ghost" href="#/coord/season-tasks">Open season checklist</a>
        </section>
        <${LevelsCard} boot=${boot} reload=${reload} notify=${notify} />
        <${DigestCard} boot=${boot} reload=${reload} notify=${notify} />
        <${TextsCard} boot=${boot} reload=${reload} notify=${notify} />
      </div>
    </div>
  </main>`;
}

function AddMeet({ reload, notify, onDone }) {
  const [m, setM] = useState({ name: '', type: 'away', start: '', end: '', location: '', disciplines: ['WAG', 'MAG'] });
  const [busy, setBusy] = useState(false);
  const ids = { n: useId('a'), t: useId('a'), s: useId('a'), e: useId('a'), l: useId('a') };
  const set = (p) => setM({ ...m, ...p });
  const create = async (e) => {
    e.preventDefault();
    if (!m.name.trim()) return;
    setBusy(true);
    const meet = await call('saveMeet', { meet: { ...m, disciplines: m.type === 'volunteer' ? [] : m.disciplines } });
    await reload();
    notify(meet.name + ' added with its default form and checklist.');
    onDone();
    location.hash = '#/coord/meet/' + meet.id;
  };
  return html`<form class="card" onSubmit=${create}>
    <h2>Add a meet</h2>
    <p class="small muted">The template sets up the signup form and checklist. You can change both afterwards.</p>
    <div class="grid3">
      <div class="field"><label for=${ids.n}>Meet name</label><input id=${ids.n} value=${m.name} onInput=${(e) => set({ name: e.target.value })} required /></div>
      <div class="field"><label for=${ids.t}>Template</label>
        <select id=${ids.t} value=${m.type} onChange=${(e) => set({ type: e.target.value })}>${ML.TEMPLATE_ORDER.map((k) => html`<option value=${k}>${typeName(k)}</option>`)}</select></div>
      <div class="field"><label for=${ids.l}>Location</label><input id=${ids.l} value=${m.location} onInput=${(e) => set({ location: e.target.value })} /></div>
      <div class="field"><label for=${ids.s}>Start date</label><input id=${ids.s} type="date" value=${m.start} onInput=${(e) => set({ start: e.target.value })} /></div>
      <div class="field"><label for=${ids.e}>End date (if more than one day)</label><input id=${ids.e} type="date" value=${m.end} onInput=${(e) => set({ end: e.target.value })} /></div>
      <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="lbl" style="margin-bottom:6px">Disciplines</legend>
        <div class="pills">${ML.DISCIPLINES.map((d) => html`<label class="pill"><input type="checkbox" checked=${m.disciplines.includes(d)}
          onChange=${() => set({ disciplines: m.disciplines.includes(d) ? m.disciplines.filter((x) => x !== d) : [...m.disciplines, d] })} />${d}</label>`)}</div></fieldset>
    </div>
    <div class="row"><button class="btn primary" type="submit" disabled=${busy}>${busy ? 'Adding…' : 'Add meet'}</button></div>
  </form>`;
}

function RolesCard({ boot, reload, notify }) {
  const [roles, setRoles] = useState(boot.roles);
  const [dirty, setDirty] = useState(false);
  // New rows have no id until saved, so they're tracked by a temporary key.
  const upd = (key, p) => { setRoles(roles.map((r) => (r.id || r._k) === key ? { ...r, ...p } : r)); setDirty(true); };
  const add = (role) => { setRoles([...roles, { id: '', _k: Math.random(), role, name: '', email: '' }]); setDirty(true); };
  const del = (r) => { setRoles(roles.filter((x) => x !== r)); setDirty(true); };
  const save = async () => {
    const clean = roles.filter((r) => r.name.trim());
    const coords = clean.filter((r) => r.role === 'coord' && r.email);
    if (!coords.length && !confirm('No meet coordinator has an email yet, so nobody new can open the coordinator pages. Save anyway?')) return;
    await call('saveRoles', { roles: clean.map(({ _k, ...r }) => r) });
    await reload();
    setDirty(false);
    notify('Roles saved.');
  };
  return html`<section class="card">
    <h2>This season's roles</h2>
    <p class="small muted">Names fill the owner lists on checklists. Meet coordinators' emails get coordinator access to this site.</p>
    ${Object.entries(ML.ROLE_LABELS).map(([key, label]) => html`<div class="stack">
      <div class="small" style="font-weight:600">${label}</div>
      ${roles.filter((r) => r.role === key).map((r) => html`<div class="role-person" key=${r.id || r._k}>
        <div class="row" style="gap:6px;flex-wrap:nowrap">
          <input aria-label=${label + ' name'} placeholder="Name" value=${r.name} autocomplete="off" data-1p-ignore
            onInput=${(e) => upd(r.id || r._k, { name: e.target.value })} style="flex:1 1 auto;min-width:0;padding:8px 10px" />
          <button type="button" class="btn danger sm" aria-label=${'Remove ' + (r.name || 'person')} onClick=${() => del(r)}>×</button>
        </div>
        <input aria-label=${label + ' email'} placeholder=${key === 'coord' ? 'Google email' : 'Email (optional)'} type="email" value=${r.email || ''}
          autocomplete="off" data-1p-ignore data-lpignore="true"
          onInput=${(e) => upd(r.id || r._k, { email: e.target.value })} style="width:100%;padding:8px 10px;font-size:13px" />
      </div>`)}
      <button type="button" class="btn ghost sm" style="align-self:flex-start" onClick=${() => add(key)}>+ Add person</button>
    </div>`)}
    ${dirty ? html`<button type="button" class="btn primary" onClick=${save}>Save roles</button>` : null}
  </section>`;
}

function LevelsCard({ boot, reload, notify }) {
  const discs = ['WAG', 'MAG'];
  const start = () => Object.fromEntries(discs.map((d) => [d, ML.levelsFor(d).join('\n')]));
  const [s, setS] = useState(start);
  const [dirty, setDirty] = useState(false);
  const ids = { WAG: useId('lv'), MAG: useId('lv') };
  const save = async () => {
    const levels = Object.fromEntries(discs.map((d) => [d, s[d].split('\n').map((x) => x.trim()).filter(Boolean)]));
    if (discs.some((d) => !levels[d].length)) { notify('Each list needs at least one level.'); return; }
    try { await call('saveSettings', { settings: { levels } }); await reload(); setDirty(false); notify('Levels saved.'); }
    catch (e) { notify(e.message); }
  };
  const reset = () => {
    if (!confirm('Put the WAG and MAG level lists back to the defaults?')) return;
    setS(Object.fromEntries(discs.map((d) => [d, ML.LEVELS[d].join('\n')]))); setDirty(true);
  };
  return html`<section class="card">
    <h2>Levels</h2>
    <p class="small muted">What athletes pick from on every signup form. One level per line, in order.</p>
    ${discs.map((d) => html`<div class="field"><label for=${ids[d]}>${d}</label>
      <textarea id=${ids[d]} rows=${Math.max(4, s[d].split('\n').length + 1)} autocomplete="off" data-1p-ignore
        onInput=${(e) => { setS({ ...s, [d]: e.target.value }); setDirty(true); }}>${s[d]}</textarea></div>`)}
    <div class="row">
      ${dirty ? html`<button type="button" class="btn primary" onClick=${save}>Save levels</button>` : null}
      <button type="button" class="btn ghost sm" onClick=${reset}>Use defaults</button>
    </div>
  </section>`;
}

// Weekly task emails (sent by the Apps Script in apps-script/Digest.gs, which reads this switch).
function DigestCard({ boot, reload, notify }) {
  const d = boot.settings.digest || {};
  const [exec, setExec] = useState(d.execEmail || 'gymnastics-officers@mit.edu');
  const [busy, setBusy] = useState(false);
  const eid = useId('dg');
  const save = async (patch) => {
    setBusy(true);
    try {
      const next = { on: !!d.on, execEmail: exec.trim().toLowerCase(), ...patch };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(next.execEmail)) throw new Error('Enter a valid exec email address.');
      await call('saveSettings', { settings: { digest: next } }); await reload();
      notify(patch.on === undefined ? 'Saved.' : patch.on ? 'Weekly task emails are on.' : 'Weekly task emails are off.');
    } catch (e) { notify(e.message); }
    setBusy(false);
  };
  return html`<section class="card">
    <div class="row between" style="align-items:center"><h2 style="margin:0">Weekly task emails</h2>
      <label class="switch"><input type="checkbox" role="switch" checked=${!!d.on} disabled=${busy} onChange=${(e) => save({ on: e.target.checked })} />
        <span>${d.on ? 'On' : 'Off'}</span></label></div>
    <p class="small muted">Every Monday morning, each owner gets their overdue tasks and the ones due in the next week, by meet. Meet coords tasks go to every coordinator with an email above; tasks for one person go to that person.</p>
    <div class="field"><label for=${eid}>Exec tasks go to</label>
      <div class="row" style="flex-wrap:nowrap"><input id=${eid} type="email" value=${exec} autocomplete="off" data-1p-ignore onInput=${(e) => setExec(e.target.value)} />
      ${exec.trim().toLowerCase() !== (d.execEmail || 'gymnastics-officers@mit.edu') ? html`<button type="button" class="btn primary sm" disabled=${busy} onClick=${() => save({})}>Save</button>` : null}</div></div>
  </section>`;
}

function TextsCard({ boot, reload, notify }) {
  const [s, setS] = useState({ points: boot.settings.points || '', contact: boot.settings.contact || '' });
  const [dirty, setDirty] = useState(false);
  const a = useId('t'), b = useId('t');
  const save = async () => { await call('saveSettings', { settings: s }); await reload(); setDirty(false); notify('Saved.'); };
  return html`<section class="card">
    <h2>Text on every signup form</h2>
    <div class="field"><label for=${a}>Gymnastics points (competition meets)</label>
      <textarea id=${a} rows="4" onInput=${(e) => { setS({ ...s, points: e.target.value }); setDirty(true); }}>${s.points}</textarea></div>
    <div class="field"><label for=${b}>Who to contact</label>
      <input id=${b} value=${s.contact} onInput=${(e) => { setS({ ...s, contact: e.target.value }); setDirty(true); }} /></div>
    ${dirty ? html`<button type="button" class="btn primary" onClick=${save}>Save</button>` : null}
  </section>`;
}

// ---------------- Edit a meet: details + form ----------------
export function MeetEditPage({ boot, meetId, reload, notify }) {
  const orig = boot.meets.find((m) => m.id === meetId);
  const [m, setM] = useState(orig ? ML.copy(orig) : null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState('text');
  const ids = { n: useId('d'), s: useId('d'), e: useId('d'), t: useId('d'), l: useId('d'), st: useId('d'), dl: useId('d'), ld: useId('d'), i: useId('d'), ty: useId('d'), ct: useId('d') };
  useEffect(() => { if (orig && !dirty) setM(ML.copy(orig)); }, [orig]);
  if (!m) return html`<main><p>That meet doesn't exist anymore.</p><a href="#/coord">Season</a></main>`;

  const set = (p) => { setM({ ...m, ...p }); setDirty(true); };
  const setQ = (i, p) => set({ questions: m.questions.map((q, j) => j === i ? { ...q, ...p } : q) });
  const moveQ = (i, d) => { const qs = m.questions.slice(); const [x] = qs.splice(i, 1); qs.splice(i + d, 0, x); set({ questions: qs }); };
  const addQ = (q) => {
    let id = q.id, n = 2;
    while (m.questions.some((x) => x.id === id)) id = q.id + n++;
    set({ questions: [...m.questions, { ...ML.copy(q), id }] });
  };
  const save = async () => {
    setBusy(true);
    try { await call('saveMeet', { meet: m }); await reload(); setDirty(false); notify('Meet saved. The team sees the changes now.'); }
    catch (e) { notify(e.message); }
    setBusy(false);
  };
  const saveTemplate = async () => {
    if (!confirm('Use this question list for every new ' + typeName(m.type) + ' from now on? Existing meets don’t change.')) return;
    await call('saveTemplate', { id: m.type, questions: m.questions });
    notify('Saved as the default ' + typeName(m.type) + ' form.');
  };
  const st = statusChip(m, boot.today);

  return html`<main>
    <a class="back" href="#/coord">← Season</a>
    <div class="row between">
      <div class="stack">
        <div class="row" style="gap:8px"><span class=${'chip ' + m.type}>${typeName(m.type)}</span><span class=${'chip ' + st[0]}>${st[1]} · ${boot.counts[m.id] || 0} signups</span></div>
        <h1>${m.name || 'Untitled meet'}</h1>
        <${MeetTabs} meet=${m} on="details" />
      </div>
      <div class="row">
        <a class="btn ghost" href=${'#/meet/' + m.id}>Preview form</a>
        <button type="button" class="btn primary" disabled=${!dirty || busy} onClick=${save}>${busy ? 'Saving…' : dirty ? 'Save changes' : 'Saved'}</button>
      </div>
    </div>
    <div class="cols">
      <div class="grow stack" style="gap:20px">
        <section class="card">
          <h2>Meet details</h2>
          <div class="grid3">
            <div class="field"><label for=${ids.n}>Name</label><input id=${ids.n} value=${m.name} onInput=${(e) => set({ name: e.target.value })} /></div>
            <div class="field"><label for=${ids.s}>Start date</label><input id=${ids.s} type="date" value=${m.start} onInput=${(e) => set({ start: e.target.value })} /></div>
            <div class="field"><label for=${ids.e}>End date</label><input id=${ids.e} type="date" value=${m.end} onInput=${(e) => set({ end: e.target.value })} /></div>
            <div class="field"><label for=${ids.t}>Time</label><input id=${ids.t} value=${m.time} placeholder="e.g. 11am–4pm" onInput=${(e) => set({ time: e.target.value })} /></div>
            <div class="field"><label for=${ids.l}>Location</label><input id=${ids.l} value=${m.location} onInput=${(e) => set({ location: e.target.value })} /></div>
            <div class="field"><label for=${ids.ty}>Template</label>
              <select id=${ids.ty} value=${m.type} onChange=${(e) => set({ type: e.target.value })}>${ML.TEMPLATE_ORDER.map((k) => html`<option value=${k}>${typeName(k)}</option>`)}</select></div>
            <div class="field"><label for=${ids.st}>Signups</label>
              <select id=${ids.st} value=${m.status} onChange=${(e) => set({ status: e.target.value })}>${STATUS.map(([k, l]) => html`<option value=${k}>${l}</option>`)}</select></div>
            <div class="field"><label for=${ids.dl}>Signup deadline</label><input id=${ids.dl} type="date" value=${m.deadline} onInput=${(e) => set({ deadline: e.target.value })} /></div>
            <div class="field"><label for=${ids.ld}>Late deadline (optional)</label><input id=${ids.ld} type="date" value=${m.lateDeadline} onInput=${(e) => set({ lateDeadline: e.target.value })} /></div>
          </div>
          <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="lbl" style="margin-bottom:6px">Disciplines</legend>
            <div class="pills">${ML.DISCIPLINES.map((d) => html`<label class="pill"><input type="checkbox" checked=${m.disciplines.includes(d)}
              onChange=${() => set({ disciplines: m.disciplines.includes(d) ? m.disciplines.filter((x) => x !== d) : [...m.disciplines, d] })} />${d}</label>`)}</div></fieldset>
          ${['WAG', 'MAG'].filter((d) => m.disciplines.includes(d)).map((d) => html`<${MeetLevels} d=${d} m=${m} set=${set} />`)}
          <div class="field"><label for=${ids.i}>Intro text at the top of the form</label>
            <textarea id=${ids.i} rows="4" onInput=${(e) => set({ intro: e.target.value })}>${m.intro}</textarea></div>
          <p class="small muted">Date, location, deadline, the points rules and who to contact are shown on the form automatically. Signups close by themselves after the deadline (or the late deadline).</p>
        </section>

        <section class="card">
          <div class="row" style="justify-content:space-between"><h2>Questions</h2><span class="small muted">Name and email come from Google sign-in</span></div>
          ${m.questions.length ? null : html`<p class="muted">No questions — this meet has no signup form.</p>`}
          ${m.questions.map((q, i) => html`<${QEditor} key=${q.id} q=${q} i=${i} last=${i === m.questions.length - 1} all=${m.questions}
            onChange=${(p) => setQ(i, p)} onMove=${(d) => moveQ(i, d)} onRemove=${() => set({ questions: m.questions.filter((_, j) => j !== i) })} />`)}
          <button type="button" class="btn ghost" style="align-self:flex-start" onClick=${saveTemplate}>Make this the default ${typeName(m.type)} form</button>
        </section>
      </div>

      <aside class="side card lib">
        <h2>Add a question</h2>
        <p class="small muted">Ready-made questions from all the templates.</p>
        ${ML.LIBRARY.map((k) => html`<button type="button" onClick=${() => addQ(ML.Q[k])}>+ ${ML.Q[k].label}</button>`)}
        <div class="field"><label for=${ids.ct}>Your own question</label>
          <div class="row" style="flex-wrap:nowrap">
            <select id=${ids.ct} value=${custom} onChange=${(e) => setCustom(e.target.value)}>
              <option value="text">Short answer</option><option value="longtext">Long answer</option><option value="choice">Pick one</option><option value="multi">Pick any</option>
            </select>
            <button type="button" class="btn dark" onClick=${() => addQ({ id: 'q' + Date.now().toString(36), type: custom, label: 'New question', options: custom === 'choice' || custom === 'multi' ? ['Option 1', 'Option 2'] : undefined })}>Add</button>
          </div></div>
      </aside>
    </div>
  </main>`;
}

// Which of the season's levels this meet offers. No list saved = all of them (and new
// season levels show up automatically).
function MeetLevels({ d, m, set }) {
  const all = ML.levelsFor(d);
  const saved = (m.levels || {})[d] || [];
  const extra = saved.filter((l) => !all.includes(l)); // levels since dropped from the season list
  const opts = [...all, ...extra];
  const on = saved.length ? saved : all;
  const setOn = (next) => {
    const levels = { ...(m.levels || {}) };
    if (!next.length) return;
    if (all.every((l) => next.includes(l)) && next.length === all.length) delete levels[d];
    else levels[d] = opts.filter((l) => next.includes(l));
    set({ levels });
  };
  return html`<fieldset class="field" style="border:0;padding:0;margin:0">
    <legend class="lbl" style="margin-bottom:6px">${d} levels offered at this meet</legend>
    <div class="pills">${opts.map((l) => html`<label class="pill"><input type="checkbox" checked=${on.includes(l)}
      onChange=${() => setOn(on.includes(l) ? on.filter((x) => x !== l) : [...on, l])} />${l}</label>`)}</div>
    <div class="row small muted" style="margin-top:6px">
      <span>${saved.length ? on.length + ' of ' + all.length + ' levels' : 'All levels'} on the form.</span>
      ${saved.length ? html`<button type="button" class="btn ghost sm" onClick=${() => setOn(all)}>Offer all</button>` : null}
    </div>
  </fieldset>`;
}

const TYPE_LABEL = { text: 'Short answer', longtext: 'Long answer', date: 'Date', choice: 'Pick one', multi: 'Pick any', compete: 'Levels & events', priority: 'Event priority grid', category: 'Men+ / Women+ per discipline' };

function QEditor({ q, i, last, all, onChange, onMove, onRemove }) {
  const lid = useId('qe'), oid = useId('qo'), hid = useId('qh');
  const parent = q.showIf ? all.find((x) => x.id === q.showIf.q) : null;
  return html`<div class="qrow">
    <div class="head">
      <label class="sr" for=${lid}>Question ${i + 1}</label>
      <input id=${lid} value=${q.label} onInput=${(e) => onChange({ label: e.target.value })} />
      <span class="chip line">${TYPE_LABEL[q.type] || q.type}</span>
    </div>
    <div class="row" style="gap:14px">
      <label class="toggle"><input type="checkbox" checked=${!!q.required} onChange=${(e) => onChange({ required: e.target.checked })} /> Required</label>
      <label class="toggle"><input type="checkbox" checked=${!!q.private} onChange=${(e) => onChange({ private: e.target.checked })} /> Coordinators only</label>
      ${parent ? html`<span class="small muted">Only asked if “${parent.label}” is ${q.showIf.in.join(' or ')}</span>` : null}
      <span style="margin-left:auto" class="row">
        <button type="button" class="btn ghost sm" disabled=${i === 0} onClick=${() => onMove(-1)} aria-label="Move up">↑</button>
        <button type="button" class="btn ghost sm" disabled=${last} onClick=${() => onMove(1)} aria-label="Move down">↓</button>
        <button type="button" class="btn danger sm" onClick=${onRemove}>Remove</button>
      </span>
    </div>
    ${q.type === 'choice' || q.type === 'multi' ? html`<div class="field opts"><label for=${oid}>Options (one per line)</label>
      <textarea id=${oid} rows=${Math.min(8, (q.options || []).length + 1)} onInput=${(e) => onChange({ options: e.target.value.split('\n') })}
        onBlur=${(e) => onChange({ options: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })}>${(q.options || []).join('\n')}</textarea></div>` : null}
    <div class="field opts"><label for=${hid}>Help text (optional)</label>
      <input id=${hid} value=${q.help || ''} onInput=${(e) => onChange({ help: e.target.value })} /></div>
  </div>`;
}

// ---------------- Checklist ----------------
const DAY_CHOICES = [150, 120, 95, 90, 84, 70, 63, 60, 56, 49, 42, 40, 35, 30, 28, 22, 21, 18, 16, 14, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, -1, -2, -7];

export function ChecklistPage({ boot, me, meetId, notify }) {
  const season = meetId === 'season';
  const meet = season ? null : boot.meets.find((m) => m.id === meetId);
  const [tasks, setTasks] = useState(null);
  const [view, setView] = useState('all');
  const [draft, setDraft] = useState({ title: '', daysBefore: 14, due: '', owner: 'Meet coords' });
  const newId = useId('nt');
  useEffect(() => { call('tasks', { meetId }).then(setTasks).catch((e) => notify(e.message)); }, [meetId]);
  if (!season && !meet) return html`<main><p>That meet doesn't exist anymore.</p><a href="#/coord">Season</a></main>`;
  if (!tasks) return html`<main><p class="muted">Loading checklist…</p></main>`;

  const myName = ((boot.roles || []).find((r) => ML.lc(r.email) === ML.lc(me.email)) || {}).name || me.name.split(' ')[0];
  const owners = [...new Set([...ML.OWNER_GROUPS, ...(boot.roles || []).map((r) => r.name).filter(Boolean)])];
  const persist = (t) => call('saveTask', { task: t }).catch((e) => notify('Not saved: ' + e.message));
  const upd = (id, p, save = true) => {
    const next = tasks.map((t) => t.id === id ? { ...t, ...p } : t);
    setTasks(next);
    if (save) persist(next.find((t) => t.id === id));
  };
  const remove = async (t) => { setTasks(tasks.filter((x) => x.id !== t.id)); await call('deleteTask', { taskId: t.id }); };
  const add = async (e) => {
    e.preventDefault();
    if (!draft.title.trim()) return;
    const t = await call('saveTask', { task: { meetId, title: draft.title.trim(), daysBefore: season ? '' : Number(draft.daysBefore), due: season ? draft.due : '', owner: draft.owner, note: '' } });
    setTasks([...tasks, t]);
    setDraft({ ...draft, title: '' });
  };
  const saveTemplate = async () => {
    if (!confirm('Use this checklist for every new ' + typeName(meet.type) + ' from now on? Existing meets don’t change.')) return;
    await call('saveTemplate', { id: meet.type, tasks: tasks.map((t) => [t.title, Number(t.daysBefore) || 0, t.owner, t.note || '']) });
    notify('Saved as the default ' + typeName(meet.type) + ' checklist.');
  };

  const dueOf = (t) => ML.taskDue(t, meet);
  const order = { todo: 'doing', doing: 'done', done: 'skip', skip: 'todo' };
  const sorted = tasks.slice().sort((a, b) => (dueOf(a) || '9999').localeCompare(dueOf(b) || '9999') || (a.sort || 0) - (b.sort || 0));
  const shown = sorted.filter((t) => view === 'all' || (view === 'open' && !isDone(t)) || (view === 'mine' && (t.owner === myName || t.owner === 'Meet coords')));
  const done = tasks.filter(isDone).length;
  const dayOpts = (cur) => [...new Set([...DAY_CHOICES, Number(cur)])].sort((a, b) => b - a);

  return html`<main>
    <a class="back" href="#/coord">← Season</a>
    <div class="row between">
      <div class="stack">
        ${season ? html`<h1>Season-wide checklist</h1>` : html`
          <div class="row" style="gap:8px"><span class=${'chip ' + meet.type}>${typeName(meet.type)}</span><span class="small muted">${fmtRange(meet.start, meet.end)} · ${meet.location}</span></div>
          <h1>${meet.name}</h1><${MeetTabs} meet=${meet} on="checklist" />`}
      </div>
      <div class="stat" style="min-width:220px"><div class="row small" style="justify-content:space-between"><span class="muted">Progress</span><strong>${done} of ${tasks.length}</strong></div>
        <div class="bar" style="margin-top:8px"><div style=${'width:' + (tasks.length ? Math.round(100 * done / tasks.length) : 0) + '%'}></div></div></div>
    </div>
    <div class="row">
      <div class="pills" role="group" aria-label="Show">
        ${[['all', 'All tasks'], ['open', 'Still to do'], ['mine', 'My tasks']].map(([k, l]) => html`<button type="button" class=${'pill dark' + (view === k ? ' on' : '')} aria-pressed=${view === k} onClick=${() => setView(k)}>${l}</button>`)}
      </div>
      <span class="small muted" style="margin-left:auto">${season ? 'Click any text to edit it.' : 'Due dates move with the meet date. Click any text to edit it.'}</span>
    </div>
    <section class="card flush">
      ${shown.map((t) => {
        const due = dueOf(t);
        const late = !isDone(t) && due && due <= boot.today;
        return html`<div class="task" key=${t.id}>
          <button type="button" class=${'box ' + t.status} onClick=${() => upd(t.id, { status: order[t.status] || 'todo' })}
            title=${(STATUS_LABEL[t.status] || 'To do') + ' (click to change)'} aria-label=${t.title + ': ' + (STATUS_LABEL[t.status] || 'To do').toLowerCase() + '. Click to change.'}>${{ done: '✓', skip: '–', doing: '•••' }[t.status] || ''}</button>
          <div class="t">
            ${t.status === 'doing' ? html`<span class="doing-tag">In progress</span>` : null}
            <input class=${'title' + (isDone(t) ? ' done' : '')} aria-label="Task" value=${t.title}
              onInput=${(e) => upd(t.id, { title: e.target.value }, false)} onChange=${(e) => upd(t.id, { title: e.target.value })} />
            <input class="nt" aria-label="Note" placeholder="Add a note or link…" value=${t.note || ''}
              onInput=${(e) => upd(t.id, { note: e.target.value }, false)} onChange=${(e) => upd(t.id, { note: e.target.value })} />
          </div>
          <div class="when">
            <div class=${'due' + (late ? ' late' : '')}>${due ? (late ? 'Due ' : '') + fmtDate(due) : 'No date'}</div>
            ${season ? html`<input type="date" aria-label="Due date" value=${t.due} onChange=${(e) => upd(t.id, { due: e.target.value })} />`
              : html`<select aria-label="When" value=${String(t.daysBefore)} onChange=${(e) => upd(t.id, { daysBefore: Number(e.target.value) })}>
                ${dayOpts(t.daysBefore).map((d) => html`<option value=${String(d)}>${daysLabel(d)}</option>`)}</select>`}
          </div>
          <select class="own" aria-label="Owner" value=${t.owner} onChange=${(e) => upd(t.id, { owner: e.target.value })}>
            ${[...new Set([...owners, t.owner])].map((o) => html`<option value=${o}>${o}</option>`)}
          </select>
          <button type="button" class="x" aria-label=${'Remove task: ' + t.title} onClick=${() => remove(t)}>×</button>
        </div>`;
      })}
      ${!shown.length ? html`<p class="muted" style="padding:16px">Nothing here.</p>` : null}
      <form class="row" style="padding:14px 16px;background:#faf9f7" onSubmit=${add}>
        <label class="sr" for=${newId}>New task</label>
        <input id=${newId} placeholder="Add a task…" value=${draft.title} onInput=${(e) => setDraft({ ...draft, title: e.target.value })} style="flex:999 1 280px" />
        ${season ? html`<input type="date" aria-label="Due date" value=${draft.due} onInput=${(e) => setDraft({ ...draft, due: e.target.value })} style="flex:0 0 170px" />`
          : html`<select aria-label="When" value=${String(draft.daysBefore)} onChange=${(e) => setDraft({ ...draft, daysBefore: Number(e.target.value) })} style="flex:0 0 170px">
            ${DAY_CHOICES.map((d) => html`<option value=${String(d)}>${daysLabel(d)}</option>`)}</select>`}
        <select aria-label="Owner" value=${draft.owner} onChange=${(e) => setDraft({ ...draft, owner: e.target.value })} style="flex:0 0 160px">
          ${owners.map((o) => html`<option value=${o}>${o}</option>`)}</select>
        <button class="btn primary" type="submit">Add task</button>
      </form>
    </section>
    <div class="row small muted">
      <span>Click the box to cycle: to do → in progress → done → skipped.</span>
      ${season ? null : html`<button type="button" class="btn ghost sm" onClick=${saveTemplate}>Make this the default ${typeName(meet.type)} checklist</button>`}
    </div>
  </main>`;
}
