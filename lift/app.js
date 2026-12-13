/* Lift Heavy: UI. Data lives only in this browser (localStorage). */
(function () {
  'use strict';
  const E = window.LiftEngine;
  const KEY = 'lift.v1';
  const $ = (s, el) => (el || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  // ---------- state ----------
  const defaults = () => ({
    v: 1,
    settings: { unit: 'lb', roundMode: 'plates', bar: 45, plates: [45, 25, 15, 10], trainDays: [2, 4, 6], minutes: 60, restartDate: E.todayISO(), lastBackup: null },
    profile: { limiters: [] },
    sessions: [], plan: null, live: null, deleted: [], updatedAt: 0,
    sync: { pass: null, token: null, repo: 'meyerocode/lift-heavy', branch: 'main', path: 'history.enc.json', lastPush: null, lastPull: null, lastHash: null },
    today: { minutes: null, energy: 2, sore: [], seed: 1, date: null },
  });
  let S = load();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* persist any upgrade made while loading */ }
  let tab = S.live ? 'session' : 'today';
  const VERSION = '2026-12-13.13'; // keep in step with sw.js and index.html
  let reloadPending = false;
  let liftEdit = false; // delete buttons in a lift's history are hidden until Edit is tapped

  function load() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY));
      if (raw && raw.v === 1) {
        const d = defaults();
        // Data used to sync into the site repo; it now lives in its own repo so the token can't touch the site
        if (raw.sync && ['meyerocode/noahco.de', 'meyerocode/lift-data'].includes(raw.sync.repo)) Object.assign(raw.sync, { repo: d.sync.repo, path: d.sync.path, lastHash: null });
        // Rounding moved from a fixed step to "round to my plates"
        if (raw.settings && raw.settings.roundMode == null) { raw.settings.roundMode = 'plates'; raw.settings.plates = [45, 25, 15, 10]; delete raw.settings.round; }
        return Object.assign(d, raw, { settings: Object.assign(d.settings, raw.settings), today: Object.assign(d.today, raw.today), sync: Object.assign(d.sync, raw.sync) });
      }
    } catch (e) { /* fall through */ }
    return defaults();
  }
  function save(touch) { if (touch !== false) S.updatedAt = Date.now(); localStorage.setItem(KEY, JSON.stringify(S)); }
  function engineState() { return { sessions: S.sessions, plan: S.plan, settings: S.settings, profile: S.profile }; }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  // ---------- small UI helpers ----------
  function toast(msg, ms) {
    const t = $('#toast');
    t.innerHTML = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms || 3500);
  }
  const chip = (label, on, attrs) => `<button class="chip${on ? ' on' : ''}" ${attrs}>${label}</button>`;
  const fmtDate = (iso) => { const d = new Date(iso + 'T12:00:00'); return `${DOW[d.getDay()]} ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })}`; };
  const idealTag = (x) => (x.ideal != null && x.w != null && Math.abs(x.ideal - x.w) >= 0.5 ? ` <small class="ideal">(${x.ideal})</small>` : '');
  const setStr = (x) => x.w ? `${x.w}${idealTag(x)}×${x.r == null ? '?' : x.r}${x.type === 'amrap' ? '+' : ''}${x.failed ? ' ✗' : ''}` : esc(x.target || (x.r ? '×' + x.r : '✓'));

  function compactSets(sets) {
    // "45×5 · 3×5 @ 175 · 230×5+"
    const out = []; let i = 0;
    while (i < sets.length) {
      let j = i; while (j + 1 < sets.length && sets[j + 1].w === sets[i].w && sets[j + 1].r === sets[i].r && sets[j + 1].type === sets[i].type && sets[i].w) j++;
      const n = j - i + 1; const x = sets[i];
      const s = n > 1 ? `${n}×${x.r == null ? (x.target || '?') : x.r}${x.w ? ' @ ' + x.w : ''}` : setStr(x);
      out.push(`<span class="t-${x.type || 'working'}">${s}</span>`); i = j + 1;
    }
    return out.join(' · ');
  }

  // ---------- views ----------
  function render() {
    document.querySelectorAll('nav button').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
    $('#nav-session').hidden = !S.live;
    const v = { today: viewToday, session: viewSession, log: viewLog, plan: viewPlan, progress: viewProgress, settings: viewSettings }[tab] || viewToday;
    const y = window.scrollY;
    $('#main').innerHTML = v();
    window.scrollTo(0, render.last === tab ? y : 0);
    render.last = tab;
  }

  function onboarding() {
    return `<section class="card hero">
      <h2>Already synced on another device?</h2>
      <p>Connect to your encrypted data in <b>${esc(S.sync.repo)}</b>.</p>
      <input type="text" class="secret" id="unlock-pass" placeholder="Passphrase" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true">
      <input type="text" class="secret" id="unlock-token" placeholder="GitHub token (github_pat_…)" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" style="margin-top:8px">
      <button class="btn primary wide" data-action="unlock">Connect &amp; unlock</button></section>
    <section class="card">
      <h2>First time here</h2>
      <p class="muted">Import your history file (JSON), then set up sync in Settings ⚙︎.</p>
      <div class="btn-grid"><label class="btn primary">Import file<input type="file" accept=".json,application/json" data-action="import-file" hidden></label>
      <button class="btn" data-action="goto" data-tab="settings">Paste JSON</button>
      <button class="btn ghost span2" data-action="fresh">Start fresh</button></div></section>`;
  }

  function viewToday() {
    const t = S.today;
    const today = E.todayISO();
    if (t.date !== today) { t.date = today; t.sore = []; t.seed = Math.floor(Math.random() * 1e6) + 1; t.minutes = null; }
    const minutes = t.minutes || S.settings.minutes;
    if (!S.sessions.length && !S.plan) return onboarding();

    const last = S.sessions.slice().sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    const dow = new Date().getDay();
    const isTrainDay = S.settings.trainDays.includes(dow);
    let planLine = '';
    if (S.plan && S.plan.active) {
      const left = S.plan.days.length - S.plan.done.length;
      const daysLeftInWeek = S.settings.trainDays.filter((d) => d >= dow && d !== 0).length + (S.settings.trainDays.includes(0) ? 1 : 0);
      planLine = `<div class="muted">5/3/1 · cycle ${S.plan.cycle}, week ${S.plan.week} (${E.WEEKS[S.plan.week].label}) · ${left} day${left === 1 ? '' : 's'} left this week${left > daysLeftInWeek ? ' · <b class="warn">more plan days than scheduled days left</b>' : ''}</div>`;
    }
    const opts = E.generate(engineState(), { date: today, minutes, energy: t.energy, sore: t.sore, seed: t.seed });

    return `
      <section class="card">
        <div class="eyebrow">${fmtDate(today)}${isTrainDay ? '' : ' · not a scheduled day'}</div>
        ${last ? `<div class="muted">Last: ${fmtDate(last.date)}, ${last.entries.map((e) => esc(E.liftName(e.lift))).join(', ')} (${E.daysBetween(last.date, today)}d ago)</div>` : ''}
        ${planLine}
        ${S.live ? '' : S.sessions.filter((x) => x.date === today && x.source === 'app' && x.title).map((x) => `<button class="btn small ghost reopen" data-action="reopen" data-id="${esc(x.id)}">Reopen today’s workout: ${esc(x.title)}</button>`).join('')}
      </section>
      <section class="card">
        <div class="lbl">Time</div>
        <div class="chips">${[30, 45, 60, 75, 90].map((m) => chip(m + 'm', m === minutes, `data-action="t-min" data-v="${m}"`)).join('')}</div>
        <div class="lbl">Energy</div>
        <div class="chips">${[[1, 'Low'], [2, 'OK'], [3, 'Good']].map(([v, l]) => chip(l, v === t.energy, `data-action="t-energy" data-v="${v}"`)).join('')}</div>
        <div class="lbl">Sore / beat up</div>
        <div class="chips">${['legs', 'back', 'shoulders', 'chest'].map((a) => chip(a, t.sore.includes(a), `data-action="t-sore" data-v="${a}"`)).join('')}</div>
      </section>
      <div class="between"><h2>Options</h2><button class="btn small" data-action="shuffle">↻ Shuffle</button></div>
      ${opts.map((o, i) => `
        <section class="card option ${i === 0 ? 'top' : ''}">
          <div class="between"><h3>${esc(o.title)}</h3><span class="pill">~${o.minutes} min</span></div>
          <ul class="why">${o.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
          <div class="entries">${o.entries.map((e) => `<div class="ent"><b>${esc(E.liftName(e.lift))}</b> <span class="sets">${e.block ? esc(e.note || e.sets.map((s) => s.target).join(' · ')) : compactSets(e.sets)}</span></div>`).join('')}</div>
          <button class="btn primary wide" data-action="start" data-i="${i}">Start this</button>
        </section>`).join('')}
      <p class="muted center">Want a second opinion? <button class="link" data-action="copy-context">Copy my context for Claude</button></p>`;
  }

  function viewSession() {
    const L = S.live;
    if (!L) return '<p class="muted">No session in progress.</p>';
    return `
      <section class="card"><div class="between"><h2>${esc(L.title)}</h2><span class="pill">${fmtDate(L.date)}</span></div>
        ${L.why ? `<ul class="why">${L.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>` : ''}</section>
      ${L.entries.map((e, ei) => `
        <section class="card ent-card">
          <div class="between"><h3>${esc(E.liftName(e.lift))}</h3><span>${e.saved ? '<span class="badge">saved</span> ' : ''}${e.scheme ? `<span class="pill">${esc(e.scheme)}</span>` : ''}</span></div>
          ${e.tip ? `<p class="tip">${esc(e.tip)}</p>` : ''}${e.block && e.note ? `<p class="tip">${esc(e.note)}</p>` : ''}
          <div class="sets-tbl">${e.block || e.accessory ? '' : '<div class="set head"><span></span><span>lb</span><span></span><span>reps</span><span></span><span>plates/side</span></div>'}${e.sets.map((s, si) => setRow(s, ei, si)).join('')}</div>
          <div class="between">
            <button class="btn small ghost" data-action="add-set" data-e="${ei}">+ set</button>
            <div class="chips rpe"><span class="muted small">RPE</span>${[6, 7, 8, 9, 10].map((r) => chip(r, e.rpe === r, `data-action="rpe" data-e="${ei}" data-v="${r}"`)).join('')}</div>
          </div>
          <input class="note" placeholder="Note (felt, pain, cues…)" value="${esc(e.note && !e.block ? e.note : (e.userNote || ''))}" data-field="note" data-e="${ei}">
          <button class="btn wide ${e.saved ? 'ghost' : ''} ent-save" data-action="save-ent" data-e="${ei}">${e.saved ? `Saved ✓ · update ${esc(E.liftName(e.lift))}` : `Save ${esc(E.liftName(e.lift))} to log`}</button>
        </section>`).join('')}
      <section class="card">
        <h3>Add exercise</h3>
        <div class="row">${exerciseSelect('add-ex')}<button class="btn" data-action="add-ex">Add</button></div>
        <input id="add-ex-other" class="ex-other" placeholder="Exercise name" hidden>
      </section>
      <div class="row sticky-actions">${L.entries.some((e) => e.saved) ? '' : '<button class="btn ghost" data-action="discard">Discard</button>'}<button class="btn primary grow" data-action="finish">Finish workout</button></div>`;
  }

  function setRow(s, ei, si) {
    const lbl = { warmup: 'warm', amrap: s.r ? `${s.planR || s.r}+` : '+', supplemental: 'supp', joker: 'joker' }[s.type] || '';
    if (s.type === 'mobility' || s.type === 'metcon') {
      return `<div class="set ${s.done ? 'done' : ''}"><button class="check" data-action="toggle" data-e="${ei}" data-s="${si}">${s.done ? '✓' : ''}</button><span class="grow">${esc(s.target)}</span></div>`;
    }
    return `<div class="set t-${s.type} ${s.done ? 'done' : ''}">
      <button class="check" data-action="toggle" data-e="${ei}" data-s="${si}">${s.done ? '✓' : ''}</button>
      <input inputmode="decimal" value="${s.w == null ? '' : s.w}" placeholder="lb" data-field="w" data-e="${ei}" data-s="${si}">
      <span class="x">×</span>
      <input inputmode="numeric" value="${s.r == null ? '' : s.r}" placeholder="${esc(s.target || 'reps')}" data-field="r" data-e="${ei}" data-s="${si}">
      <span class="tag">${lbl}</span>
      <span class="plates">${s.w ? esc(E.plateText(+s.w, S.settings)) : ''}${s.ideal != null && s.w != null && Math.abs(s.ideal - s.w) >= 0.5 ? `<small class="ideal">exact ${s.ideal}</small>` : ''}</span>
    </div>`;
  }

  // Grouped exercise picker: Recent, the catalog, your custom names, then "Other" for free text
  function exerciseSelect(elId, selected) {
    const recent = [];
    for (const x of S.sessions.slice().sort((a, b) => (a.date < b.date ? 1 : -1)))
      for (const e of x.entries) if (E.LIFTS[e.lift] && !recent.includes(e.lift) && recent.length < 6) recent.push(e.lift);
    const custom = [...new Set(S.sessions.flatMap((x) => x.entries.map((e) => e.lift)).filter((l) => !E.LIFTS[l]))].sort();
    let picked = false;
    const opt = (id) => { const sel = !picked && id === selected; if (sel) picked = true; return `<option value="${esc(id)}"${sel ? ' selected' : ''}>${esc(E.liftName(id))}</option>`; };
    return `<select id="${elId}" data-action="ex-pick" class="grow">
      <option value="">Choose exercise…</option>
      ${recent.length ? `<optgroup label="Recent">${recent.map(opt).join('')}</optgroup>` : ''}
      ${E.CATALOG.map((g) => `<optgroup label="${esc(g.group)}">${g.items.map(([id]) => opt(id)).join('')}</optgroup>`).join('')}
      ${custom.length ? `<optgroup label="Your exercises">${custom.map(opt).join('')}</optgroup>` : ''}
      <option value="__other">Other (type it)…</option></select>`;
  }
  function pickedExercise(elId) {
    const v = $('#' + elId).value;
    if (v !== '__other') return v;
    const t = $('#' + elId + '-other').value.trim();
    return t ? E.idFor(t) : '';
  }

  function viewLog() {
    const f = S.logFilter || '';
    const sessions = S.sessions.slice().sort((a, b) => (a.date < b.date ? 1 : -1))
      .filter((s) => !f || s.entries.some((e) => e.lift === f));
    return `
      <section class="card">
        <h2>Quick log</h2>
        <div class="grid2">
          <label class="span2">Exercise${exerciseSelect('q-lift', S.lastLogLift)}<input id="q-lift-other" class="ex-other" placeholder="Exercise name" hidden></label>
          <label>Weight (lb)<input id="q-w" inputmode="decimal" placeholder="e.g. 135"></label>
          <label>Sets × reps<div class="row"><input id="q-sets" inputmode="numeric" value="1" class="short"><span class="x">×</span><input id="q-reps" inputmode="numeric" placeholder="5" class="short"></div></label>
          <label>Date<input type="date" id="q-date" value="${E.todayISO()}"></label>
          <label>RPE<select id="q-rpe"><option value="">–</option>${[5, 6, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((r) => `<option>${r}</option>`).join('')}</select></label>
          <label class="span2">Note<input id="q-note" placeholder="optional"></label>
        </div>
        <button class="btn primary wide" data-action="quick-add">Add to log</button>
      </section>
      <div class="between"><h2>History</h2>
        <select data-action="log-filter" class="filter"><option value="">All exercises</option>${[...E.MAIN, ...[...new Set(S.sessions.flatMap((x) => x.entries.map((e) => e.lift)))].filter((l) => !E.MAIN.includes(l)).sort((a, b) => E.liftName(a).localeCompare(E.liftName(b)))].map((l) => `<option value="${esc(l)}" ${f === l ? 'selected' : ''}>${esc(E.liftName(l))}</option>`).join('')}</select></div>
      ${sessions.map((s) => `
        <section class="card hist">
          <div class="between"><b>${fmtDate(s.date)}</b><span class="muted small">${esc(s.source || '')}</span></div>
          ${s.note ? `<div class="muted small">${esc(s.note)}</div>` : ''}
          ${s.entries.map((e) => `<div class="ent"><button class="lift-link" data-action="lift-open" data-l="${esc(e.lift)}">${esc(E.liftName(e.lift))}</button>${e.scheme ? ` <span class="pill sm">${esc(e.scheme)}</span>` : ''}
            <span class="sets">${compactSets(e.sets.filter((x) => x.type !== 'warmup'))}</span>${e.rpe ? ` <span class="muted small">RPE ${e.rpe}</span>` : ''}
            ${e.note ? `<div class="muted small">${esc(e.note)}</div>` : ''}</div>`).join('')}
        </section>`).join('') || '<p class="muted">Nothing logged yet.</p>'}`;
  }

  function viewPlan() {
    const P = S.plan;
    const sugg = E.suggestTMs(S.sessions, S.settings.restartDate);
    if (!P || !P.active) {
      return `<section class="card"><h2>Start a 5/3/1 cycle</h2>
        <p class="muted">Training maxes are suggested from your history (~67% of your pre-layoff best low-rep sets). Start light: the + sets will tell you within 2–3 weeks if they're too low.</p>
        <div class="grid2">${E.MAIN.map((l) => `<label>${E.LIFTS[l].name} TM<input id="tm-${l}" inputmode="decimal" value="${sugg[l]}"></label>`).join('')}</div>
        <label>Layout<select id="p-layout">${Object.entries(E.LAYOUTS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select></label>
        <label>Supplemental<select id="p-supp"><option value="fsl">FSL: 3×5 at your first-set weight (recommended)</option><option value="bbb">BBB: 5×10 at 50% of TM (high volume)</option><option value="none">None: main sets only</option></select></label>
        <button class="btn primary wide" data-action="plan-start">Start cycle 1</button></section>`;
    }
    const checks = E.MAIN.map((l) => E.tmCheck(P, l)).filter(Boolean);
    return `
      <section class="card">
        <div class="between"><h2>Cycle ${P.cycle} · Week ${P.week}</h2><span class="pill">${E.WEEKS[P.week].label}</span></div>
        <div class="muted">${esc(E.LAYOUTS[P.layout].label)} · supplemental: ${P.supplemental.toUpperCase()} · deload ${P.deload ? 'on' : 'off'}</div>
        ${checks.map((c) => `<div class="notice">${E.LIFTS[c.lift].name}: your + set (${c.from.w}×${c.from.r}) suggests a TM of ~${c.implied} vs ${c.tm}. <button class="link" data-action="tm-bump" data-l="${c.lift}" data-v="${c.implied}">Raise to ${c.implied}</button></div>`).join('')}
      </section>
      ${P.days.map((lifts, i) => `
        <section class="card ${P.done.includes(i) ? 'dim' : ''}">
          <div class="between"><h3>Day ${i + 1}: ${lifts.map((l) => E.LIFTS[l].name).join(' + ')}</h3>
            ${P.done.includes(i) ? '<span class="pill ok">done</span>' : `<button class="btn small" data-action="plan-run" data-d="${i}">Start</button>`}</div>
          ${lifts.map((l) => `<div class="ent"><b>${E.LIFTS[l].short}</b> <span class="sets">${E.wendlerSets(P.tm[l], P.week, E.rounder(S.settings)).map(setStr).join(' · ')}</span> <span class="muted small">TM ${P.tm[l]}</span></div>`).join('')}
        </section>`).join('')}
      <section class="card">
        <h3>Cycle at a glance (top sets)</h3>
        <table class="tbl"><tr><th></th>${[1, 2, 3, 4].filter((w) => P.deload || w < 4).map((w) => `<th class="${w === P.week ? 'cur' : ''}">${E.WEEKS[w].label}</th>`).join('')}</tr>
        ${E.MAIN.map((l) => `<tr><td>${E.LIFTS[l].short}</td>${[1, 2, 3, 4].filter((w) => P.deload || w < 4).map((w) => { const s = E.wendlerSets(P.tm[l], w, E.rounder(S.settings))[2]; return `<td class="${w === P.week ? 'cur' : ''}">${s.w}×${s.r}${s.type === 'amrap' ? '+' : ''}${Math.abs(s.ideal - s.w) >= 0.5 ? `<small class="ideal">${s.ideal}</small>` : ''}</td>`; }).join('')}</tr>`).join('')}</table>
      </section>
      <section class="card">
        <h3>Adjust</h3>
        <div class="grid2">${E.MAIN.map((l) => `<label>${E.LIFTS[l].short} training max <span class="hint">suggested ${sugg[l]}</span><input inputmode="decimal" value="${P.tm[l]}" data-action="tm-set" data-l="${l}"></label>`).join('')}</div>
        <div class="grid2">
          <label>Week<select data-action="plan-week">${[1, 2, 3, 4].map((w) => `<option value="${w}" ${w === P.week ? 'selected' : ''}>${w}: ${E.WEEKS[w].label}</option>`).join('')}</select></label>
          <label>Deload week<select data-action="plan-deload"><option value="1" ${P.deload ? 'selected' : ''}>On</option><option value="0" ${!P.deload ? 'selected' : ''}>Off</option></select></label>
          <label class="span2">Supplemental (extra sets after the main 3)<select data-action="plan-supp">${[['fsl', 'FSL: 3×5 at your first-set weight'], ['bbb', 'BBB: 5×10 at 50% of TM (high volume)'], ['none', 'None: main sets only']].map(([k, t]) => `<option ${k === P.supplemental ? 'selected' : ''} value="${k}">${t}</option>`).join('')}</select></label>
          <label class="span2">Layout<select data-action="plan-layout">${Object.entries(E.LAYOUTS).map(([k, v]) => `<option value="${k}" ${k === P.layout ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
        </div>
        ${P.history.length ? `<h3>Past cycles</h3>${P.history.map((h) => `<div class="muted small">Cycle ${h.cycle}: ${Object.entries(h.changes).map(([l, c]) => `${E.LIFTS[l].short} ${c.from}→${c.to}${c.missed ? '!' : ''}`).join(' · ')}</div>`).join('')}` : ''}
        <button class="btn ghost danger wide" data-action="plan-end">End plan</button>
      </section>`;
  }

  function sparkline(series, restart, opts) {
    opts = opts || {};
    if (series.length < 2) return '<div class="muted small">Not enough data for a chart yet.</div>';
    const W = 320, H = opts.h || 90, padL = opts.labels ? 30 : 6, padR = 6, padT = 8, padB = opts.labels ? 18 : 6;
    const vs = series.map((p) => p.v), min = Math.min(...vs), max = Math.max(...vs);
    const lo = min - (max - min || max) * 0.08, hi = max + (max - min || max) * 0.05;
    const x = (i) => padL + (i * (W - padL - padR)) / (series.length - 1);
    const y = (v) => H - padB - ((v - lo) / (hi - lo || 1)) * (H - padT - padB);
    const cut = series.findIndex((p) => p.date >= restart);
    const pts = series.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`);
    const pre = cut === -1 ? pts : pts.slice(0, cut);
    const post = cut === -1 ? [] : pts.slice(cut);
    const short = (iso) => { const dt = new Date(iso + 'T12:00:00'); return dt.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }); };
    const labels = opts.labels ? `
      <text x="${padL - 4}" y="${y(max) + 3}" class="ax" text-anchor="end">${max}</text>
      <text x="${padL - 4}" y="${y(min) + 3}" class="ax" text-anchor="end">${min}</text>
      <line x1="${padL}" x2="${W - padR}" y1="${y(max)}" y2="${y(max)}" class="grid"/>
      <line x1="${padL}" x2="${W - padR}" y1="${y(min)}" y2="${y(min)}" class="grid"/>
      <text x="${padL}" y="${H - 4}" class="ax">${short(series[0].date)}</text>
      ${cut > 0 ? `<text x="${cut === series.length - 1 ? W - padR : x(cut)}" y="${H - 4}" class="ax" text-anchor="${cut === series.length - 1 ? 'end' : 'middle'}">${short(series[cut].date)}</text>` : ''}
      <text x="${W - padR}" y="${H - 4}" class="ax" text-anchor="end">${cut === series.length - 1 ? '' : short(series[series.length - 1].date)}</text>` : '';
    return `<svg viewBox="0 0 ${W} ${H}" class="spark" style="height:${H}px" role="img" aria-label="${esc(opts.label || 'Estimated 1RM over sessions')}">
      ${labels}
      ${pre.length > 1 ? `<polyline points="${pre.join(' ')}" class="pre"/>` : ''}
      ${cut > 0 ? `<line x1="${x(cut) - 4}" x2="${x(cut) - 4}" y1="${padT}" y2="${H - padB}" class="gap"/>` : ''}
      ${post.length > 1 ? `<polyline points="${post.join(' ')}" class="post"/>` : ''}
      ${series.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${opts.labels ? 3 : 2.5}" class="${cut !== -1 && i >= cut ? 'post' : 'pre'}"><title>${p.date}: ${p.v}</title></circle>`).join('')}
    </svg>`;
  }

  function viewLiftDetail(l) {
    const r = S.settings.restartDate;
    const rows = E.liftHistory(S.sessions, l, r);
    const weighted = rows.some((x) => x.best);
    const metric = S.progressMetric === 'e1rm' ? 'e1rm' : 'top';
    const series = rows.filter((x) => !x.deload && (metric === 'e1rm' ? x.best : x.top)).map((x) => ({ date: x.date, v: metric === 'e1rm' ? x.best.e1rm : x.top.w }));
    const pre = E.heaviest(S.sessions, l, { before: r }), now = E.heaviest(S.sessions, l, { since: r });
    const pct = pre && now ? Math.round((now.w / pre.w) * 100) : null;
    const row = (x) => {
      const sets = x.sets.filter((q) => q.type !== 'warmup');
      const dl = x.delta;
      return `<div class="hrow${x.deload ? ' dim' : ''}">
        <div class="hrow-main">
          <div class="hrow-date"><b>${fmtDate(x.date)}</b>${x.scheme ? ` <span class="pill sm">${esc(x.scheme)}</span>` : ''}${x.pr ? ' <span class="badge">PR</span>' : x.eraPr ? ' <span class="badge alt">best since return</span>' : ''}</div>
          <div class="sets small">${compactSets(sets) || ''}${x.rpe ? ` · RPE ${x.rpe}` : ''}${x.era === 'now' && x.volume ? ` · ${x.volume.toLocaleString()} lb vol` : ''}</div>
          ${x.note ? `<div class="muted small">${esc(x.note)}</div>` : ''}
        </div>
        <div class="hrow-num">${x.top ? `<span class="num">${x.top.w}</span><span class="muted small">×${x.top.r}</span>${dl != null && dl !== 0 ? `<span class="delta ${dl > 0 ? 'up' : 'down'}">${dl > 0 ? '▲' : '▼'} ${Math.abs(dl)}</span>` : ''}${x.best ? `<span class="muted xs">e1RM ${x.best.e1rm}</span>` : ''}` : ''}</div>
        ${liftEdit ? `<button class="btn small danger hrow-del" data-action="del-lift-day" data-l="${esc(l)}" data-date="${x.date}">Delete</button>` : ''}
      </div>`;
    };
    const group = (era, title) => {
      const list = rows.filter((x) => x.era === era).reverse();
      return list.length ? `<div class="era-head"><span>${title}</span><span class="muted small">${list.length} session${list.length === 1 ? '' : 's'}</span></div>${list.map(row).join('')}` : '';
    };
    return `
      <button class="link back" data-action="lift-close">‹ Progress</button>
      <section class="card">
        <div class="between"><h2>${esc(E.liftName(l))}</h2>${S.plan && S.plan.tm[l] ? `<span class="pill">TM ${S.plan.tm[l]}</span>` : ''}</div>
        ${weighted ? `<div class="stats">
          <div><span class="big">${now ? now.w : '–'}</span><span class="muted small">now${now ? ` · ×${now.r}` : ''}</span></div>
          <div><span class="big dim">${pre ? pre.w : '–'}</span><span class="muted small">before layoff${pre ? ` · ×${pre.r}` : ''}</span></div>
          <div><span class="big">${pct != null ? pct + '%' : '–'}</span><span class="muted small">of old</span></div>
        </div>
        <div class="chips" style="margin-top:6px">${chip('Top weight', metric === 'top', 'data-action="metric" data-v="top"')}${chip('Est. 1RM', metric === 'e1rm', 'data-action="metric" data-v="e1rm"')}</div>
        ${sparkline(series, r, { h: 170, labels: true, label: `${E.liftName(l)} ${metric === 'e1rm' ? 'estimated 1RM' : 'top weight'} over time` })}
        <p class="muted small">Each point is one training day's ${metric === 'e1rm' ? 'best set as an estimated 1RM' : 'heaviest completed set'}. Deloads are left off the chart.</p>` : `<p class="muted small">${l === 'metcon' ? 'Conditioning workouts, with the result and your notes. Nothing to chart.' : 'No weighted sets logged, so there’s nothing to chart.'}</p>`}
      </section>
      <section class="card">
        <div class="between"><h3>History</h3><button class="btn small ${liftEdit ? 'primary' : 'ghost'}" data-action="lift-edit">${liftEdit ? 'Done' : 'Edit'}</button></div>
        ${weighted ? '<p class="muted small">Number on the right is the heaviest weight you lifted that day (×reps); ▲▼ is the change from the previous session. PR = heaviest ever. The small e1RM is the estimated one-rep max, for reference.</p>' : ''}
        ${group('now', 'Since returning')}${group('before', 'Before the layoff')}
        ${rows.length ? '' : '<p class="muted">No history for this lift.</p>'}
      </section>`;
  }

  function viewProgress() {
    if (S.progressLift) return viewLiftDetail(S.progressLift);
    const r = S.settings.restartDate;
    const others = [...new Set(S.sessions.flatMap((x) => x.entries.map((e) => e.lift)))].filter((l) => !E.MAIN.includes(l))
      .map((l) => ({ l, n: new Set(S.sessions.filter((x) => x.entries.some((e) => e.lift === l)).map((x) => x.date)).size }))
      .sort((a, b) => E.liftName(a.l).localeCompare(E.liftName(b.l)));
    const otherCard = others.length ? `<section class="card"><h3>Other lifts</h3>${others.map((o) => `<button class="row-link" data-action="lift-open" data-l="${esc(o.l)}"><span>${esc(E.liftName(o.l))}</span><span class="muted small">${o.n} day${o.n === 1 ? '' : 's'} ›</span></button>`).join('')}</section>` : '';
    return `<p class="muted">Heaviest weight actually lifted, any reps. Gray = before the layoff, bright = since ${fmtDate(r)}. Tap a lift for its full history.</p>` + E.MAIN.map((l) => {
      const pre = E.heaviest(S.sessions, l, { before: r });
      const now = E.heaviest(S.sessions, l, { since: r });
      const pct = pre && now ? Math.round((now.w / pre.w) * 100) : null;
      const series = E.liftHistory(S.sessions, l, r).filter((x) => !x.deload && x.top).map((x) => ({ date: x.date, v: x.top.w }));
      return `<section class="card tappable" data-action="lift-open" data-l="${l}">
        <div class="between"><h3>${E.LIFTS[l].name}</h3><span class="more">History ›</span></div>
        <div class="stats">
          <div><span class="big">${now ? now.w : '–'}</span><span class="muted small">now${now ? ` · ×${now.r}` : ''}</span></div>
          <div><span class="big dim">${pre ? pre.w : '–'}</span><span class="muted small">before layoff${pre ? ` · ×${pre.r}` : ''}</span></div>
          <div><span class="big">${pct != null ? pct + '%' : '–'}</span><span class="muted small">of old</span></div>
        </div>
        ${pre ? `<div class="muted small">Old best: ${pre.w}×${pre.r} on ${fmtDate(pre.date)}</div>` : ''}
        ${sparkline(series, r)}
      </section>`;
    }).join('') + otherCard;
  }

  function viewSettings() {
    const st = S.settings;
    return `
      <section class="card"><h2>Schedule</h2>
        <div class="lbl">Training days</div>
        <div class="chips">${DOW.map((d, i) => chip(d, st.trainDays.includes(i), `data-action="s-day" data-v="${i}"`)).join('')}</div>
        <div class="grid2">
          <label>Usual session (min)<input inputmode="numeric" value="${st.minutes}" data-action="s-set" data-k="minutes"></label>
          <label>Restart date<input type="date" value="${st.restartDate}" data-action="s-set" data-k="restartDate"></label>
          <label>Round weights to<select data-action="s-set" data-k="roundMode">${[['plates', 'My plates'], ['5', 'Nearest 5 lb'], ['2.5', 'Nearest 2.5 lb']].map(([k, t]) => `<option value="${k}" ${String(st.roundMode) === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
          <label>Bar weight<input inputmode="numeric" value="${st.bar}" data-action="s-set" data-k="bar"></label>
        </div>
        <div class="lbl">Plates you have (pairs)</div>
        <div class="chips">${[45, 35, 25, 15, 10, 5, 2.5].map((w) => chip(w, (st.plates || []).includes(w), `data-action="s-plate" data-v="${w}"`)).join('')}</div>
        <p class="muted small">${st.roundMode === 'plates' ? `Loadable with these: ${[...new Set([45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100].map((w) => E.rounder(st)(w)))].join(', ')}…` : 'Rounding to a fixed step; plate math still uses these plates.'} The exact percentage weight shows in small text wherever rounding changes it.</p></section>
      <section class="card"><h2>Limiters &amp; notes</h2>
        <p class="muted small">One per line. The generator reads these (e.g. "squat" adds hip/ankle prep).</p>
        <textarea rows="${Math.max(3, (S.profile.limiters || []).reduce((n, l) => n + Math.ceil(l.length / 34), 1))}" data-action="limiters">${esc((S.profile.limiters || []).join('\n'))}</textarea></section>
      ${syncCard()}
      <section class="card"><h2>Data</h2>
        <p class="muted small">Your log lives on this device${S.sync.pass && S.sync.token ? ' and syncs, encrypted, to your data repo' : ''}. On iPhone, keep the app on your Home Screen, or Safari may clear its data after a week without visits. Last backup: <b>${st.lastBackup ? fmtDate(st.lastBackup) : 'never'}</b>.</p>
        <div class="btn-grid">
          <button class="btn" data-action="export">Export backup</button>
          <label class="btn">Import file<input type="file" accept=".json,application/json" data-action="import-file" hidden></label>
          <button class="btn span2" data-action="copy-context">Copy context for Claude</button>
        </div>
        <textarea id="paste" rows="3" placeholder="…or paste history JSON here"></textarea>
        <button class="btn wide" data-action="import-paste">Import pasted JSON</button>
        <button class="btn ghost danger wide" data-action="wipe">Erase all data on this device</button></section>
      <p class="muted small center">Lift Heavy · version ${VERSION}</p>`;
  }

  function syncCard() {
    const y = S.sync;
    const when = (t) => (t ? new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never');
    return `<section class="card"><h2>Repo sync (encrypted)</h2>
      <p class="muted small">Encrypted on this device (AES-256) before it's committed to a separate data repo, so the token never needs access to the site. The repo holds ciphertext only; without the passphrase nobody can open it, including you.</p>
      <label>Data repo <input value="${esc(y.repo)}" data-action="s-repo" autocomplete="off" spellcheck="false"></label>
      <label>Passphrase <input type="text" class="secret" id="sy-pass" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" placeholder="${y.pass ? '•••••••• (set; type to change)' : 'long and memorable, 4+ words'}"></label>
      <label>GitHub token <span class="small">(<a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained</a>: only <b>${esc(y.repo)}</b>, Contents read &amp; write)</span>
        <input type="text" class="secret" id="sy-token" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" data-1p-ignore data-lpignore="true" placeholder="${y.token ? '•••••••• (set)' : 'github_pat_…'}"></label>
      <button class="btn primary wide" data-action="sync-save">Save</button>
      <div class="btn-grid"><button class="btn" data-action="sync-now" ${y.pass && y.token ? '' : 'disabled'}>Sync now</button>
        <button class="btn ghost" data-action="sync-forget">Forget here</button></div>
      <p class="muted small">Saved to repo: ${when(y.lastPush)} · Pulled: ${when(y.lastPull)}${y.pass && !y.token ? ' · read-only (no token): pulls from the site, can’t save' : ''}</p></section>`;
  }

  // ---------- encrypted repo sync ----------
  const V = window.LiftVault;
  const hash = (str) => { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return h; };
  function payload() {
    const settings = Object.assign({}, S.settings); delete settings.lastBackup;
    return { schema: 'lift-log/v1', updatedAt: S.updatedAt, sessions: S.sessions, plan: S.plan, profile: S.profile, settings, deleted: S.deleted, applied: S.applied || [] };
  }
  // Merge a decrypted remote copy into local state. Sessions are unioned by id (deletions travel as tombstones);
  // plan/profile/settings come from whichever side changed last.
  function mergeRemote(r) {
    const tomb = new Set([...(S.deleted || []), ...(r.deleted || [])]);
    const remoteNewer = (r.updatedAt || 0) > (S.updatedAt || 0);
    const [base, other] = remoteNewer ? [r.sessions || [], S.sessions] : [S.sessions, r.sessions || []];
    const ids = new Set(base.map((x) => x.id));
    const before = JSON.stringify(S.sessions.map((x) => x.id).sort());
    S.sessions = base.concat(other.filter((x) => !ids.has(x.id))).filter((x) => !tomb.has(x.id));
    S.deleted = [...tomb];
    S.applied = [...new Set([...(S.applied || []), ...(r.applied || [])])];
    if (remoteNewer) {
      if (r.plan) S.plan = r.plan;
      if (r.profile) S.profile = r.profile;
      if (r.settings) {
        const keep = { roundMode: S.settings.roundMode, plates: S.settings.plates };
        S.settings = Object.assign(S.settings, r.settings);
        if (r.settings.roundMode == null) { Object.assign(S.settings, keep); delete S.settings.round; } // copy from before plate rounding
      }
      S.updatedAt = r.updatedAt;
    }
    return remoteNewer || before !== JSON.stringify(S.sessions.map((x) => x.id).sort());
  }
  function ghError(status) {
    if (status === 401) return 'GitHub rejected the token (401): it was mistyped, cut off, expired or revoked. Paste it again in Settings.';
    if (status === 403 || status === 404) return `GitHub ${status}: the token can’t reach ${S.sync.repo}. Check it’s scoped to that repo with Contents: Read and write.`;
    if (status === 409) return 'GitHub 409: another device saved at the same moment. Tap Sync now again.';
    return `GitHub error ${status}.`;
  }
  const tokenLooksRight = (t) => /^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t);
  function ghUrl() { return `https://api.github.com/repos/${S.sync.repo}/contents/${S.sync.path}`; }
  function ghHeaders() { return { Authorization: `Bearer ${S.sync.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' }; }
  async function fetchRemote() {
    if (S.sync.token) {
      const r = await fetch(`${ghUrl()}?ref=${encodeURIComponent(S.sync.branch)}&t=${Date.now()}`, { headers: ghHeaders(), cache: 'no-store' });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(ghError(r.status));
      const j = await r.json();
      return { env: JSON.parse(V.fromB64Text(j.content)), sha: j.sha };
    }
    const r = await fetch(`https://raw.githubusercontent.com/${S.sync.repo}/${S.sync.branch}/${S.sync.path}?t=${Date.now()}`, { cache: 'no-store' });
    return r.ok ? { env: await r.json(), sha: null } : null;
  }
  async function pull(quiet) {
    if (!S.sync.pass || !V) return;
    try {
      const rem = await fetchRemote();
      const changed = rem ? mergeRemote(await V.open(rem.env, S.sync.pass)) : false;
      S.sync.lastPull = Date.now(); save(false);
      const got = await processInbox();
      if ((changed || got) && tab !== 'session') render();
    } catch (e) { if (!quiet) toast('Sync: ' + esc(e.message), 6000); }
  }

  // Inbox: plain JSON files dropped into <repo>/inbox/ (e.g. by Claude) are merged, saved
  // encrypted, then deleted, so plaintext only sits in the repo until a device syncs.
  async function processInbox() {
    if (!S.sync.token || !S.sync.pass) return 0;
    const base = `https://api.github.com/repos/${S.sync.repo}/contents/inbox`;
    const ref = `ref=${encodeURIComponent(S.sync.branch)}&t=${Date.now()}`;
    const r = await fetch(`${base}?${ref}`, { headers: ghHeaders(), cache: 'no-store' });
    if (r.status === 404) return 0;
    if (!r.ok) throw new Error(ghError(r.status));
    const list = await r.json();
    const files = (Array.isArray(list) ? list : []).filter((f) => f.type === 'file' && /\.json$/i.test(f.name));
    if (!files.length) return 0;
    let added = 0; const done = [];
    for (const f of files) {
      const fr = await fetch(`${base}/${encodeURIComponent(f.name)}?${ref}`, { headers: Object.assign(ghHeaders(), { Accept: 'application/vnd.github.raw+json' }), cache: 'no-store' });
      if (!fr.ok) continue;
      try { added += mergeImport(JSON.parse(await fr.text())).added; done.push(f); }
      catch (e) { toast(`Inbox: couldn’t read ${esc(f.name)}. Left it in place.`, 6000); }
    }
    if (!done.length) return 0;
    save();
    if (!(await push({ quiet: true }))) return 0; // only delete once the encrypted copy is safe
    for (const f of done) {
      await fetch(`${base}/${encodeURIComponent(f.name)}`, { method: 'DELETE', headers: ghHeaders(),
        body: JSON.stringify({ message: `lift-heavy: imported inbox/${f.name}`, sha: f.sha, branch: S.sync.branch }) }).catch(() => {});
    }
    if (added) toast(`Inbox: imported ${added} new session${added === 1 ? '' : 's'} from ${done.map((f) => esc(f.name)).join(', ')}.`, 6000);
    return done.length;
  }
  let pushTimer = null;
  function queuePush() {
    if (!S.sync.pass || !S.sync.token) return;
    clearTimeout(pushTimer); pushTimer = setTimeout(() => push({ quiet: true }), 3000);
  }
  async function push(opts) {
    opts = opts || {};
    const y = S.sync;
    if (!y.pass || !y.token) { toast('Set a passphrase and token first.'); return false; }
    if (!S.sessions.length) { if (!opts.quiet) toast('Nothing to sync yet. Import your history file first (Settings → Data → Import file).', 7000); return false; }
    try {
      const rem = await fetchRemote();
      // Merge first so another device's sessions are never overwritten
      if (rem && !opts.rekey) mergeRemote(await V.open(rem.env, y.pass));
      const plain = JSON.stringify(payload());
      if (opts.quiet && rem && hash(plain) === y.lastHash) return true;
      const env = await V.seal(payload(), y.pass);
      const body = { message: `lift-heavy: encrypted sync ${E.todayISO()}`, content: V.toB64Text(JSON.stringify(env, null, 1)), branch: y.branch };
      if (rem && rem.sha) body.sha = rem.sha;
      const r = await fetch(ghUrl(), { method: 'PUT', headers: ghHeaders(), body: JSON.stringify(body) });
      if (!r.ok) throw new Error(ghError(r.status));
      y.lastPush = Date.now(); y.lastPull = y.lastPush; y.lastHash = hash(plain); save(false);
      if (!opts.quiet) toast('Encrypted copy saved to the repo.');
      if (tab === 'settings') render();
      return true;
    } catch (e) { toast('Sync failed: ' + esc(e.message), 7000); return false; }
  }

  // ---------- actions ----------
  function startLive(opt) {
    S.live = { id: 's-' + uid(), date: E.todayISO(), title: opt.title, kind: opt.kind, planDay: opt.planDay, why: opt.why,
      entries: JSON.parse(JSON.stringify(opt.entries)).map((e) => { e.sets.forEach((s) => { if (s.type === 'amrap') s.planR = s.r; }); return e; }) };
    tab = 'session'; save(); render();
  }

  // Build log entries from the live session (only saved lifts, or everything when finishing)
  function liveEntries(L, all) {
    return L.entries.filter((e) => all || e.saved).map((e) => {
      const sets = e.sets.filter((s) => s.done).map((s) => {
        const o = { w: s.w === '' || s.w == null ? null : +s.w, r: s.r === '' || s.r == null ? null : +s.r, type: s.type };
        if (s.target && (s.type === 'mobility' || s.type === 'metcon' || o.r == null)) o.target = s.target;
        if (s.planned != null) o.planned = s.planned;
        return o;
      });
      const out = { lift: e.lift, sets };
      if (e.scheme) out.scheme = e.scheme;
      if (e.rpe) out.rpe = e.rpe;
      const note = e.userNote || (e.block ? '' : e.note);
      if (note) out.note = note;
      return out;
    }).filter((e) => e.sets.length);
  }
  // Write the live session's record (same id every time, so sync updates it rather than duplicating)
  function upsertLive(L, entries) {
    const i = S.sessions.findIndex((x) => x.id === L.id);
    const rec = { id: L.id, date: L.date, source: 'app', title: L.title, entries };
    if (i >= 0) S.sessions[i] = Object.assign(S.sessions[i], rec); else S.sessions.push(rec);
  }
  function saveEntry(ei) {
    const L = S.live, e = L.entries[ei];
    if (!e.sets.some((x) => x.done)) { toast('Check off at least one set first.'); return; }
    e.saved = true;
    upsertLive(L, liveEntries(L, false));
    save(); render(); queuePush(); toast(`${esc(E.liftName(e.lift))} saved to your log. The workout stays open.`);
  }

  function finishLive() {
    const L = S.live;
    const unsaved = L.entries.filter((e) => !e.saved && e.sets.some((x) => x.done)).length;
    const planNote = L.kind === 'plan' ? ' This marks the 5/3/1 day done.' : '';
    if (!confirm(`Finish the workout?${planNote}${unsaved ? ` Checked sets on ${unsaved} unsaved lift${unsaved === 1 ? '' : 's'} are saved too.` : ''}`)) return;
    const entries = liveEntries(L, true);
    if (!entries.length && !confirm('No sets checked off. Save an empty session?')) return;
    const planBefore = S.plan ? JSON.parse(JSON.stringify(S.plan)) : null;
    upsertLive(L, entries);
    const msgs = ['Saved.'];
    if (L.kind === 'plan' && S.plan) {
      const results = {};
      for (const e of L.entries) {
        const a = e.sets.find((s) => s.type === 'amrap' && s.done);
        if (a && E.isMain(e.lift)) results[e.lift] = { w: +a.w, r: +a.r || 0 };
      }
      const res = E.completePlanDay(S.plan, L.planDay, results, L.date);
      S.plan = res.plan; msgs.push(...res.events);
      for (const [l, r] of Object.entries(results)) {
        const prior = E.bestE1rm(S.sessions.filter((s) => s.id !== L.id), l, { since: S.settings.restartDate });
        if (!prior || E.e1rm(r.w, r.r) > prior.e1rm) msgs.push(`🏅 ${E.LIFTS[l].name} rep PR since returning: ${r.w}×${r.r} (e1RM ${Math.round(E.e1rm(r.w, r.r))})`);
      }
    }
    const snap = JSON.parse(JSON.stringify(L)); snap.entries.forEach((e) => { e.saved = true; });
    S.reopen = { id: L.id, live: snap, planBefore, planAfter: S.plan ? JSON.stringify(S.plan) : null };
    S.live = null; tab = 'today'; save(); render(); toast(msgs.join('<br>') + '<br>Hit it by mistake? Reopen it from Today.', 7000); queuePush();
    if (reloadPending) setTimeout(() => location.reload(), 4000);
  }

  // Reopen a workout finished today: rebuild the live session from what was saved and undo the plan-day completion.
  function reopenSession(id) {
    const rec = S.sessions.find((x) => x.id === id);
    if (!rec) return;
    if (S.live && !confirm('Replace the session in progress?')) return;
    const snap = S.reopen && S.reopen.id === id ? S.reopen : null;
    let L, planNote = '';
    const planDayIdx = (() => {
      if (snap) return snap.live.kind === 'plan' ? snap.live.planDay : null;
      if (!S.plan || !/^5\/3\/1: /.test(rec.title || '')) return null;
      const i = S.plan.days.findIndex((d) => `5/3/1: ${d.map(E.liftName).join(' + ')}` === rec.title);
      return i >= 0 ? i : null;
    })();
    // 1) Undo the plan-day completion
    if (planDayIdx != null && S.plan) {
      if (snap && snap.planBefore && snap.planAfter === JSON.stringify(S.plan)) S.plan = snap.planBefore;
      else if (S.plan.done.includes(planDayIdx)) {
        const lifts = S.plan.days[planDayIdx];
        S.plan.done = S.plan.done.filter((d) => d !== planDayIdx);
        S.plan.amraps = S.plan.amraps.filter((a) => !(a.date === rec.date && lifts.includes(a.lift)));
      } else planNote = ' The 5/3/1 week already moved on, so the plan day stays marked done.';
    }
    const reopenPlan = planDayIdx != null && S.plan && !S.plan.done.includes(planDayIdx);
    // 2) Rebuild the session: the original layout if we have it, else the plan day's sets, else just what was saved
    if (snap) L = JSON.parse(JSON.stringify(snap.live));
    else if (reopenPlan) {
      const P = S.plan, lifts = P.days[planDayIdx], rd = E.rounder(S.settings);
      L = { title: rec.title, kind: 'plan', planDay: planDayIdx, entries: lifts.map((l) => {
        const main = E.wendlerSets(P.tm[l], P.week, rd);
        return { lift: l, scheme: E.WEEKS[P.week].label, sets: E.warmupSets(main[0].w, P.tm[l], rd, S.settings.bar).concat(main, E.supplementalSets(P.supplemental, P.tm[l], P.week, rd)) };
      }) };
      L.entries.forEach((e) => e.sets.forEach((x) => { if (x.type === 'amrap') x.planR = x.r; }));
    } else L = { title: rec.title || 'Workout', kind: 'free', entries: [] };
    L.id = rec.id; L.date = rec.date;
    if (snap) for (const se of rec.entries) { const le = L.entries.find((x) => x.lift === se.lift); if (le && se.note) le.userNote = se.note; }
    if (!reopenPlan) { L.kind = 'free'; delete L.planDay; }
    if (!snap) {
      // overlay saved sets onto the matching planned sets, in order; anything else is appended
      const used = new Set();
      for (const se of rec.entries) {
        let le = L.entries.find((x, i) => x.lift === se.lift && !used.has(i));
        if (le) used.add(L.entries.indexOf(le));
        else { le = { lift: se.lift, sets: [] }; L.entries.push(le); used.add(L.entries.length - 1); }
        le.saved = true; if (se.rpe) le.rpe = se.rpe; if (se.note) le.userNote = se.note;
        for (const ss of se.sets) {
          const slot = le.sets.find((x) => !x.done && x.type === ss.type) || null;
          if (slot) Object.assign(slot, { w: ss.w, r: ss.r, done: true });
          else le.sets.push(Object.assign({}, ss, { done: true }));
        }
      }
    }
    S.live = L; S.reopen = null; tab = 'session'; save(); render(); queuePush();
    toast('Workout reopened. Your saved sets are checked off.' + planNote, 6000);
  }

  // Corrections (from the inbox): fix data already logged. Applied once per id; the ids sync with the log.
  //   { id, op: 'plate-swap', date, lift, from: 45, to: 35, note }: those plates were really `to`,
  //   so each set loses 2×(from−to) per `from` plate in its plate breakdown. Planned weight kept as `planned`.
  function applyCorrection(c) {
    S.applied = S.applied || [];
    if (!c || !c.id || S.applied.includes(c.id)) return 0;
    let n = 0;
    if (c.op === 'plate-swap') {
      const fix = (st) => {
        if (st.w == null || st.planned != null) return;
        const pl = E.plates(+st.w, S.settings.bar, S.settings.plates);
        const k = Math.min(pl ? pl.perSide.filter((x) => x === c.from).length : 0, c.perSide || Infinity); // perSide: plates swapped per side
        if (!k) return;
        st.planned = +st.w; st.w = +st.w - 2 * k * (c.from - c.to); n++;
      };
      const entries = S.sessions.filter((x) => x.date === c.date).flatMap((x) => x.entries)
        .concat(S.live && S.live.date === c.date ? S.live.entries : []).filter((e) => e.lift === c.lift);
      for (const e of entries) {
        const before = n; e.sets.forEach(fix);
        if (n > before && c.note) { const k = S.live && S.live.entries.includes(e) ? 'userNote' : 'note'; e[k] = [e[k], c.note].filter(Boolean).join(' · '); }
      }
      if (S.reopen && S.reopen.live && S.reopen.live.date === c.date) for (const e of S.reopen.live.entries) if (e.lift === c.lift) e.sets.forEach(fix);
      if (S.plan) for (const a of S.plan.amraps || []) if (a.date === c.date && a.lift === c.lift) fix(a);
    }
    S.applied.push(c.id);
    if (n) toast(`Corrected ${n} ${esc(E.liftName(c.lift))} set${n === 1 ? '' : 's'} on ${fmtDate(c.date)}.`, 6000);
    return n;
  }

  // Merge an import (history file, backup or inbox drop). Sessions are added by id; existing ones win.
  function mergeImport(d) {
    const sessions = d.sessions || [];
    const have = new Set(S.sessions.map((s) => s.id)), tomb = new Set(S.deleted || []);
    let added = 0;
    for (const s of sessions) {
      if (!s.id) s.id = 'i-' + uid();
      if (!have.has(s.id) && !tomb.has(s.id)) { S.sessions.push(s); have.add(s.id); added++; }
    }
    if (d.profile && d.profile.limiters) S.profile.limiters = [...new Set([...(S.profile.limiters || []), ...d.profile.limiters])];
    if (d.settings) {
      for (const k of ['restartDate', 'unit', 'trainDays', 'minutes', 'round', 'bar']) if (d.settings[k] != null) S.settings[k] = d.settings[k];
    }
    if (d.plan && !S.plan) S.plan = d.plan; // full backup restore
    if (Array.isArray(d.corrections)) for (const c of d.corrections) applyCorrection(c);
    if (!S.plan && S.sessions.length) S.plan = E.newPlan(E.suggestTMs(S.sessions, S.settings.restartDate), { date: E.todayISO() });
    return { added, total: sessions.length };
  }

  function importData(text) {
    let d;
    try { d = JSON.parse(text); } catch (e) { toast('That isn’t valid JSON.'); return; }
    const { added, total } = mergeImport(d);
    save(); tab = 'today'; render(); queuePush();
    toast(`Imported ${added} session${added === 1 ? '' : 's'}${total - added ? ` (${total - added} already here)` : ''}. Training maxes set from your history; review them in Plan.`, 6000);
  }

  function download(name, text) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into Claude with your question.'); }
    catch (e) { const ta = $('#paste') || document.createElement('textarea'); ta.value = text; toast('Clipboard blocked. Text placed in the box under Settings → Data.'); tab = 'settings'; render(); $('#paste').value = text; }
  }

  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-action],[data-tab]');
    if (!b) return;
    if (b.dataset.tab && !b.dataset.action) { tab = b.dataset.tab; render(); return; }
    const a = b.dataset.action, d = b.dataset;
    const t = S.today;
    const L = S.live;
    switch (a) {
      case 'goto': tab = d.tab; break;
      case 'fresh': S.plan = E.newPlan(E.suggestTMs([], null)); S.plan.active = false; tab = 'plan'; break;
      case 't-min': t.minutes = +d.v; break;
      case 't-energy': t.energy = +d.v; break;
      case 't-sore': t.sore = t.sore.includes(d.v) ? t.sore.filter((x) => x !== d.v) : t.sore.concat(d.v); break;
      case 'shuffle': t.seed = Math.floor(Math.random() * 1e6) + 1; break;
      case 'start': {
        if (L && !confirm('Replace the session in progress?')) return;
        const opts = E.generate(engineState(), { date: E.todayISO(), minutes: t.minutes || S.settings.minutes, energy: t.energy, sore: t.sore, seed: t.seed });
        startLive(opts[+d.i]); return;
      }
      case 'plan-run': {
        if (L && !confirm('Replace the session in progress?')) return;
        const P = S.plan, lifts = P.days[+d.d];
        const entries = lifts.map((l) => {
          const main = E.wendlerSets(P.tm[l], P.week, E.rounder(S.settings));
          return { lift: l, scheme: E.WEEKS[P.week].label, sets: E.warmupSets(main[0].w, P.tm[l], E.rounder(S.settings), S.settings.bar).concat(main, E.supplementalSets(P.supplemental, P.tm[l], P.week, E.rounder(S.settings))) };
        });
        startLive({ title: `5/3/1: ${lifts.map(E.liftName).join(' + ')}`, kind: 'plan', planDay: +d.d, entries }); return;
      }
      case 'toggle': { const s = L.entries[+d.e].sets[+d.s]; s.done = !s.done; break; }
      case 'add-set': { const e = L.entries[+d.e]; const last = e.sets[e.sets.length - 1] || { w: null, r: 5 }; e.sets.push({ w: last.w, r: last.type === 'amrap' ? last.planR : last.r, type: e.accessory ? 'accessory' : 'working', target: last.target }); break; }
      case 'rpe': { const e = L.entries[+d.e]; e.rpe = e.rpe === +d.v ? null : +d.v; break; }
      case 'add-ex': { const v = pickedExercise('add-ex'); if (!v) { toast('Pick an exercise first.'); return; } L.entries.push({ lift: v, sets: [{ w: null, r: null, type: 'working' }] }); break; }
      case 'discard': if (!confirm('Discard this session?')) return; S.live = null; tab = 'today'; break;
      case 'finish': finishLive(); return;
      case 'save-ent': saveEntry(+d.e); return;
      case 'reopen': reopenSession(d.id); return;
      case 'quick-add': {
        const date = $('#q-date').value, lift = pickedExercise('q-lift'), name = E.liftName(lift), w = $('#q-w').value, n = +$('#q-sets').value || 1, r = $('#q-reps').value;
        if (!lift || !r) { toast('Pick an exercise and enter reps.'); return; }
        S.lastLogLift = lift;
        let s = S.sessions.find((x) => x.date === date && x.source === 'app' && !(S.live && x.id === S.live.id));
        if (!s) { s = { id: 's-' + uid(), date, source: 'app', entries: [] }; S.sessions.push(s); }
        const entry = { lift, sets: Array.from({ length: n }, () => ({ w: w ? +w : null, r: +r, type: 'working' })) };
        if ($('#q-rpe').value) entry.rpe = +$('#q-rpe').value;
        if ($('#q-note').value.trim()) entry.note = $('#q-note').value.trim();
        s.entries.push(entry); save(); render(); queuePush(); toast(`Logged ${esc(name)} ${n}×${r}${w ? ' @ ' + w : ''}.`); return;
      }
      case 'lift-open': S.progressLift = d.l; liftEdit = false; tab = 'progress'; render.last = null; break;
      case 'lift-close': S.progressLift = null; render.last = null; break;
      case 'lift-edit': liftEdit = !liftEdit; break;
      case 'metric': S.progressMetric = d.v; break;
      case 'del-lift-day': {
        const sets = [];
        S.sessions.filter((x) => x.date === d.date).forEach((x) => x.entries.filter((e) => e.lift === d.l).forEach((e) => sets.push(...e.sets.filter((q) => q.type !== 'warmup'))));
        if (!confirm(`Delete ${E.liftName(d.l)} on ${fmtDate(d.date)}?\n${sets.map((q) => (q.w ? q.w + '×' + (q.r == null ? '?' : q.r) : q.target || '')).join(', ')}\n\nThis can’t be undone.`)) return;
        for (const x of S.sessions.filter((y) => y.date === d.date)) {
          x.entries = x.entries.filter((e) => e.lift !== d.l);
          if (!x.entries.length) S.deleted.push(x.id);
        }
        S.sessions = S.sessions.filter((x) => x.entries.length);
        toast(`Deleted ${esc(E.liftName(d.l))} on ${fmtDate(d.date)}.`);
        break;
      }
      case 'plan-start': {
        const tms = {}; E.MAIN.forEach((l) => { tms[l] = +$('#tm-' + l).value; });
        S.plan = E.newPlan(tms, { layout: $('#p-layout').value, supplemental: $('#p-supp').value }); break;
      }
      case 'tm-bump': S.plan.tm[d.l] = +d.v; toast(`${E.LIFTS[d.l].name} TM → ${d.v}`); break;
      case 'plan-end': if (!confirm('End the current plan? History is kept.')) return; S.plan.active = false; break;
      case 's-plate': {
        const v = +d.v, have = S.settings.plates || [];
        if (have.includes(v) && have.length === 1) { toast('Keep at least one plate.'); return; }
        S.settings.plates = (have.includes(v) ? have.filter((x) => x !== v) : have.concat(v)).sort((a, b) => b - a); break;
      }
      case 's-day': { const v = +d.v, td = S.settings.trainDays; S.settings.trainDays = td.includes(v) ? td.filter((x) => x !== v) : td.concat(v).sort(); break; }
      case 'export': { download(`lift-heavy-backup-${E.todayISO()}.json`, JSON.stringify(payload(), null, 1)); S.settings.lastBackup = E.todayISO(); break; }
      case 'import-paste': importData($('#paste').value); return;
      case 'unlock': {
        const pass = $('#unlock-pass').value, token = $('#unlock-token').value.trim();
        if (!pass || !token) { toast('Passphrase and token, both.'); return; }
        if (!tokenLooksRight(token)) { toast('That doesn’t look like a GitHub token. It should start with github_pat_ and have no spaces.', 7000); return; }
        b.disabled = true; b.textContent = 'Connecting…';
        S.sync.token = token;
        fetchRemote().then(async (rem) => {
          if (rem) mergeRemote(await V.open(rem.env, pass));
          S.sync.pass = pass; S.sync.lastPull = Date.now(); save(false);
          await processInbox();
          tab = 'today'; render();
          toast(S.sessions.length ? `Unlocked: ${S.sessions.length} sessions.` : 'Connected, but nothing is synced yet. Import your history file and it will sync.', 6000);
        }).catch((e) => { S.sync.token = null; b.disabled = false; b.textContent = 'Connect & unlock'; toast(esc(e.message), 6000); });
        return;
      }
      case 'sync-save': {
        const pass = $('#sy-pass').value, token = $('#sy-token').value.trim();
        if (pass && pass.length < 12) { toast('Use at least 12 characters. A few random words works well.'); return; }
        if (token && !tokenLooksRight(token)) { toast('That doesn’t look like a GitHub token. It should start with github_pat_ and have no spaces.', 7000); return; }
        const rekey = !!(pass && S.sync.pass && pass !== S.sync.pass);
        if (rekey && !confirm('Change the passphrase? The repo copy will be re-encrypted with the new one.')) return;
        (async () => {
          if (rekey) await pull(); // read the repo with the old passphrase first
          if (pass) S.sync.pass = pass;
          if (token) S.sync.token = token;
          save(false); render();
          if (S.sync.pass && S.sync.token) { if (!rekey) await pull(); await push({ rekey }); }
          else toast('Saved on this device.');
        })();
        return;
      }
      case 'sync-now': pull(true).then(() => push()); return;
      case 'sync-forget': if (!confirm('Remove the token and passphrase from this device? Your logged data stays.')) return; S.sync.pass = null; S.sync.token = null; S.sync.lastHash = null; save(false); break;
      case 'copy-context': copy(E.claudeContext(engineState())); return;
      case 'wipe': if (!confirm('Erase ALL lift data on this device? Export a backup first.')) return; localStorage.removeItem(KEY); S = defaults(); tab = 'today'; break;
      default: return;
    }
    const uiOnly = ['goto', 't-min', 't-energy', 't-sore', 'shuffle', 'toggle', 'add-set', 'rpe', 'add-ex', 'discard', 'sync-forget', 'lift-open', 'lift-close', 'lift-edit', 'metric'].includes(a);
    save(!uiOnly); render();
    if (!uiOnly) queuePush();
  });

  document.addEventListener('change', (ev) => {
    const el = ev.target, d = el.dataset;
    if (d.action === 'import-file' && el.files[0]) { el.files[0].text().then(importData); return; }
    if (d.action === 'log-filter') { S.logFilter = el.value; render(); return; }
    if (d.action === 'ex-pick') { const o = $('#' + el.id + '-other'); if (o) { o.hidden = el.value !== '__other'; if (!o.hidden) o.focus(); } return; }
    if (d.action === 'tm-set') S.plan.tm[d.l] = +el.value;
    else if (d.action === 'plan-week') { S.plan.week = +el.value; S.plan.done = []; }
    else if (d.action === 'plan-supp') S.plan.supplemental = el.value;
    else if (d.action === 'plan-deload') S.plan.deload = el.value === '1';
    else if (d.action === 'plan-layout') { S.plan.layout = el.value; S.plan.days = E.LAYOUTS[el.value].days.map((x) => x.slice()); S.plan.done = []; }
    else if (d.action === 's-set') S.settings[d.k] = d.k === 'restartDate' || d.k === 'roundMode' ? el.value : +el.value;
    else if (d.action === 's-repo') { S.sync.repo = el.value.trim(); S.sync.lastHash = null; save(false); render(); return; }
    else if (d.action === 'limiters') S.profile.limiters = el.value.split('\n').map((x) => x.trim()).filter(Boolean);
    else return;
    save(); render(); queuePush();
  });

  // Live-session typing: update state without re-rendering (keeps focus)
  document.addEventListener('input', (ev) => {
    const el = ev.target, d = el.dataset;
    if (!S.live || d.e == null) return;
    const e = S.live.entries[+d.e];
    if (d.field === 'note') e.userNote = el.value;
    else if (d.s != null) {
      const s = e.sets[+d.s];
      s[d.field] = el.value === '' ? null : +el.value;
      if (d.field === 'w') { const p = el.parentElement.querySelector('.plates'); if (p) p.textContent = E.plateText(+el.value, S.settings); }
      if (!s.done && d.field === 'r' && el.value) { s.done = true; el.parentElement.classList.add('done'); el.parentElement.querySelector('.check').textContent = '✓'; }
    }
    save(false);
  });

  render();
  if (S.sync.pass) pull(true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.sync.pass) pull(true); });
  // Updates: check for a new version whenever the app comes to the foreground; when one takes over,
  // reload right away, unless a workout is in progress (then reload after it's saved).
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || reloadPending) return;
      reloadPending = true;
      if (S.live) toast('Update downloaded. It’ll load after you finish this workout.', 5000);
      else location.reload();
    });
  }
})();
