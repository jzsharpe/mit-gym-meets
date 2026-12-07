// Shared helpers and form widgets.
/* global ML */
import { html, useState, useEffect } from './vendor/preact-htm.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function parseDate(s) {
  if (!s) return null;
  const [y, m, d] = String(s).slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function fmtDate(s, withDay = true) {
  const d = parseDate(s);
  if (!d) return '';
  return (withDay ? DAYS[d.getDay()] + ' ' : '') + MONTHS[d.getMonth()] + ' ' + d.getDate();
}
export function fmtRange(a, b) {
  const x = parseDate(a), y = parseDate(b);
  if (!x) return 'Date TBA';
  if (!y || b === a) return fmtDate(a);
  if (x.getMonth() === y.getMonth()) return DAYS[x.getDay()] + '–' + DAYS[y.getDay()] + ' ' + MONTHS[x.getMonth()] + ' ' + x.getDate() + '–' + y.getDate();
  return fmtDate(a) + ' – ' + fmtDate(b);
}
export function dateBlock(meet) {
  const x = parseDate(meet.start), y = parseDate(meet.end);
  if (!x) return { m: 'TBA', d: '—' };
  if (!y || meet.end === meet.start) return { m: MONTHS[x.getMonth()], d: String(x.getDate()) };
  if (x.getMonth() === y.getMonth()) return { m: MONTHS[x.getMonth()], d: x.getDate() + '–' + y.getDate() };
  return { m: MONTHS[x.getMonth()] + '–' + MONTHS[y.getMonth()], d: x.getDate() + '–' + y.getDate() };
}
export function daysLabel(n) {
  n = Number(n);
  if (n === 0) return 'Day of meet';
  if (n < 0) return (-n) + (n === -1 ? ' day' : ' days') + ' after';
  if (n % 7 === 0) return (n / 7) + (n === 7 ? ' week' : ' weeks') + ' before';
  return n + (n === 1 ? ' day' : ' days') + ' before';
}
export function typeName(t) { return (ML.TEMPLATES[t] || {}).name || t; }
export function typeShort(t) {
  return { away: 'Away', home: 'Home', regionals: 'Regionals', nationals: 'Nationals', volunteer: 'Volunteers', mock: 'Mock meet' }[t] || t;
}

// Signup state → label shown to the team
export function stateText(meet, mine, today) {
  const st = ML.signupState(meet, today);
  if (mine) return { cls: 's-mine', text: 'You’re signed up' };
  if (st === 'open') return { cls: 's-open', text: meet.deadline ? 'Open · due ' + fmtDate(meet.deadline, false) : 'Open' };
  if (st === 'late') return { cls: 's-open', text: 'Late signup until ' + fmtDate(meet.lateDeadline, false) };
  if (st === 'soon') return { cls: 's-muted', text: 'Signups open soon' };
  if (st === 'closed') return { cls: 's-muted', text: 'Signups closed' };
  return { cls: 's-muted', text: 'No signup needed' };
}

export function Toast({ msg, onDone }) {
  useEffect(() => { if (!msg) return; const t = setTimeout(onDone, 2600); return () => clearTimeout(t); }, [msg]);
  return msg ? html`<div class="toast" role="status">${msg}</div>` : null;
}

let idn = 0;
export function useId(prefix = 'f') { const [id] = useState(() => prefix + (++idn)); return id; }

// ---------- One question in a signup form ----------
// Discipline tag, colored per discipline (WAG / MAG / T&T).
export const discKey = (d) => (d === 'T&T' ? 'tt' : String(d).toLowerCase());
export function DiscTag({ d }) { return html`<span class=${'disc d-' + discKey(d)}>${d}</span>`; }
export function DiscTags({ list }) { return html`<span class="disc-tags">${(list || []).map((d) => html`<${DiscTag} d=${d} />`)}</span>`; }

