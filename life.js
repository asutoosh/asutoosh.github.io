// ==========================================
// life.html: the live parts of the page.
// Reads the log from /api/log. Open the page with ?edit to unlock editing with your token.
// If <body data-sheet> holds a published Google Sheet CSV URL, the ticks come from that
// sheet instead, and the page has no edit mode.
// ==========================================
(function () {
  'use strict';

  // ---------- config: edit these lists to change what the page tracks ----------
  const SHEET = (document.body.dataset.sheet || '').trim();
  const API = (document.body.dataset.api || '/api/log').trim();
  const API_ROOT = API.replace(/\/log\/?$/, '');
  const TOKEN_KEY = 'life-token';
  const GOOD = 0.75;      // a day at or above this share of boxes keeps the streak going
  const MAX_PHOTOS = 6;   // per day, same as the server

  // The daily checklist, in the order the day happens. Keep ids stable: they are how past days are stored.
  const HABITS = [
    { id: 'wake', short: 'Up 5 am', label: 'Up at 5 am' },
    { id: 'chia', short: 'Chia drink', label: 'Chia seed drink' },
    { id: 'workout', short: 'Workout', label: '100 push-ups and the full workout' },
    { id: 'todo', short: 'To-do', label: "Wrote today's to-do list" },
    { id: 'read', short: 'Read', label: 'Read 10 pages' },
    { id: 'meditate', short: 'Meditate', label: 'Meditated' },
    { id: 'run', short: 'Run', label: 'Ran 3–4 km' },
    { id: 'breakfast', short: 'Breakfast', label: 'Breakfast' },
    { id: 'deep', short: 'Deep work', label: '3 hours of deep work' },
    { id: 'lunch', short: 'Lunch', label: 'Lunch' },
    { id: 'chess', short: 'Chess', label: 'Chess' },
    { id: 'track', short: 'Tracked', label: 'Tracked calories and workout' },
    { id: 'sleep', short: 'Bed 10 pm', label: 'In bed by 10 pm' },
    { id: 'photo', short: 'Photo log', label: 'Photo log and manifesting' },
  ];

  // Numbers for each day. min/max match the server's limits.
  const NUMS = [
    { id: 'wake', label: 'Woke up', type: 'time', goal: '5:00 am' },
    { id: 'sleep', label: 'Slept', type: 'time', goal: '10:00 pm' },
    { id: 'pushups', label: 'Push-ups', goal: '100', max: 2000 },
    { id: 'pullups', label: 'Pull-ups', goal: '50–60', max: 1000 },
    { id: 'squats', label: 'Squats', goal: '30–40', max: 2000 },
    { id: 'run', label: 'Run', unit: 'km', step: 0.1, goal: '3–4 km', max: 100 },
    { id: 'kcal', label: 'Calories', goal: '2,000', max: 10000 },
    { id: 'protein', label: 'Protein', unit: 'g', goal: '50–70 g', max: 500 },
    { id: 'pages', label: 'Pages read', goal: '10', max: 2000 },
    { id: 'deep', label: 'Deep work', unit: 'h', step: 0.25, goal: '3 h', max: 24 },
  ];

  // "Will become". The current value of each is set in edit mode.
  const GOALS = [
    { id: 'mrr', label: '10K MRR', target: 10000, prefix: '$', by: 'May 2026' },
    { id: 'gf_mrr', label: 'GiftFeels website: 5K MRR', target: 5000, by: 'May 2026' },
    { id: 'gf_ecom', label: 'GiftFeels e-commerce: 5K', target: 5000 },
    { id: 'x', label: 'My X account: 5K', target: 5000 },
    { id: 'recl', label: 'Recl.app: 20K', target: 20000 },
    { id: 'income', label: '4 sources of income: X, Recl, trading, blogs', target: 4 },
    { id: 'strava', label: '6 months of Strava', target: 6, unit: 'mo' },
    { id: 'chess', label: 'Chess: 1000 Elo', target: 1000 },
    { id: 'body', label: 'Fixed posture, 100 smooth push-ups, 50 squats, easy pull-ups', target: 100, unit: '%' },
    { id: 'blogs', label: '100 blogs on my site and Medium', target: 100 },
  ];

  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`; // m is 1-12
  const ymd = (s) => s.split('-').map(Number);
  const utc = (s) => { const [y, m, d] = ymd(s); return new Date(Date.UTC(y, m - 1, d)); };
  const addDays = (s, n) => new Date(utc(s).getTime() + n * 86400000).toISOString().slice(0, 10);
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const istNow = () => new Date(Date.now() + 330 * 60000); // read with getUTC*
  const istToday = () => istNow().toISOString().slice(0, 10);
  const fmt = (s, opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...opts }).format(utc(s));
  const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
  const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* private mode */ } },
  };
  function fmtTime(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return `${((h + 11) % 12) + 1}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`;
  }
  function clock(isoTime) {
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
      .format(isoTime ? new Date(isoTime) : new Date()).replace(/\s?(am|pm)/i, (x) => x.toLowerCase());
  }
  const photoUrl = (key) => `${API_ROOT}/photo/${key}`;
  // Photos are private, and an <img src> can't send the token, so they load as blob URLs.
  const photoBlobs = new Map();
  function photoSrc(key) {
    if (!photoBlobs.has(key)) {
      const p = fetch(photoUrl(key), { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.blob(); })
        .then((b) => URL.createObjectURL(b));
      p.catch(() => photoBlobs.delete(key));
      photoBlobs.set(key, p);
    }
    return photoBlobs.get(key);
  }
  function hydratePhotos(root) {
    if (!token) return;
    root.querySelectorAll('img[data-photo]').forEach((img) => {
      photoSrc(img.dataset.photo).then((u) => {
        img.src = u;
        const a = img.closest('a');
        if (a) a.href = u;
      }).catch(() => { img.alt = 'Photo unavailable'; });
    });
  }
  function forgetPhotos() {
    photoBlobs.forEach((p) => p.then((u) => URL.revokeObjectURL(u)).catch(() => {}));
    photoBlobs.clear();
  }

  // ---------- state ----------
  let data = { days: {}, goals: {}, updatedAt: null };
  let connected = false;
  let loadError = '';
  let editing = false;
  let token = SHEET ? null : store.get(TOKEN_KEY); // sheet mode never sends the token
  let today = istToday();
  let view = { y: ymd(today)[0], m: ymd(today)[1] };
  let selected = today;
  let sheetDates = [];
  let scrolledOnce = false;

  // ---------- scoring ----------
  const dayOf = (date) => data.days[date] || null;
  const isOn = (date, id) => { const d = dayOf(date); return !!(d && d.h && d.h[id]); };
  function score(date) {
    const done = HABITS.filter((h) => isOn(date, h.id)).length;
    return { done, total: HABITS.length, pct: done / HABITS.length };
  }
  function startDate() {
    const keys = Object.keys(data.days).sort();
    return keys[0] || null;
  }
  // 'future' after today, 'off' before the first logged day, otherwise 'on'
  function stateOf(date) {
    if (date > today) return 'future';
    const s = startDate();
    return !s || date < s ? 'off' : 'on';
  }
  const level = (p) => (p <= 0 ? 0 : p < 0.4 ? 1 : p < GOOD ? 2 : p < 1 ? 3 : 4);
  function monthRange() {
    return { from: iso(view.y, view.m, 1), to: iso(view.y, view.m, daysIn(view.y, view.m)) };
  }
  function tracked(from, to) {
    const s = startDate();
    if (!s) return [];
    const out = [];
    const end = to > today ? today : to;
    for (let d = from < s ? s : from; d <= end; d = addDays(d, 1)) out.push(d);
    return out;
  }
  function streak() {
    let d = today;
    if (score(d).pct < GOOD) d = addDays(d, -1); // today still counts if it isn't over yet
    let n = 0;
    while (stateOf(d) === 'on' && score(d).pct >= GOOD) { n += 1; d = addDays(d, -1); }
    return n;
  }

  // ---------- render: header + stats ----------
  function renderDateline() {
    const y = ymd(today)[0];
    const day = (utc(today) - utc(iso(y, 1, 1))) / 86400000 + 1;
    const week = Math.floor((day - 1) / 7);
    $('logDate').dateTime = today;
    $('logDate').textContent = fmt(today, { day: 'numeric', month: 'short', year: 'numeric' });
    $('dayOfYear').textContent = `Day ${day}`;
    $('ruler').innerHTML = Array.from({ length: 53 }, (_, i) =>
      `<i class="${i === week ? 'current' : i > week ? 'ahead' : ''}"></i>`).join('');
  }

  function renderLive() {
    const text = $('liveText');
    if (!connected) text.textContent = loadError || "The live log isn't connected yet.";
    else if (SHEET) text.textContent = Object.keys(data.days).length ? 'Ticked in my Google Sheet' : 'Nothing logged yet.';
    else if (data.updatedAt) text.textContent = `Updated ${clock(data.updatedAt)} IST`;
    else text.textContent = 'Nothing logged yet.';
  }

  function renderStats() {
    const t = score(today);
    $('statToday').innerHTML = connected ? `${t.done}<small> / ${t.total}</small>` : '—';
    $('statStreak').textContent = connected ? String(streak()) : '—';
    $('statLogged').textContent = connected ? String(Object.keys(data.days).length) : '—';
    const { from, to } = monthRange();
    const ds = tracked(from, to);
    const avg = ds.length ? ds.reduce((a, d) => a + score(d).pct, 0) / ds.length : null;
    $('statMonth').textContent = avg === null ? '—' : `${Math.round(avg * 100)}%`;
    $('statMonthLabel').textContent = `${fmt(from, { month: 'short' })} average`;
    document.querySelectorAll('.life-stats dd').forEach((value) => {
      value.classList.toggle('missing', value.textContent === '—');
    });
  }

  // ---------- render: the sheet ----------
  function renderSheet() {
    const { y, m } = view;
    const n = daysIn(y, m);
    const dates = Array.from({ length: n }, (_, i) => iso(y, m, i + 1));
    sheetDates = dates;

    $('monthLabel').textContent = fmt(dates[0], { month: 'long', year: 'numeric' });
    const shown = dates[0].slice(0, 7);
    $('prevMonth').disabled = !editing && shown <= (startDate() || today).slice(0, 7);
    $('nextMonth').disabled = shown >= today.slice(0, 7);

    const sheet = $('sheet');
    $('sheetInner').style.setProperty('--days', n);
    sheet.setAttribute('aria-label', `Daily checklist, ${$('monthLabel').textContent}`);
    const states = dates.map(stateOf);
    const labels = dates.map((d) => fmt(d, { weekday: 'long', day: 'numeric', month: 'long' }));
    let h = '<thead><tr><th class="lab caption" scope="col"><span class="sr-only">Week</span></th>';
    for (let w = 0; w * 7 < n; w += 1) {
      const days = dates.slice(w * 7, w * 7 + 7);
      h += `<th class="week-h caption${days.includes(today) ? ' now' : ''}" colspan="${days.length}" scope="colgroup" aria-label="Week ${w + 1}"><span><b>${days.length >= 3 ? 'Week ' : ''}${pad(w + 1)}</b></span></th>`;
    }
    h += '</tr><tr><th class="lab caption" scope="col">Habit</th>';
    dates.forEach((d, i) => {
      const weekday = 'SMTWTFS'[utc(d).getUTCDay()];
      h += `<th scope="col"><button type="button" class="date-btn${d === today ? ' today' : ''}" data-date="${d}" tabindex="${d === selected ? 0 : -1}" aria-pressed="${d === selected}" aria-label="${labels[i]}"${d === today ? ' aria-current="date"' : ''}>${weekday}<b>${i + 1}</b></button></th>`;
    });
    h += '</tr></thead><tbody>';

    HABITS.forEach((hb, row) => {
      h += `<tr><th class="lab" scope="row" title="${esc(hb.label)}">${esc(hb.short)}</th>`;
      dates.forEach((d, i) => {
        const st = states[i];
        const on = isOn(d, hb.id);
        const cls = on ? 'on' : st === 'on' ? '' : st;
        const word = on ? 'done' : st === 'future' ? 'not yet' : st === 'off' ? 'not tracked' : 'skipped';
        const pressed = editing && d <= today ? ` aria-pressed="${on}"` : '';
        const label = `${labels[i]}, ${esc(hb.label)}, ${word}`;
        h += `<td><button type="button" class="cell" data-date="${d}" data-habit="${hb.id}" aria-label="${label}"${pressed} tabindex="${row === 0 && d === selected ? 0 : -1}"><span class="box ${cls}"></span></button></td>`;
      });
      h += '</tr>';
    });

    h += '</tbody><tfoot><tr><th class="lab caption" scope="row">Done</th>';
    dates.forEach((d, i) => { h += `<td>${states[i] === 'on' ? score(d).done : ''}</td>`; });
    h += '</tr><tr><th class="lab caption" scope="row">Score %</th>';
    dates.forEach((d, i) => {
      const pct = states[i] === 'on' ? Math.round(score(d).pct * 100) : null;
      h += `<td class="${pct ? 'pct' : ''}">${pct ?? ''}</td>`;
    });
    sheet.innerHTML = h + '</tr></tfoot>';
    drawTrend();
    markDate();
    if (!scrolledOnce) { scrolledOnce = true; scrollSheetTo(selected); }
  }

  function markDate() {
    const sheet = $('sheet');
    const index = sheetDates.indexOf(selected);
    sheet.querySelectorAll('.selected').forEach((el) => el.classList.remove('selected'));
    sheet.querySelectorAll('.date-btn').forEach((b) => {
      const active = b.dataset.date === selected;
      b.setAttribute('aria-pressed', String(active));
      b.tabIndex = active ? 0 : -1;
    });
    if (!document.activeElement.matches('.cell')) {
      const last = sheet.querySelector('.cell[tabindex="0"]');
      if (last) last.tabIndex = -1;
      const entry = sheet.querySelector(`.cell[data-date="${selected}"]`);
      if (entry) entry.tabIndex = 0;
    }
    if (index >= 0) {
      sheet.querySelectorAll(`td:nth-child(${index + 2})`).forEach((el) => el.classList.add('selected'));
      $('openDay').textContent = `View ${fmt(selected, { day: 'numeric', month: 'short' })} ↓`;
      positionMarker();
    }
    const year = $('yearGrid');
    const old = year.querySelector('[aria-pressed=true]');
    if (old) old.setAttribute('aria-pressed', 'false');
    const day = year.querySelector(`[data-date="${selected}"]`);
    if (day) day.setAttribute('aria-pressed', 'true');
  }

  function scrollSheetTo(date) {
    const sc = $('sheetScroll');
    const btn = $('sheet').querySelector(`.date-btn[data-date="${date}"]`);
    if (!btn || sc.scrollWidth <= sc.clientWidth) return;
    const r = btn.getBoundingClientRect();
    const box = sc.getBoundingClientRect();
    const pinned = $('sheet').querySelector('.lab').offsetWidth;
    if (r.right > box.right || r.left < box.left + pinned) {
      sc.scrollLeft += r.left - box.left - (box.width + pinned - r.width) / 2;
    }
  }

  function positionMarker() {
    const x = $('trendSvg')._xs[sheetDates.indexOf(selected)];
    const line = $('tSelect');
    line.setAttribute('x1', x);
    line.setAttribute('x2', x);
  }

  // Daily score line above the grid, one point per day column
  function drawTrend() {
    const svg = $('trendSvg');
    const table = $('sheet');
    const btns = table.querySelectorAll('.date-btn');
    if (!btns.length) return;
    const W = table.offsetWidth;
    const H = $('trend').clientHeight;
    svg.setAttribute('width', W);
    svg.setAttribute('height', H);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const left = $('sheetInner').getBoundingClientRect().left;
    const xs = Array.from(btns, (b) => { const r = b.getBoundingClientRect(); return r.left - left + r.width / 2; });
    const pitch = xs.length > 1 ? xs[1] - xs[0] : 20;
    const x0 = xs[0] - pitch / 2;
    const x1 = xs[xs.length - 1] + pitch / 2;
    const top = $('trend').querySelector('.axis span:last-child').offsetHeight / 2;
    const bot = H - top;
    const y = (p) => bot - p * (bot - top);
    const f = (v) => v.toFixed(1);

    let s = '';
    [0, 0.5, 1].forEach((p) => {
      s += `<line class="t-grid" x1="${f(x0)}" x2="${f(x1)}" y1="${f(y(p))}" y2="${f(y(p))}"/>`;

    });

    s += `<line class="t-select" id="tSelect" y1="${top}" y2="${bot}"/>`;
    const pts = sheetDates.map((d, i) => (stateOf(d) === 'on' ? [xs[i], y(score(d).pct)] : null));
    const segs = [];
    let seg = [];
    pts.forEach((p) => { if (p) seg.push(p); else if (seg.length) { segs.push(seg); seg = []; } });
    if (seg.length) segs.push(seg);
    segs.forEach((g) => {
      const line = g.map((p, i) => `${i ? 'L' : 'M'}${f(p[0])} ${f(p[1])}`).join(' ');
      if (g.length > 1) s += `<path class="t-area" d="${line} L${f(g[g.length - 1][0])} ${bot} L${f(g[0][0])} ${bot} Z"/><path class="t-line" d="${line}"/>`;
      else s += `<circle class="t-dot" cx="${f(g[0][0])}" cy="${f(g[0][1])}" r="3"/>`;
    });
    let last = -1;
    pts.forEach((p, i) => { if (p) last = i; });
    if (last >= 0) s += `<circle class="t-dot" cx="${f(pts[last][0])}" cy="${f(pts[last][1])}" r="4"/>`;

    s += `<line class="t-cross" id="tCross" x1="0" x2="0" y1="${top}" y2="${bot}" visibility="hidden"/>`;
    s += '<circle class="t-dot" id="tDot" r="4" visibility="hidden"/>';
    xs.forEach((x, i) => { s += `<rect class="t-hit" data-i="${i}" x="${f(x - pitch / 2)}" y="0" width="${f(pitch)}" height="${H}"/>`; });
    svg.innerHTML = s;
    svg._xs = xs;
    svg._pts = pts;
    hideTip();
    positionMarker();
  }

  function showTip(i) {
    const svg = $('trendSvg');
    const tip = $('trendTip');
    if (!svg._xs || i == null) return;
    const d = sheetDates[i];
    const x = svg._xs[i];
    const p = svg._pts[i];
    const cross = $('tCross');
    const dot = $('tDot');
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    if (p) { dot.setAttribute('cx', p[0]); dot.setAttribute('cy', p[1]); dot.setAttribute('visibility', 'visible'); }
    else dot.setAttribute('visibility', 'hidden');
    const st = stateOf(d);
    const s = score(d);
    const label = fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
    tip.textContent = st === 'on' ? `${label} · ${s.done}/${s.total} · ${Math.round(s.pct * 100)}%` : `${label} · ${st === 'future' ? 'not yet' : 'not tracked'}`;
    const sc = $('sheetScroll');
    const half = tip.offsetWidth / 2 + 2;
    const min = sc.scrollLeft + half;
    const max = sc.scrollLeft + sc.clientWidth - half;
    tip.style.left = `${Math.max(min, Math.min(max, x))}px`;
    const height = $('trend').clientHeight;
    tip.style.top = `${p && p[1] < height / 2 ? height - tip.offsetHeight - 3 : 3}px`;
    tip.classList.add('show');
  }
  function hideTip() {
    $('trendTip').classList.remove('show');
    const cross = $('tCross');
    const dot = $('tDot');
    if (cross) cross.setAttribute('visibility', 'hidden');
    if (dot) dot.setAttribute('visibility', 'hidden');
  }

  // ---------- render: day log ----------
  function renderDay() {
    const d = selected;
    const day = dayOf(d) || {};
    $('dayLabel').textContent = fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
    refreshDayScore();
    $('prevDay').disabled = !editing && d <= (startDate() || today);
    $('nextDay').disabled = d >= today;
    const canEdit = editing && d <= today;

    $('checklist').innerHTML = HABITS.map((h) => `<li><label><input class="check" type="checkbox" data-habit="${h.id}"${isOn(d, h.id) ? ' checked' : ''}${canEdit ? '' : ' disabled'}> ${esc(h.label)}</label><span class="progress"></span></li>`).join('');
    renderHabitBars();

    const nums = day.n || {};
    $('nums').innerHTML = NUMS.map((n) => {
      const v = nums[n.id];
      const has = v !== undefined && v !== null && v !== '';
      let body;
      if (canEdit) {
        const attrs = n.type === 'time' ? 'type="time"' : `type="number" inputmode="decimal" min="${n.min || 0}" max="${n.max}" step="${n.step || 1}"`;
        body = `<input class="field" ${attrs} data-num="${n.id}" value="${has ? esc(v) : ''}" aria-label="${esc(n.label)}">`;
      } else {
        const shown = has ? (n.type === 'time' ? fmtTime(v) : plain.format(v) + (n.unit ? ` ${n.unit}` : '')) : '—';
        body = `<span class="num-val${has ? '' : ' empty'}">${esc(shown)}</span>`;
      }
      return `<div class="num"><span class="num-label">${esc(n.label)}</span>${body}<span class="num-goal"><span class="sr-only">Goal </span>${esc(n.goal)}</span></div>`;
    }).join('');

    const note = $('dayNote');
    if (canEdit) {
      note.innerHTML = `<label class="foot-label" for="noteInput">Note</label><textarea id="noteInput" maxlength="280" placeholder="What went well today?">${esc(day.note || '')}</textarea>`;
    } else {
      note.innerHTML = '<span class="foot-label">Note</span><p></p>';
      note.querySelector('p').textContent = day.note || 'No note for this day.';
      note.querySelector('p').classList.toggle('has-note', !!day.note);
    }
    renderDayPhotos();
  }

  function refreshDayScore() {
    const s = score(selected);
    const on = stateOf(selected) === 'on';
    $('dayScore').textContent = on ? `${s.done}/${s.total}` : '';
    const pct = $('dayPct');
    if (pct) pct.textContent = on ? `${Math.round(s.pct * 100)}%` : '—';
  }

  function renderDayPhotos() {
    const d = selected;
    const keys = (dayOf(d) && dayOf(d).p) || [];
    const alt = `Photo log, ${fmt(d, { day: 'numeric', month: 'long' })}`;
    let h = keys.map((k) => `<div class="ph"><a href="#" target="_blank" rel="noopener"><img data-photo="${esc(k)}" alt="${esc(alt)}"></a>${editing ? `<button type="button" class="ph-del" data-key="${esc(k)}">Delete</button>` : ''}</div>`).join('');
    if (editing && d <= today && keys.length < MAX_PHOTOS) h += '<label class="btn ph-add"><input type="file" accept="image/*" id="photoInput">Add photo</label>';
    if (!h) h = '<span class="muted">No photo for this day.</span>';
    $('dayPhotos').innerHTML = `<span class="foot-label">Photos</span><div class="ph-row">${h}</div>`;
    hydratePhotos($('dayPhotos'));
  }

  // ---------- render: habit bars, photos, year, goals ----------
  function renderHabitBars() {
    const { from, to } = monthRange();
    const ds = tracked(from, to);
    const month = fmt(from, { month: 'short' });
    $('habitsMonth').textContent = month;
    $('checklist').querySelectorAll('.progress').forEach((el, i) => {
      const c = ds.filter((d) => isOn(d, HABITS[i].id)).length;
      const p = ds.length ? c / ds.length : 0;
      el.innerHTML = `<span class="bar"><span style="--p:${p.toFixed(3)}"></span></span><span class="val"><span class="sr-only">${month} days completed </span>${ds.length ? `${c}/${ds.length}` : '—'}</span>`;
    });
  }

  function renderPhotoWall() {
    const all = [];
    Object.keys(data.days).sort().reverse().forEach((d) => {
      const keys = data.days[d].p || [];
      keys.slice().reverse().forEach((k) => all.push([d, k]));
    });
    $('photoCount').textContent = all.length > 12 ? `Latest 12 of ${all.length}` : all.length ? `${all.length} ${all.length === 1 ? 'photo' : 'photos'}` : '';
    if (!all.length) {
      $('photoWall').innerHTML = '<p class="empty-note">No photos yet. I add one with my daily log.</p>';
      return;
    }
    $('photoWall').innerHTML = `<div class="photo-wall">${all.slice(0, 12).map(([d, k]) => {
      const label = fmt(d, { day: 'numeric', month: 'short' });
      return `<button type="button" data-date="${d}" aria-label="Open ${label}"><img data-photo="${esc(k)}" alt=""><span>${label}</span></button>`;
    }).join('')}</div>`;
    hydratePhotos($('photoWall'));
  }

  const foldYear = window.matchMedia('(max-width: 40rem)');
  foldYear.addEventListener('change', renderYear);

  function renderYear() {
    const y = ymd(today)[0];
    const start = iso(y, 1, 1);
    const n = (utc(iso(y + 1, 1, 1)) - utc(start)) / 86400000;
    const lead = utc(start).getUTCDay();
    const weeks = Math.ceil((lead + n) / 7);
    const first = startDate();
    const entry = selected.startsWith(String(y)) && selected <= today ? selected : today;
    let days = 0;
    let good = 0;
    let html = '';
    const julyWeek = Math.floor(((utc(iso(y, 7, 1)) - utc(start)) / 86400000 + lead) / 7);
    for (const w of foldYear.matches ? [0, julyWeek] : [0]) {
      const count = foldYear.matches && !w ? julyWeek : weeks - w;
      let months = '';
      let cells = '';
      for (let i = w * 7 - lead; i < Math.min(n, (w + count) * 7 - lead); i += 1) {
        if (i < 0) { cells += '<i></i>'; continue; }
        const d = addDays(start, i);
        const col = Math.floor((i + lead) / 7) - w + 1;
        if (d.endsWith('-01') && col <= count - 2) {
          months += `<span style="grid-column:${col} / span 3">${fmt(d, { month: 'short' })}</span>`;
        }
        const trackedDay = first && d >= first && d <= today;
        const s = trackedDay ? score(d) : null;
        if (s) {
          days += 1;
          if (s.pct >= GOOD) good += 1;
        }
        const label = fmt(d, { weekday: 'short', day: 'numeric', month: 'short' });
        const value = s ? `${s.done}/${s.total}` : d > today ? 'not yet' : 'not tracked';
        cells += `<button type="button" data-l="${s ? level(s.pct) : 0}" data-date="${d}" title="${label} · ${value}" aria-label="${label}, ${value}" aria-pressed="${d === selected}" tabindex="${d === entry ? 0 : -1}"${d > today ? ' disabled' : ''}></button>`;
      }
      html += `<div class="year-months" style="--weeks:${count}" aria-hidden="true">${months}</div><div class="year-grid" style="--weeks:${count}">${cells}</div>`;
    }
    $('yearGrid').innerHTML = html;
    $('yearLabel').textContent = y;
    $('yearText').textContent = connected && days
      ? `${days} ${days === 1 ? 'day' : 'days'} tracked, ${good} at 75% or more.`
      : 'One square per day.';
  }

  function goalValue(g, v) {
    const unit = !g.unit ? '' : g.unit === '%' ? '%' : ` ${g.unit}`;
    return (g.prefix || '') + (Math.abs(v) >= 1000 ? compact.format(v) : plain.format(v)) + unit;
  }
  function goalBits(g) {
    const C = 2 * Math.PI * 18;
    const raw = data.goals[g.id];
    const has = raw !== undefined && raw !== null && Number.isFinite(Number(raw));
    const v = has ? Number(raw) : 0;
    const p = has && g.target ? Math.max(0, Math.min(1, v / g.target)) : 0;
    const ring = `<svg viewBox="0 0 44 44" aria-hidden="true"><circle class="ring-track" cx="22" cy="22" r="18"/>${p > 0 ? `<circle class="ring-fill" cx="22" cy="22" r="18" stroke-dasharray="${(p * C).toFixed(2)} ${C.toFixed(2)}"/>` : ''}</svg><span class="ring-pct">${has ? Math.round(p * 100) + '%' : '—'}</span>`;
    const meta = `${has ? goalValue(g, v) : '—'} / ${goalValue(g, g.target)}${g.by ? ` · by ${g.by}` : ''}`;
    return { ring, meta, has, raw };
  }
  function renderGoals() {
    $('goals').innerHTML = GOALS.map((g) => {
      const b = goalBits(g);
      const input = editing
        ? `<input class="field" type="number" inputmode="decimal" step="any" data-goal="${g.id}" value="${b.has ? esc(b.raw) : ''}" aria-label="Current value for ${esc(g.label)}" placeholder="now">`
        : '';
      return `<div class="goal" data-card="${g.id}"><div class="ring">${b.ring}</div><div class="goal-text"><span class="goal-name">${esc(g.label)}</span><span class="goal-meta">${esc(b.meta)}</span>${input}</div></div>`;
    }).join('');
  }
  // Update one goal's ring and numbers without touching its input (keeps the cursor where it is)
  function refreshGoal(id) {
    const g = GOALS.find((x) => x.id === id);
    const card = $('goals').querySelector(`[data-card="${id}"]`);
    if (!g || !card) return;
    const b = goalBits(g);
    card.querySelector('.ring').innerHTML = b.ring;
    card.querySelector('.goal-meta').textContent = b.meta;
  }

  function renderSchedule() {
    const t = istNow();
    const h = t.getUTCHours() + t.getUTCMinutes() / 60;
    document.querySelectorAll('#schedule .slot').forEach((li) => {
      li.classList.toggle('now', h >= Number(li.dataset.from) && h < Number(li.dataset.to));
    });
  }

  function renderMonth() { renderStats(); renderSheet(); }
  function renderAll() {
    renderDateline();
    renderLive();
    renderMonth();
    renderDay();
    renderPhotoWall();
    renderYear();
    renderGoals();
  }

  // ---------- navigation ----------
  function select(date) {
    selected = date;
    const [y, m] = ymd(date);
    if (y !== view.y || m !== view.m) { view = { y, m }; renderMonth(); }
    else markDate();
    scrollSheetTo(date);
    renderDay();
  }
  function shiftMonth(step) {
    const next = new Date(Date.UTC(view.y, view.m - 1 + step, 1));
    const y = next.getUTCFullYear();
    const m = next.getUTCMonth() + 1;
    const last = iso(y, m, daysIn(y, m));
    select(last > today ? today : last);
  }

  // ---------- data ----------
  async function load() {
    if (SHEET) { await loadSheet(); return; }
    try {
      const sep = API.includes('?') ? '&' : '?';
      const res = await fetch(`${API}${sep}t=${Date.now()}`, { cache: 'no-store', headers: token ? { Authorization: `Bearer ${token}` } : {} });
      if (res.status === 401 && token) {
        lock('Your token stopped working. Unlock again to see the full log.', true);
        return;
      }
      let body = null;
      try { body = await res.json(); } catch (e) { body = null; }
      if (!res.ok || !body) throw new Error((body && body.error) || '');
      data = { days: body.days || {}, goals: body.goals || {}, updatedAt: body.updatedAt || null };
      connected = true;
      loadError = '';
    } catch (e) {
      connected = false;
      loadError = e.message ? `The live log is offline: ${e.message}` : '';
    }
    renderAll();
  }

  // ---------- data: Google Sheet mode ----------
  // The sheet is a tab published to the web as CSV. Row 1: "Date", then one column per
  // habit titled with its short name (its label or id also works). Each later row is a day:
  // the date as YYYY-MM-DD, then the checkboxes, which Google exports as TRUE / FALSE.
  async function loadSheet() {
    try {
      let res;
      try {
        res = await fetch(SHEET, { cache: 'no-store' }); // no query string: Google's pub URLs don't need one
      } catch (e) {
        throw new Error("can't reach the Google Sheet.");
      }
      if (!res.ok) throw new Error(`the Google Sheet answered ${res.status}.`);
      data = { days: sheetDays(parseCsv(await res.text())), goals: {}, updatedAt: null };
      connected = true;
      loadError = '';
    } catch (e) {
      connected = false;
      loadError = `The live log is offline: ${e.message || 'the Google Sheet could not be read.'}`;
    }
    renderAll();
  }

  // RFC 4180 CSV: quoted fields may hold commas, line breaks and doubled quotes. CRLF or LF.
  function parseCsv(text) {
    const rows = [];
    let row = [];
    let field = '';
    let quoted = false;
    for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i += 1) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') { field += '"'; i += 1; }
        else quoted = false;
      } else if (c === '"' && field === '') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\r' || c === '\n') {
        if (c === '\r' && text[i + 1] === '\n') i += 1;
        row.push(field); rows.push(row);
        row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  const TICKED = new Set(['true', '1', 'x', '✓']);
  const cellKey = (v) => String(v == null ? '' : v).trim().replace(/\s+/g, ' ').toLowerCase();
  // Only real calendar dates written YYYY-MM-DD
  function sheetDate(v) {
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v == null ? '' : v).trim());
    if (!m) return null;
    const s = iso(Number(m[1]), Number(m[2]), Number(m[3]));
    const t = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === s ? s : null;
  }
  // Rows -> { "YYYY-MM-DD": { h: { habitId: true }, n: {} } }. Skips bad and future dates and days with no ticks.
  function sheetDays(rows) {
    const names = {};
    HABITS.forEach((h) => [h.id, h.label, h.short].forEach((k) => { names[cellKey(k)] = h.id; }));
    const head = (rows[0] || []).map(cellKey);
    const dateCol = head.includes('date') ? head.indexOf('date') : 0;
    const cols = [];
    head.forEach((k, i) => { if (i !== dateCol && names[k]) cols.push([i, names[k]]); });
    if (!cols.length) throw new Error("the Google Sheet has no habit columns. Check that it's published as CSV.");
    const days = {};
    rows.slice(1).forEach((row) => {
      const date = sheetDate(row[dateCol]);
      if (!date || date > today) return;
      cols.forEach(([i, id]) => {
        if (!TICKED.has(cellKey(row[i]))) return;
        const day = days[date] || (days[date] = { h: {}, n: {} });
        day.h[id] = true;
      });
    });
    return days;
  }

  async function reply(res) {
    let body = {};
    try { body = await res.json(); } catch (e) { body = {}; }
    if (!res.ok) {
      const err = new Error(body.error || `Server error (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return body;
  }
  async function post(path, body, withToken, keepalive) {
    let res;
    try {
      res = await fetch(`${API_ROOT}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${withToken || token}` },
        body: JSON.stringify(body),
        keepalive: !!keepalive,
      });
    } catch (e) {
      throw new Error("Can't reach the log API.");
    }
    return reply(res);
  }

  // ---------- owner mode ----------
  function status(msg, isError) {
    const el = $('ownerStatus');
    el.textContent = msg;
    el.classList.toggle('err', !!isError);
  }
  function setEditing(on) {
    editing = on && !SHEET; // the sheet is edited in Google Sheets, never here
    document.body.classList.toggle('editing', editing);
    $('unlockForm').hidden = editing;
    $('lockBtn').hidden = !editing;
  }
  async function unlock(candidate) {
    if (SHEET) return;
    status('Checking…');
    try {
      await post('log', { action: 'check' }, candidate);
      token = candidate;
      store.set(TOKEN_KEY, candidate);
      setEditing(true);
      status('Editing. Changes save as you go.');
      await load();
    } catch (e) {
      if (e.status === 401) { token = null; store.del(TOKEN_KEY); }
      setEditing(false);
      status(e.message, true);
      await load(); // still show the public log
    }
  }
  function lock(msg, isError) {
    flushAll();
    token = null;
    store.del(TOKEN_KEY);
    setEditing(false);
    status(msg || 'Locked.', isError);
    forgetPhotos();
    data = { days: {}, goals: {}, updatedAt: null };
    load();
  }
  function onSaveError(e) {
    if (e.status === 401) lock('Your token stopped working. Unlock again; the last change was not saved.', true);
    else status(`Not saved: ${e.message}`, true);
  }

  const timers = {};
  let saving = 0;
  function ensureDay(date) {
    const d = data.days[date] || (data.days[date] = { h: {}, n: {} });
    d.h = d.h || {};
    d.n = d.n || {};
    return d;
  }
  function prune(date) {
    const d = data.days[date];
    if (d && !Object.keys(d.h || {}).length && !Object.keys(d.n || {}).length && !d.note && !(d.p && d.p.length)) delete data.days[date];
  }
  function queueDay(date) {
    clearTimeout(timers[date]);
    status('Saving…');
    timers[date] = setTimeout(() => saveDay(date), 600);
  }
  async function saveDay(date, keepalive) {
    clearTimeout(timers[date]);
    delete timers[date];
    const d = data.days[date] || { h: {}, n: {} };
    saving += 1;
    try {
      const res = await post('log', { action: 'day', date, day: { h: d.h, n: d.n, note: d.note } }, null, keepalive);
      data.updatedAt = res.updatedAt;
      renderLive();
      saving -= 1;
      if (!saving && !Object.keys(timers).length) status(`Saved ${clock()}`);
    } catch (e) {
      saving -= 1;
      onSaveError(e);
    }
  }
  function flushAll() {
    Object.keys(timers).forEach((date) => saveDay(date, true));
    Object.keys(goalTimer.ids).length && saveGoals(true);
  }

  function toggle(date, id, value) {
    const d = ensureDay(date);
    const on = value === undefined ? !d.h[id] : value;
    if (on) d.h[id] = true; else delete d.h[id];
    prune(date);
    queueDay(date);
    renderMonth();
    renderHabitBars();
    renderYear();
  }

  const goalTimer = { t: null, ids: {} };
  function queueGoal(id) {
    goalTimer.ids[id] = true;
    clearTimeout(goalTimer.t);
    status('Saving…');
    goalTimer.t = setTimeout(() => saveGoals(), 700);
  }
  async function saveGoals(keepalive) {
    clearTimeout(goalTimer.t);
    const changes = {};
    Object.keys(goalTimer.ids).forEach((id) => { changes[id] = data.goals[id] === undefined ? null : data.goals[id]; });
    goalTimer.ids = {};
    try {
      const res = await post('log', { action: 'goals', goals: changes }, null, keepalive);
      data.updatedAt = res.updatedAt;
      renderLive();
      status(`Saved ${clock()}`);
    } catch (e) {
      onSaveError(e);
    }
  }

  // Photos are shrunk to 1600 px JPEG in the browser before upload. Re-drawing
  // the image also drops its EXIF data, including GPS location.
  async function shrink(file) {
    let src;
    try {
      src = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (e) {
      src = await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Couldn't read that image. Try a JPEG or PNG."));
        img.src = URL.createObjectURL(file);
      });
    }
    const k = Math.min(1, 1600 / Math.max(src.width, src.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(src.width * k);
    canvas.height = Math.round(src.height * k);
    canvas.getContext('2d').drawImage(src, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't read that image."))), 'image/jpeg', 0.84);
    });
  }
  async function uploadPhoto(file) {
    const date = selected;
    try {
      status('Preparing photo…');
      const blob = await shrink(file);
      status('Uploading photo…');
      let res;
      try {
        res = await fetch(`${API_ROOT}/photo?date=${date}`, { method: 'POST', headers: { 'Content-Type': 'image/jpeg', Authorization: `Bearer ${token}` }, body: blob });
      } catch (e) { throw new Error("Can't reach the log API."); }
      const body = await reply(res);
      ensureDay(date).p = body.p;
      status(`Photo saved ${clock()}`);
      if (selected === date) renderDayPhotos();
      renderPhotoWall();
      renderMonth();
      renderYear();
      renderHabitBars();
      refreshDayScore();
    } catch (e) {
      onSaveError(e);
    }
  }
  async function deletePhoto(key) {
    const date = key.slice(0, 10);
    try {
      status('Deleting photo…');
      let res;
      try {
        res = await fetch(photoUrl(key), { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
      } catch (e) { throw new Error("Can't reach the log API."); }
      const body = await reply(res);
      if (data.days[date]) { data.days[date].p = body.p; prune(date); }
      status('Photo deleted.');
      renderDayPhotos();
      renderPhotoWall();
      renderMonth();
      renderYear();
      renderHabitBars();
      refreshDayScore();
    } catch (e) {
      onSaveError(e);
    }
  }

  // ---------- events ----------
  $('prevMonth').addEventListener('click', () => shiftMonth(-1));
  $('nextMonth').addEventListener('click', () => shiftMonth(1));
  $('prevDay').addEventListener('click', () => select(addDays(selected, -1)));
  $('nextDay').addEventListener('click', () => { if (selected < today) select(addDays(selected, 1)); });

  $('sheet').addEventListener('click', (e) => {
    const btn = e.target.closest('.date-btn');
    if (btn) { select(btn.dataset.date); return; }
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const { date, habit } = cell.dataset;
    if (editing && date <= today) {
      toggle(date, habit);
      const replacement = $('sheet').querySelector(`[data-date="${date}"][data-habit="${habit}"]`);
      replacement.classList.add('settle');
      replacement.focus({ preventScroll: true });
    }
    select(date);
  });

  // The dense grids take one tab stop each. Arrow keys follow their layout.
  function navigateGrid(grid, selector, steps) {
    grid.addEventListener('focusin', (e) => {
      if (!e.target.matches(selector)) return;
      const old = grid.querySelector(`${selector}[tabindex="0"]`);
      if (old) old.tabIndex = -1;
      e.target.tabIndex = 0;
      if (grid === $('sheet')) scrollSheetTo(e.target.dataset.date);
    });
    grid.addEventListener('keydown', (e) => {
      if (!e.target.matches(selector) || !(e.key in steps)) return;
      e.preventDefault();
      const { date, habit } = e.target.dataset;
      const [days, rows] = steps[e.key];
      let target = `[data-date="${addDays(date, days)}"]`;
      if (habit) {
        const h = HABITS[HABITS.findIndex((item) => item.id === habit) + rows];
        if (!h) return;
        target += `[data-habit="${h.id}"]`;
      }
      grid.querySelector(selector + target)?.focus();
    });
  }
  navigateGrid($('sheet'), '.date-btn', { ArrowLeft: [-1], ArrowRight: [1] });
  navigateGrid($('sheet'), '.cell', { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] });
  navigateGrid($('yearGrid'), 'button', { ArrowLeft: [-7], ArrowRight: [7], ArrowUp: [-1], ArrowDown: [1] });

  $('sheetScroll').addEventListener('scroll', hideTip);
  $('sheet').addEventListener('focusin', (e) => {
    if (e.target.matches('.date-btn')) {
      scrollSheetTo(e.target.dataset.date);
      if (e.target.matches(':focus-visible')) showTip(sheetDates.indexOf(e.target.dataset.date));
    }
  });
  $('sheet').addEventListener('focusout', hideTip);
  $('sheet').addEventListener('keydown', (e) => { if (e.key === 'Escape') hideTip(); });

  const trendSvg = $('trendSvg');
  trendSvg.addEventListener('pointermove', (e) => {
    const hit = e.target.closest('.t-hit');
    if (hit) showTip(Number(hit.dataset.i)); else hideTip();
  });
  trendSvg.addEventListener('pointerleave', hideTip);
  trendSvg.addEventListener('click', (e) => {
    const hit = e.target.closest('.t-hit');
    if (hit) select(sheetDates[Number(hit.dataset.i)]);
  });

  $('checklist').addEventListener('change', (e) => {
    const box = e.target.closest('[data-habit]');
    if (!box || !editing) return;
    toggle(selected, box.dataset.habit, box.checked);
    refreshDayScore();
  });
  // After a number or note edit: if that changed the first logged day, the sheet needs redrawing
  function afterFieldEdit(startBefore) {
    prune(selected);
    queueDay(selected);
    if (startDate() !== startBefore) { renderMonth(); renderYear(); renderHabitBars(); refreshDayScore(); }
    else renderStats();
  }
  $('nums').addEventListener('input', (e) => {
    const field = e.target.closest('[data-num]');
    if (!field || !editing) return;
    const before = startDate();
    const d = ensureDay(selected);
    const v = field.value.trim();
    if (v === '' || (field.type === 'number' && !Number.isFinite(Number(v)))) delete d.n[field.dataset.num];
    else d.n[field.dataset.num] = field.type === 'time' ? v : Number(v);
    afterFieldEdit(before);
  });
  $('dayNote').addEventListener('input', (e) => {
    if (e.target.id !== 'noteInput' || !editing) return;
    const before = startDate();
    const d = ensureDay(selected);
    if (e.target.value.trim()) d.note = e.target.value; else delete d.note;
    afterFieldEdit(before);
  });
  $('dayPhotos').addEventListener('change', (e) => {
    if (e.target.id !== 'photoInput' || !e.target.files || !e.target.files[0]) return;
    uploadPhoto(e.target.files[0]);
  });
  $('dayPhotos').addEventListener('click', (e) => {
    const del = e.target.closest('.ph-del');
    if (!del) return;
    if (!del.classList.contains('sure')) {
      del.classList.add('sure');
      del.textContent = 'Sure?';
      setTimeout(() => { if (del.isConnected) { del.classList.remove('sure'); del.textContent = 'Delete'; } }, 3000);
      return;
    }
    deletePhoto(del.dataset.key);
  });
  // Visitors don't see the day log, so a picked day shows in the sheet instead.
  function showDay() {
    if (document.body.classList.contains('has-owner')) {
      $('day-title').focus({ preventScroll: true });
      $('day-title').scrollIntoView({ block: 'start' });
    } else {
      $('sheet-title').scrollIntoView({ block: 'start' });
      $('sheetScroll').focus({ preventScroll: true });
    }
  }
  $('photoWall').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-date]');
    if (!b) return;
    select(b.dataset.date);
    showDay();
  });
  $('yearGrid').addEventListener('click', (e) => {
    const cell = e.target.closest('button[data-date]');
    if (!cell || cell.dataset.date > today) return;
    select(cell.dataset.date);
    showDay();
  });
  $('goals').addEventListener('input', (e) => {
    const field = e.target.closest('[data-goal]');
    if (!field || !editing) return;
    const v = field.value.trim();
    if (v === '' || !Number.isFinite(Number(v))) delete data.goals[field.dataset.goal];
    else data.goals[field.dataset.goal] = Number(v);
    refreshGoal(field.dataset.goal);
    queueGoal(field.dataset.goal);
  });

  $('unlockForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('tokenInput');
    const value = input.value.trim();
    input.value = '';
    if (value) unlock(value);
  });
  $('lockBtn').addEventListener('click', () => lock());

  // Save anything pending when the tab is hidden or closed (switching apps on a phone)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
  window.addEventListener('pagehide', flushAll);

  if ('ResizeObserver' in window) {
    new ResizeObserver(drawTrend).observe($('sheet'));
    new ResizeObserver(() => scrollSheetTo(selected)).observe($('sheetScroll'));
  }
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(drawTrend);

  // A new day in India: move "today" forward
  setInterval(() => {
    renderSchedule();
    const now = istToday();
    if (now !== today) {
      const wasToday = selected === today;
      today = now;
      if (wasToday) {
        selected = now;
        const [y, m] = ymd(now);
        view = { y, m };
        scrolledOnce = false;
      }
      renderAll();
      if (SHEET) load(); // a row dated the new day was skipped as future; read it again
    }
  }, 60000);

  // ---------- start ----------
  const wantsEdit = /(^|[?&#])edit\b/.test(`${location.search.slice(1)}&${location.hash.slice(1)}`);
  if (!SHEET && (wantsEdit || token)) {
    $('owner').hidden = false;
    document.body.classList.add('has-owner');
  }
  renderSchedule();
  renderAll();
  if (token) unlock(token); else load();
})();
