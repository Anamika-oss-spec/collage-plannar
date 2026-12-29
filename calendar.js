// Google Calendar. Only two permissions: manage the calendar this app creates,
// and see when your main calendar is busy (not what the events are).
const SCOPES = 'https://www.googleapis.com/auth/calendar.app.created https://www.googleapis.com/auth/calendar.freebusy';
const API = 'https://www.googleapis.com/calendar/v3';
let token = null;

function signIn() {
  return new Promise((resolve, reject) => {
    if (!window.CLIENT_ID || CLIENT_ID.startsWith('PASTE')) return reject(new Error('Add your Client ID in config.js (see README).'));
    if (!window.google) return reject(new Error('Google sign-in did not load. Check your internet.'));
    google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPES,
      callback: r => r.error ? reject(new Error(r.error)) : (token = r.access_token, resolve()),
      error_callback: e => reject(new Error(e.type))
    }).requestAccessToken();
  });
}

async function call(path, method = 'GET', body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body)
  });
  if (!res.ok) {
    const err = new Error(`Calendar error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

async function readBusy() {
  const now = new Date();
  const to = new Date(now.getTime() + 60 * 864e5);
  const data = await call('/freeBusy', 'POST', { timeMin: now.toISOString(), timeMax: to.toISOString(), items: [{ id: 'primary' }] });
  const out = [];
  for (const b of data.calendars.primary.busy) {
    let s = new Date(b.start);
    const e = new Date(b.end);
    while (s < e) { // split events that cross midnight
      const next = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1);
      const stop = e < next ? e : next;
      const start = s.getHours() * 60 + s.getMinutes();
      out.push({ date: dayKey(s), start, end: start + Math.round((stop - s) / 60000) });
      s = stop;
    }
  }
  return out;
}

async function plannerCalendar() {
  const saved = localStorage.getItem('calendarId');
  if (saved) {
    try { await call(`/calendars/${encodeURIComponent(saved)}`); return saved; }
    catch (e) { if (e.status !== 404) throw e; }
  }
  const cal = await call('/calendars', 'POST', { summary: 'College Planner' });
  localStorage.setItem('calendarId', cal.id);
  return cal.id;
}

// Replaces upcoming events in the College Planner calendar with the current plan.
async function pushPlan(sessions, progress) {
  const base = `/calendars/${encodeURIComponent(await plannerCalendar())}/events`;
  const now = new Date();
  const old = [];
  let page = '';
  do {
    const r = await call(`${base}?singleEvents=true&maxResults=2500&timeMin=${encodeURIComponent(now.toISOString())}${page && '&pageToken=' + page}`);
    old.push(...r.items);
    page = r.nextPageToken || '';
  } while (page);

  for (const ev of old) await call(`${base}/${ev.id}`, 'DELETE');

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const at = (date, m) => ({ dateTime: `${date}T${hhmm(m)}:00`, timeZone: zone });
  let n = 0;
  for (const s of sessions) {
    await call(base, 'POST', {
      summary: s.title,
      description: s.category,
      start: at(s.date, s.start),
      end: at(s.date, s.end),
      reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: s.fixed ? 30 : 10 }] }
    });
    progress(++n, sessions.length);
  }
}