// at: which part of the answer is missing (from validate), outlined in red.
export function QuestionField({ q, meet, value, onChange, error, at, answers }) {
  const id = useId('q');
  const label = html`${q.label}${q.required ? html` <span class="req" aria-hidden="true">*</span>` : ''}`;
  const help = q.help ? html`<div class="help" id=${id + 'h'}>${q.help}</div>` : null;
  const err = error ? html`<div class="err" role="alert">${error}</div>` : null;
  const bad = error ? ' invalid' : '';
  const priv = q.private ? html`<div class="help">Only coordinators see this.</div>` : null;

  if (q.type === 'text' || q.type === 'date') {
    return html`<div class=${'field' + bad}>
      <label for=${id}>${label}</label>${help}
      <input id=${id} aria-invalid=${!!error} type=${q.type === 'date' ? 'date' : 'text'} value=${value || ''} aria-describedby=${q.help ? id + 'h' : null}
        onInput=${(e) => onChange(e.target.value)} />${priv}${err}</div>`;
  }
  if (q.type === 'longtext') {
    return html`<div class=${'field' + bad}>
      <label for=${id}>${label}</label>${help}
      <textarea id=${id} aria-invalid=${!!error} rows="3" onInput=${(e) => onChange(e.target.value)}>${value || ''}</textarea>${priv}${err}</div>`;
  }
  if (q.type === 'choice' || q.type === 'multi') {
    const multi = q.type === 'multi';
    const cur = multi ? (value || []) : value;
    return html`<fieldset class=${'field' + bad} style="border:0;padding:0;margin:0">
      <legend class="lbl" style="margin-bottom:6px">${label}</legend>${help}
      <div class=${'pills' + bad}>
        ${(q.options || []).map((o) => html`<label class="pill">
          <input type=${multi ? 'checkbox' : 'radio'} name=${id} checked=${multi ? cur.includes(o) : cur === o}
            onChange=${() => onChange(multi ? (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]) : o)} />${o}</label>`)}
      </div>${priv}${err}</fieldset>`;
  }
  if (q.type === 'compete') return html`<${CompeteField} at=${at} q=${q} meet=${meet} value=${value} onChange=${onChange} label=${label} help=${help} err=${err} />`;
  if (q.type === 'category') return html`<${CategoryField} at=${at} meet=${meet} answers=${answers} value=${value} onChange=${onChange} label=${label} help=${help} priv=${priv} err=${err} />`;
  if (q.type === 'priority') return html`<${PriorityField} at=${at} q=${q} meet=${meet} value=${value} onChange=${onChange} label=${label} help=${help} err=${err} />`;
  return null;
}

// Disciplines someone is competing: from their "What are you competing?" answer if the form has
// one, otherwise all of the meet's disciplines.
export function competingDisciplines(meet, answers) {
  const c = (meet.questions || []).find((q) => q.type === 'compete');
  if (c) return ((answers || {})[c.id] || {}).disciplines || [];
  return meet.disciplines || [];
}

// Men+ / Women+ for each discipline (UCG, for gender Other).
function CategoryField({ at, meet, answers, value, onChange, label, help, priv, err }) {
  const v = value || {};
  const discs = competingDisciplines(meet, answers);
  return html`<div class="field">
    <div class="lbl">${label}</div>${help}
    ${discs.length ? discs.map((d) => html`<div class="row" style="gap:12px;margin-top:6px">
      <strong style="width:48px">${d}</strong>
      <div class=${'pills' + (at === 'cat-' + d ? ' invalid' : '')} role="radiogroup" aria-label=${d + ' category'}>
        ${ML.UCG_CATEGORIES.map((c) => html`<label class="pill"><input type="radio" name=${'cat-' + d} checked=${v[d] === c}
          onChange=${() => onChange({ ...v, [d]: c })} />${c}</label>`)}
      </div></div>`)
      : html`<div class=${'help' + (at === 'none' ? ' err' : '')}>Pick your disciplines above first.</div>`}
    ${priv}${err}
  </div>`;
}

