const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DEFAULTS = { wake: '06:30', sleep: '22:30', collegeStart: '09:00', collegeEnd: '16:00', collegeDays: [1, 2, 3, 4, 5], daysOff: [], session: 45, gap: 10, maxHours: 4 };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = () => localStorage.setItem('planner', JSON.stringify(state));
const state = { items: [], log: [], settings: DEFAULTS, ...load('planner', {}) };
state.settings = { ...DEFAULTS, ...state.settings };
let busy = load('busy', []); // busy times from the last calendar update
let plan;

const $ = s => document.querySelector(s);
function el(tag, props = {}, ...kids) {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids.filter(k => k !== null));
  return n;
}
const time = s => `${hhmm(s.start)} – ${hhmm(s.end)}`;
const nice = key => toDate(key).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const hours = m => `${Math.round(m / 6) / 10} h`;

function row(s, withButtons) {
  const info = el('div', {}, el('strong', { textContent: s.title }), el('small', { textContent: `${time(s)} · ${s.category}${s.status ? ' · ' + s.status : ''}` }));
  const r = el('div', { className: `row ${s.category} ${s.status || ''}` }, info);
  if (withButtons) {
    for (const [label, status] of [['Done', 'done'], ['Skip', 'skipped']]) {
      r.append(el('button', { textContent: label, onclick: () => { state.log.push({ itemId: s.itemId, title: s.title, category: s.category, date: s.date, start: s.start, end: s.end, status }); refresh(); } }));
    }
  }
  return r;
}

function renderToday() {
  const key = dayKey(new Date());
  const list = [...state.log.filter(l => l.date === key), ...plan.sessions.filter(s => s.date === key)].sort((a, b) => a.start - b.start);
  const now = new Date();
  const hr = now.getHours();
  $('#greeting').textContent = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  $('#date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const total = l => l.reduce((t, s) => t + s.end - s.start, 0);
  const work = list.filter(s => !s.fixed && s.status !== 'skipped');
  const next = state.items.filter(i => i.type === 'deadline' && i.due >= key).sort((a, b) => a.due.localeCompare(b.due))[0];
  $('#stats').replaceChildren(...[
    [hours(total(work)), 'work today'],
    [hours(total(work.filter(s => s.status === 'done'))), 'done'],
    [next ? Math.round((toDate(next.due) - toDate(key)) / 864e5) + ' d' : '–', next ? 'to ' + next.title : 'no deadlines']
  ].map(([v, l]) => el('div', {}, el('b', { textContent: v }), el('span', { textContent: l }))));
  $('#today-list').replaceChildren(...(list.length ? list.map(s => row(s, !s.fixed && !s.status)) : [el('p', { className: 'empty', textContent: '🌿 Nothing left for today. Tap Add to plan something.' })]));
}

function renderWeek() {
  const blocks = plan.days.slice(0, 7).map(d => {
    const list = plan.sessions.filter(s => s.date === d.key);
    const planned = list.filter(s => !s.fixed).reduce((t, s) => t + s.end - s.start, 0);
    return el('section', {}, el('h3', { textContent: nice(d.key) }), el('small', { textContent: `${hours(planned)} of work planned, ${hours(d.freeTotal)} available` }), ...list.map(s => row(s, false)));
  });
  $('#week-list').replaceChildren(...blocks);
}

function renderProgress() {
  const bars = state.items.filter(i => i.type === 'deadline').map(i => {
    const done = state.log.filter(l => l.itemId === i.id && l.status === 'done').reduce((t, l) => t + l.end - l.start, 0);
    const left = Math.round((toDate(i.due) - toDate(dayKey(new Date()))) / 864e5);
    return el('section', {}, el('strong', { textContent: i.title }), el('progress', { max: i.hours * 60, value: done }), el('small', { textContent: `${hours(done)} of ${i.hours} h · ${left < 0 ? 'past due' : left + ' days left'}` }));
  });
  const week = new Set(plan.days.slice(0, 7).map(d => d.key));
  const split = {};
  for (const s of plan.sessions.filter(s => week.has(s.date))) split[s.category] = (split[s.category] || 0) + s.end - s.start;
  $('#progress-list').replaceChildren(...bars, el('h3', { textContent: 'Next 7 days by category' }), ...Object.entries(split).map(([c, m]) => el('div', { className: `row ${c}` }, el('div', { textContent: `${c}: ${hours(m)}` }))));
}

function renderItems() {
  const describe = i => i.type === 'fixed' ? `${i.weekly ? 'weekly from ' : ''}${nice(i.date)}, ${i.start} – ${i.end}` : i.type === 'deadline' ? `${i.hours} h, due ${nice(i.due)}` : `${i.hours} h every week`;
  $('#items').replaceChildren(...state.items.map(i => el('div', { className: `row ${i.category}` },
    el('div', {}, el('strong', { textContent: i.title }), el('small', { textContent: describe(i) })),
    el('button', { textContent: 'Delete', onclick: () => { if (confirm(`Delete "${i.title}"?`)) { state.items = state.items.filter(x => x.id !== i.id); state.log = state.log.filter(l => l.itemId !== i.id); refresh(true); } } }))));
}

// Today's plan stays put after Done or Skip. It moves to "from now" when you change items or settings.
function refresh(replan) {
  const now = new Date();
  const today = dayKey(now);
  if (replan || state.anchor?.date !== today) state.anchor = { date: today, from: Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15 };
  plan = makePlan({ items: state.items, settings: state.settings, log: state.log, busy, from: state.anchor.from });
  save();
  renderToday(); renderWeek(); renderProgress(); renderItems();
  $('#warning').hidden = !plan.atRisk.length;
  $('#warning').textContent = 'Not everything fits: ' + plan.atRisk.map(r => `${r.title} is short by ${hours(r.minutes)} before ${nice(r.due)}`).join('; ');
}

// Tabs
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('main > div').forEach(v => v.hidden = v.id !== b.dataset.tab);
});

