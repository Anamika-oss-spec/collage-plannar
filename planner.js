// Pure scheduling logic: no page or network code here.
const CATEGORIES = ['class', 'exam', 'hackathon', 'research', 'club', 'college'];
const pad = n => String(n).padStart(2, '0');
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (key, n) => { const d = toDate(key); d.setDate(d.getDate() + n); return dayKey(d); };
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
const weekStart = key => addDays(key, -((toDate(key).getDay() + 6) % 7));

function cut(free, s, e) {
  return free.flatMap(([a, b]) => {
    if (e <= a || s >= b) return [[a, b]];
    const out = [];
    if (s > a) out.push([a, s]);
    if (e < b) out.push([e, b]);
    return out;
  });
}

function fixedOn(items, key) {
  return items.filter(i => i.type === 'fixed' &&
    (i.date === key || (i.weekly && key >= i.date && toDate(key).getDay() === toDate(i.date).getDay())));
}

// busy: [{date, start, end}] in minutes, taken from the user's main calendar
function makePlan({ items, settings, log, busy = [], now = new Date(), from }) {
  const today = dayKey(now);
  const lastDue = items.filter(i => i.type === 'deadline').map(i => i.due).sort().pop();
  let end = addDays(today, 14);
  if (lastDue && lastDue > end) end = lastDue;
  if (end > addDays(today, 59)) end = addDays(today, 59);

  const len = Math.max(15, Number(settings.session));
  const gap = Math.max(0, Number(settings.gap));
  const days = [];
  const sessions = [];

  for (let key = today; key <= end; key = addDays(key, 1)) {
    const wd = toDate(key).getDay();
    let free = [[mins(settings.wake), mins(settings.sleep)]];
    if (settings.collegeDays.includes(wd)) free = cut(free, mins(settings.collegeStart), mins(settings.collegeEnd));
    if (key === today) free = cut(free, 0, from ?? Math.ceil((now.getHours() * 60 + now.getMinutes()) / 15) * 15);
    for (const f of fixedOn(items, key)) {
      sessions.push({ itemId: f.id, title: f.title, category: f.category, date: key, start: mins(f.start), end: mins(f.end), fixed: true });
      free = cut(free, mins(f.start) - gap, mins(f.end) + gap);
    }
    for (const b of busy.filter(b => b.date === key)) free = cut(free, b.start, b.end);
    const logged = log.filter(l => l.date === key);
    for (const l of logged) free = cut(free, l.start - gap, l.end + gap);
    const used = logged.filter(l => l.status === 'done').reduce((t, l) => t + l.end - l.start, 0);
    const room = settings.daysOff.includes(wd) ? 0 : Math.max(0, settings.maxHours * 60 - used);
    days.push({ key, free, room, freeTotal: Math.min(room, free.reduce((t, [a, b]) => t + b - a, 0)) });
  }

  const doneMins = (id, from, to) => log
    .filter(l => l.itemId === id && l.status === 'done' && (!from || (l.date >= from && l.date <= to)))
    .reduce((t, l) => t + l.end - l.start, 0);

  // Places up to `want` minutes of one item on one day; returns minutes placed.
  function place(day, item, want) {
    let placed = 0;
    while (want - placed > 0 && day.room > 0) {
      const need = Math.min(len, want - placed, day.room);
      const slot = day.free.find(([a, b]) => b - a >= need);
      if (!slot) break;
      const s = slot[0];
      sessions.push({ itemId: item.id, title: item.title, category: item.category, date: day.key, start: s, end: s + need, fixed: false });
      day.free = cut(day.free, s, s + need + gap);
      day.room -= need;
      placed += need;
    }
    return placed;
  }

  const rank = i => CATEGORIES.indexOf(i.category);
  const work = items.filter(i => i.type === 'deadline')
    .map(i => ({ ...i, left: Math.max(0, Math.round(i.hours * 60) - doneMins(i.id)) }))
    .sort((a, b) => a.due.localeCompare(b.due) || rank(a) - rank(b));
  const goals = items.filter(i => i.type === 'goal').sort((a, b) => rank(a) - rank(b));
  const goalLeft = {};

  // Pass 1: spread work evenly across the days before each due date.
  for (const day of days) {
    for (const t of work) {
      if (t.left <= 0 || day.key >= t.due || day.room <= 0) continue;
      const usable = days.filter(d => d.key >= day.key && d.key < t.due && d.room > 0).length;
      const already = doneMins(t.id, day.key, day.key); // counts towards today's share
      const share = Math.min(t.left, Math.ceil((t.left + already) / usable / len) * len - already);
      t.left -= place(day, t, share);
    }
    const wk = weekStart(day.key);
    for (const g of goals) {
      const k = g.id + wk;
      if (!(k in goalLeft)) goalLeft[k] = Math.max(0, Math.round(g.hours * 60) - doneMins(g.id, wk, addDays(wk, 6)));
      if (goalLeft[k] <= 0 || day.room <= 0) continue;
      const usable = days.filter(d => d.key >= day.key && weekStart(d.key) === wk && d.room > 0).length;
      const already = doneMins(g.id, day.key, day.key);
      goalLeft[k] -= place(day, g, Math.min(goalLeft[k], Math.ceil((goalLeft[k] + already) / usable / len) * len - already));
    }
  }
  // Pass 2: put anything still left into any free gap before its due date.
  for (const t of work) for (const day of days) {
    if (t.left > 0 && day.key < t.due) t.left -= place(day, t, t.left);
  }

  const atRisk = work.filter(t => t.left > 0 && t.due >= today && t.due <= end).map(t => ({ title: t.title, due: t.due, minutes: t.left }));
  sessions.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  return { sessions, days, atRisk };
}

if (typeof module !== 'undefined') module.exports = { makePlan, dayKey, addDays };