function CompeteField({ at, meet, value, onChange, label, help, err }) {
  const v = value || { disciplines: [] };
  const discs = (meet.disciplines || []).length ? meet.disciplines : ['WAG', 'MAG'];
  const set = (patch) => onChange({ ...v, ...patch });
  const toggleD = (d) => {
    const on = v.disciplines.includes(d);
    set({ disciplines: on ? v.disciplines.filter((x) => x !== d) : [...v.disciplines, d] });
  };
  return html`<div class="field">
    <div class="lbl">${label}</div>${help}
    <div class=${'pills' + (at === 'disciplines' ? ' invalid' : '')} role="group" aria-label="Disciplines">
      ${discs.map((d) => html`<button type="button" class=${'pill d-' + discKey(d) + (v.disciplines.includes(d) ? ' on' : '')} aria-pressed=${v.disciplines.includes(d)} onClick=${() => toggleD(d)}>${v.disciplines.includes(d) ? '✓ ' : ''}${d}</button>`)}
    </div>
    ${v.disciplines.filter((d) => d !== 'T&T').map((d) => {
      const dv = v[d] || { level: '', events: [] };
      const setD = (p) => set({ [d]: { ...dv, ...p } });
      return html`<div class="sub">
        <div class="row" style="justify-content:space-between">
          <h3>${d}</h3>
          <select aria-label=${d + ' level'} style="width:220px" class=${at === d + '-level' ? 'invalid' : ''} aria-invalid=${at === d + '-level'} value=${dv.level} onChange=${(e) => setD({ level: e.target.value })}>
            <option value="">Choose your level…</option>
            ${[...ML.levelsFor(d, meet), ...(dv.level && !ML.levelsFor(d, meet).includes(dv.level) ? [dv.level] : [])].map((l) => html`<option value=${l}>${l}</option>`)}
          </select>
        </div>
        <div class=${'pills' + (at === d + '-events' ? ' invalid' : '')} role="group" aria-label=${d + ' events'}>
          ${ML.EVENTS[d].map((e) => {
            const on = dv.events.includes(e);
            return html`<button type="button" class=${'pill' + (on ? ' on' : '')} aria-pressed=${on}
              onClick=${() => setD({ events: on ? dv.events.filter((x) => x !== e) : [...dv.events, e] })}>${e}</button>`;
          })}
          <button type="button" class="btn sm ghost" onClick=${() => setD({ events: ML.EVENTS[d].slice() })}>All events</button>
        </div>
      </div>`;
    })}
    ${v.disciplines.includes('T&T') ? html`<div class="sub">
      <h3>Trampoline & Tumbling — level for each event</h3>
      <div class="grid2">
        ${ML.TT_EVENTS.map((e) => html`<div class="field"><label>${e}
          <select value=${(v.TT || {})[e] || 'Not competing'} onChange=${(ev) => set({ TT: { ...(v.TT || {}), [e]: ev.target.value } })}>
            ${ML.TT_LEVELS.map((l) => html`<option value=${l}>${l}</option>`)}
          </select></label></div>`)}
      </div></div>` : null}
    ${err}
  </div>`;
}

function PriorityField({ at, meet, value, onChange, label, help, err }) {
  const v = value || {};
  const discs = (meet.disciplines || ['WAG', 'MAG']).filter((d) => ML.EVENTS[d]);
  return html`<div class="field">
    <div class="lbl">${label}</div>${help}
    ${discs.map((d) => html`<div class="sub">
      <div class="row" style="justify-content:space-between"><h3>${d}</h3>
        <button type="button" class="btn sm ghost" onClick=${() => onChange({ ...v, [d]: Object.fromEntries(ML.EVENTS[d].map((e) => [e, ML.PRIORITY[2]])) })}>Not competing ${d}</button></div>
      <div class="tbl-wrap"><table class="prio">
        <thead><tr><th scope="col">Event</th>${ML.PRIORITY.map((p) => html`<th scope="col">${p}</th>`)}</tr></thead>
        <tbody>${ML.EVENTS[d].map((e) => html`<tr class=${at === d + '-' + e || (at && at.startsWith('rows:') && at.includes('|' + d + '-' + e + '|')) ? 'invalid' : ''}><td>${e}</td>${ML.PRIORITY.map((p) => html`<td>
          <input type="radio" name=${'p-' + d + '-' + e} aria-label=${d + ' ' + e + ': ' + p} checked=${(v[d] || {})[e] === p}
            onChange=${() => onChange({ ...v, [d]: { ...(v[d] || {}), [e]: p } })} /></td>`)}</tr>`)}</tbody>
      </table></div>
    </div>`)}
    ${err}
  </div>`;
}