// Add form
const form = $('#add');
function showFields() {
  const type = form.elements.type.value;
  form.querySelectorAll('[data-for]').forEach(l => {
    const on = l.dataset.for.split(' ').includes(type);
    l.hidden = !on;
    l.querySelectorAll('input').forEach(i => i.disabled = !on);
  });
}
form.elements.type.onchange = showFields;
form.onsubmit = e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(form));
  if (f.type === 'fixed' && f.end <= f.start) return alert('End time must be after start time.');
  state.items.push({ ...f, id: Date.now().toString(36), title: f.title.trim(), hours: Number(f.hours), weekly: f.weekly === 'on' });
  form.reset(); showFields(); refresh(true);
};

// Settings
const sf = $('#settings-form');
for (const name of ['collegeDays', 'daysOff']) {
  DAYS.forEach((d, i) => $(`#${name}`).append(el('label', { className: 'chip' }, el('input', { type: 'checkbox', name, value: i, checked: state.settings[name].includes(i) }), d)));
}
for (const k of ['wake', 'sleep', 'collegeStart', 'collegeEnd', 'session', 'gap', 'maxHours']) sf.elements[k].value = state.settings[k];
sf.onchange = () => {
  if (!sf.checkValidity()) return sf.reportValidity();
  const data = new FormData(sf);
  for (const k of ['wake', 'sleep', 'collegeStart', 'collegeEnd']) state.settings[k] = data.get(k);
  for (const k of ['session', 'gap', 'maxHours']) state.settings[k] = Number(data.get(k));
  for (const k of ['collegeDays', 'daysOff']) state.settings[k] = data.getAll(k).map(Number);
  refresh(true);
};
sf.onsubmit = e => e.preventDefault();

// Calendar
$('#sync').onclick = async () => {
  const btn = $('#sync');
  const status = $('#status');
  btn.disabled = true;
  try {
    status.textContent = 'Signing in…';
    await signIn();
    busy = await readBusy();
    localStorage.setItem('busy', JSON.stringify(busy));
    refresh(true);
    const now = new Date();
    const upcoming = plan.sessions.filter(s => s.date > dayKey(now) || s.end > now.getHours() * 60 + now.getMinutes());
    if (!confirm(`Put ${upcoming.length} events in your "College Planner" calendar? Upcoming events already in that calendar will be replaced.`)) { status.textContent = 'Cancelled.'; return; }
    await pushPlan(upcoming, (n, all) => status.textContent = `Adding ${n} of ${all}…`);
    status.textContent = 'Calendar updated.';
  } catch (e) {
    status.textContent = e.message;
  } finally {
    btn.disabled = false;
  }
};

showFields();
refresh();