// Check required answers; returns { questionId: message, 'questionId@': which part is missing }
export function validate(meet, answers) {
  const errs = {};
  (meet.questions || []).forEach((q) => {
    if (!q.required || !ML.isVisible(q, answers)) return;
    const v = answers[q.id];
    if (q.type === 'compete') {
      if (!v || !v.disciplines || !v.disciplines.length) { errs[q.id] = 'Pick at least one discipline.'; errs[q.id + '@'] = 'disciplines'; return; }
      for (const d of v.disciplines) {
        if (d === 'T&T') continue;
        const dv = v[d] || {};
        if (!dv.level) { errs[q.id] = 'Choose your ' + d + ' level.'; errs[q.id + '@'] = d + '-level'; return; }
        if (!dv.events || !dv.events.length) { errs[q.id] = 'Pick at least one ' + d + ' event.'; errs[q.id + '@'] = d + '-events'; return; }
      }
    } else if (q.type === 'category') {
      const discs = competingDisciplines(meet, answers);
      if (!discs.length) { errs[q.id] = 'Pick your disciplines first.'; errs[q.id + '@'] = 'none'; return; }
      const miss = discs.find((d) => !(v && ML.UCG_CATEGORIES.includes(v[d])));
      if (miss) { errs[q.id] = 'Choose Men+ or Women+ for ' + miss + '.'; errs[q.id + '@'] = 'cat-' + miss; }
    } else if (q.type === 'priority') {
      const discs = (meet.disciplines || []).filter((d) => ML.EVENTS[d]);
      const missing = [];
      for (const d of discs) for (const e of ML.EVENTS[d]) if (!(v && v[d] && v[d][e])) missing.push(d + '-' + e);
      if (missing.length) { errs[q.id] = 'Answer every row (use “Not competing” for a discipline you’re skipping).'; errs[q.id + '@'] = 'rows:|' + missing.join('|') + '|'; }
    } else if (q.type === 'multi') {
      if (!v || !v.length) errs[q.id] = 'Pick at least one.';
    } else if (v === undefined || v === null || String(v).trim() === '') errs[q.id] = 'This one is required.';
  });
  return errs;
}

// Short text for one answer, for tables and CSV.
export function answerText(q, v) {
  if (v === undefined || v === null || v === '') return '';
  if (q.type === 'multi') return v.join(', ');
  if (q.type === 'compete') {
    return (v.disciplines || []).map((d) => {
      if (d === 'T&T') return 'T&T: ' + Object.entries(v.TT || {}).filter(([, l]) => l !== 'Not competing').map(([e, l]) => e + ' ' + l).join(', ');
      const dv = v[d] || {};
      return d + ' ' + (dv.level || '') + ': ' + (dv.events || []).join(', ');
    }).join(' | ');
  }
  if (q.type === 'category') return Object.entries(v).map(([d, c]) => d + ': ' + c).join(' | ');
  if (q.type === 'priority') {
    return Object.entries(v).map(([d, evs]) => d + ': ' + Object.entries(evs).filter(([, p]) => p !== ML.PRIORITY[2]).map(([e, p]) => e + (p === ML.PRIORITY[1] ? ' (if spot)' : '')).join(', ')).join(' | ');
  }
  return String(v);
}

export function downloadCsv(filename, rows) {
  const esc = (s) => { s = String(s == null ? '' : s); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
