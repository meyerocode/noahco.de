/* Lift Heavy engine: pure functions, no DOM. Works in the browser (window.LiftEngine) and in Node (require). */
(function (root) {
  'use strict';

  const LIFTS = {
    squat:      { name: 'Back Squat',    short: 'SQ',  inc: 10, region: 'lower', main: true },
    bench:      { name: 'Bench Press',   short: 'BP',  inc: 5,  region: 'upper', main: true },
    deadlift:   { name: 'Deadlift',      short: 'DL',  inc: 10, region: 'lower', main: true },
    press:      { name: 'Strict Press',  short: 'SP',  inc: 5,  region: 'upper', main: true },
    clean_jerk: { name: 'Clean & Jerk',  short: 'C&J', inc: 5,  region: 'full',  main: false },
  };
  const MAIN = ['squat', 'bench', 'deadlift', 'press'];

  // Exercise catalog for pickers. [id, name, region]. Ids are stable keys stored in history.
  const CATALOG = [
    { group: 'Main lifts', items: [['squat'], ['bench'], ['deadlift'], ['press']] },
    { group: 'Olympic lifts', items: [
      ['snatch', 'Snatch', 'full'], ['power_snatch', 'Power Snatch', 'full'], ['hang_snatch', 'Hang Snatch', 'full'],
      ['hang_power_snatch', 'Hang Power Snatch', 'full'], ['muscle_snatch', 'Muscle Snatch', 'full'],
      ['clean_jerk'], ['clean', 'Squat Clean', 'full'], ['power_clean', 'Power Clean', 'full'],
      ['hang_clean', 'Hang Clean', 'full'], ['hang_power_clean', 'Hang Power Clean', 'full'],
      ['split_jerk', 'Split Jerk', 'upper'], ['push_jerk', 'Push Jerk', 'upper'], ['power_jerk', 'Power Jerk', 'upper'],
      ['push_press', 'Push Press', 'upper'], ['overhead_squat', 'Overhead Squat', 'full'], ['snatch_balance', 'Snatch Balance', 'full'],
      ['clean_pull', 'Clean Pull', 'lower'], ['snatch_pull', 'Snatch Pull', 'lower'], ['clean_deadlift', 'Clean Deadlift', 'lower'],
    ] },
    { group: 'Squat variations', items: [
      ['front_squat', 'Front Squat', 'lower'], ['pause_squat', 'Pause Squat', 'lower'], ['box_squat', 'Box Squat', 'lower'],
      ['safety_bar_squat', 'Safety Bar Squat', 'lower'], ['goblet_squat', 'Goblet Squat', 'lower'],
    ] },
    { group: 'Deadlift variations', items: [
      ['sumo_deadlift', 'Sumo Deadlift', 'lower'], ['rdl', 'Romanian Deadlift', 'lower'], ['deficit_deadlift', 'Deficit Deadlift', 'lower'],
      ['trap_bar_deadlift', 'Trap Bar Deadlift', 'lower'], ['rack_pull', 'Rack Pull', 'lower'], ['good_morning', 'Good Morning', 'lower'],
    ] },
    { group: 'Press variations', items: [
      ['incline_bench', 'Incline Bench', 'upper'], ['close_grip_bench', 'Close-Grip Bench', 'upper'], ['pause_bench', 'Pause Bench', 'upper'],
      ['floor_press', 'Floor Press', 'upper'], ['db_bench', 'DB Bench', 'upper'], ['db_incline', 'DB Incline', 'upper'],
      ['db_press', 'DB Shoulder Press', 'upper'], ['landmine_press', 'Landmine Press', 'upper'], ['dips', 'Dips', 'upper'], ['push_ups', 'Push-ups', 'upper'],
    ] },
    { group: 'Pull', items: [
      ['barbell_row', 'Barbell Row', 'upper'], ['pendlay_row', 'Pendlay Row', 'upper'], ['db_row', 'DB Row', 'upper'],
      ['chin_ups', 'Chin-ups', 'upper'], ['pull_ups', 'Pull-ups', 'upper'], ['lat_pulldown', 'Lat Pulldown', 'upper'],
      ['inverted_row', 'Inverted Row', 'upper'], ['face_pull', 'Face Pull', 'upper'],
    ] },
    { group: 'Legs', items: [
      ['bulgarian_split_squat', 'Bulgarian Split Squat', 'lower'], ['walking_lunge', 'Walking Lunge', 'lower'], ['step_up', 'Step-up', 'lower'],
      ['single_leg_rdl', 'Single-leg RDL', 'lower'], ['hip_thrust', 'Hip Thrust', 'lower'], ['back_extension', 'Back Extension', 'lower'],
      ['kb_swing', 'KB Swing', 'lower'], ['leg_press', 'Leg Press', 'lower'],
    ] },
    { group: 'Core & carries', items: [
      ['hanging_knee_raise', 'Hanging Knee Raise', 'core'], ['ab_wheel', 'Ab Wheel', 'core'], ['plank', 'Plank', 'core'],
      ['pallof_press', 'Pallof Press', 'core'], ['farmer_carry', 'Farmer Carry', 'core'], ['suitcase_carry', 'Suitcase Carry', 'core'],
    ] },
    { group: 'Other', items: [
      ['muscle_clean', 'Muscle Clean', 'full'], ['fat_bar_deadlift', 'Fat Bar Deadlift', 'lower'], ['belt_squat', 'Belt Squat', 'lower'],
      ['back_rack_lunge', 'Back Rack Lunge', 'lower'], ['chest_supported_row', 'Chest-Supported Row', 'upper'],
      ['sled_drag', 'Sled Drag', 'full'], ['sled_pull', 'Sled Pull (rope)', 'full'], ['snatch_complex', 'Snatch DL + Power Snatch + OHS', 'full'],
      ['metcon', 'Metcon', 'full'],
    ] },
  ];
  for (const g of CATALOG) for (const [id, name, region] of g.items) if (!LIFTS[id]) LIFTS[id] = { name, short: name, inc: 5, region: region || 'full', main: false };
  // Map a display name (e.g. from the generator or older free-text logs) to its catalog id
  function idFor(name) {
    const n = String(name || '').trim().toLowerCase();
    return Object.keys(LIFTS).find((k) => k === n || LIFTS[k].name.toLowerCase() === n) || String(name || '').trim();
  }

  // Wendler 5/3/1 weeks
  const WEEKS = {
    1: { label: '5s',     pct: [0.65, 0.75, 0.85], reps: [5, 5, 5], amrap: true },
    2: { label: '3s',     pct: [0.70, 0.80, 0.90], reps: [3, 3, 3], amrap: true },
    3: { label: '5/3/1',  pct: [0.75, 0.85, 0.95], reps: [5, 3, 1], amrap: true },
    4: { label: 'Deload', pct: [0.40, 0.50, 0.60], reps: [5, 5, 5], amrap: false },
  };

  // Which lifts a sore area should keep off heavy work
  const SORE_MAP = {
    legs: ['squat', 'deadlift'],
    back: ['deadlift', 'squat'],
    shoulders: ['press', 'bench'],
    chest: ['bench'],
  };

  // ---------- helpers ----------
  // step may be a number (nearest multiple) or a rounder function from rounder(settings)
  const roundTo = (w, step) => (typeof step === 'function' ? step(w) : Math.round(w / (step || 5)) * (step || 5));
  const half = (w) => Math.round(w * 2) / 2; // the exact percentage weight, to the half pound
  const DEFAULT_PLATES = [45, 25, 15, 10];
  const liftName = (id) => (LIFTS[id] ? LIFTS[id].name : id);
  const isMain = (id) => MAIN.includes(id);

  function e1rm(w, r) {
    if (!w || !r || r < 1) return 0;
    if (r === 1) return w;
    return w * (1 + Math.min(r, 12) / 30); // Epley, capped: high-rep sets inflate
  }

  function repsToBeat(w, target) {
    if (!w || !target) return null;
    for (let r = 1; r <= 15; r++) if (e1rm(w, r) > target) return r;
    return null;
  }

  // Plates per side for a total, using the fewest plates (pairs assumed unlimited). null = can't be loaded.
  function plates(total, bar, avail) {
    bar = bar == null ? 45 : bar;
    avail = (avail && avail.length ? avail : DEFAULT_PLATES).slice().sort((a, b) => b - a);
    const side = (total - bar) / 2;
    if (side < 0) return null;
    const U = 4, target = Math.round(side * U); // 0.25 lb units
    if (Math.abs(side * U - target) > 1e-6) return null;
    const units = avail.map((p) => Math.round(p * U));
    const best = new Array(target + 1).fill(Infinity), from = new Array(target + 1).fill(-1);
    best[0] = 0;
    for (let a = 1; a <= target; a++) units.forEach((u, i) => { if (u <= a && best[a - u] + 1 < best[a]) { best[a] = best[a - u] + 1; from[a] = i; } });
    if (best[target] === Infinity) return null;
    const out = [];
    for (let a = target; a > 0; a -= units[from[a]]) out.push(avail[from[a]]);
    return { perSide: out.sort((x, y) => y - x), leftover: 0 };
  }

  // Rounds a weight to what can be loaded. mode 'plates' = nearest total your bar + plates can make
  // (ties go down); '5' / '2.5' = nearest multiple.
  const rounderCache = {};
  function rounder(settings) {
    settings = settings || {};
    const mode = settings.roundMode || 'plates';
    if (mode !== 'plates') { const step = +mode || 5; return (w) => Math.round(w / step) * step; }
    const bar = settings.bar == null ? 45 : +settings.bar;
    const avail = settings.plates && settings.plates.length ? settings.plates : DEFAULT_PLATES;
    const key = bar + '|' + avail.join(',');
    if (!rounderCache[key]) {
      const U = 4, MAX = 400 * U, units = avail.map((p) => Math.round(p * U)), ok = new Uint8Array(MAX + 1);
      ok[0] = 1;
      for (let a = 1; a <= MAX; a++) for (const u of units) if (u <= a && ok[a - u]) { ok[a] = 1; break; }
      const totals = [];
      for (let a = 0; a <= MAX; a++) if (ok[a]) totals.push(bar + (2 * a) / U);
      rounderCache[key] = (w) => {
        if (w <= bar) return bar;
        let best = totals[0];
        for (const t of totals) { if (Math.abs(t - w) < Math.abs(best - w) - 1e-9) best = t; if (t > w + 60) break; }
        return best;
      };
    }
    return rounderCache[key];
  }

  function plateText(total, settings) {
    if (!total) return '';
    const bar = (settings && settings.bar) || 45;
    if (total < bar) return '';
    if (total === bar) return 'bar';
    const p = plates(total, bar, settings && settings.plates);
    if (!p) return 'can’t load';
    return p.perSide.join('+');
  }

  const toDate = (s) => new Date(s + 'T12:00:00');
  function daysBetween(a, b) { return Math.round((toDate(b) - toDate(a)) / 86400000); }
  function todayISO(d) {
    d = d || new Date();
    const z = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  }

  // ---------- history queries ----------
  function allSets(sessions) {
    const out = [];
    for (const s of sessions) for (const e of s.entries || []) for (const set of e.sets || [])
      out.push(Object.assign({ date: s.date, lift: e.lift, sessionId: s.id, scheme: e.scheme, rpe: e.rpe }, set));
    return out;
  }

  function lastTrained(sessions, lift) {
    let last = null;
    for (const s of sessions) for (const e of s.entries || [])
      if (e.lift === lift && (!last || s.date > last)) last = s.date;
    return last;
  }

  function bestE1rm(sessions, lift, opts) {
    opts = opts || {};
    let best = null;
    for (const st of allSets(sessions)) {
      if (st.lift !== lift || st.failed) continue;
      if (opts.since && st.date < opts.since) continue;
      if (opts.before && st.date >= opts.before) continue;
      if (opts.maxReps && st.r > opts.maxReps) continue;
      const v = e1rm(st.w, st.r);
      if (v && (!best || v > best.e1rm)) best = { e1rm: Math.round(v), w: st.w, r: st.r, date: st.date };
    }
    return best;
  }

  function heaviest(sessions, lift, opts) {
    opts = opts || {};
    let best = null;
    for (const st of allSets(sessions)) {
      if (st.lift !== lift || st.failed || !st.r) continue;
      if (opts.since && st.date < opts.since) continue;
      if (opts.before && st.date >= opts.before) continue;
      if (!st.w) continue;
      if (!best || st.w > best.w || (st.w === best.w && st.r > best.r)) best = { w: st.w, r: st.r, date: st.date };
    }
    return best;
  }

  // Starting training maxes after a layoff: ~67% of the best low-rep (≤5) e1RM before the restart,
  // or 90% of anything done since, whichever is higher. Low-rep sets keep Epley honest.
  function suggestTMs(sessions, restartDate) {
    const out = {};
    for (const l of MAIN) {
      let pre = 0, post = 0;
      for (const st of allSets(sessions)) {
        if (st.lift !== l || st.failed || !st.r || st.r > 5) continue;
        const v = e1rm(st.w, st.r);
        if (restartDate && st.date >= restartDate) post = Math.max(post, v); else pre = Math.max(pre, v);
      }
      const fallback = { squat: 135, bench: 95, deadlift: 185, press: 65 }[l];
      out[l] = roundTo(Math.max(pre * 0.67, post * 0.9) || fallback, 5);
    }
    return out;
  }

  // e1RM per session date (best set of the day), for charts
  function e1rmSeries(sessions, lift) {
    const byDate = {};
    for (const st of allSets(sessions)) {
      if (st.lift !== lift || st.failed) continue;
      const v = e1rm(st.w, st.r);
      if (v && (!byDate[st.date] || v > byDate[st.date])) byDate[st.date] = v;
    }
    return Object.keys(byDate).sort().map((d) => ({ date: d, v: Math.round(byDate[d]) }));
  }

  // One row per training day for a lift: best set (by e1RM), heaviest set, volume, change vs the
  // previous day, and PR flags. Change resets across the layoff so the gap doesn't read as a collapse.
  function liftHistory(sessions, lift, restartDate) {
    const byDate = {};
    for (const s of sessions) for (const e of s.entries || []) {
      if (e.lift !== lift) continue;
      const d = byDate[s.date] || (byDate[s.date] = { date: s.date, sets: [], notes: [], schemes: [], rpe: null, source: s.source });
      d.sets.push(...(e.sets || []));
      if (e.note) d.notes.push(e.note);
      if (e.scheme && !d.schemes.includes(e.scheme)) d.schemes.push(e.scheme);
      if (e.rpe) d.rpe = e.rpe;
    }
    const rows = Object.values(byDate).sort((a, b) => (a.date < b.date ? -1 : 1)).map((d) => {
      let best = null, top = null, volume = 0;
      for (const st of d.sets) {
        if (st.failed || !st.r) continue;
        const v = e1rm(st.w, st.r);
        if (v && (!best || v > best.e1rm)) best = { w: st.w, r: st.r, e1rm: Math.round(v) };
        if (st.w && (!top || st.w > top.w || (st.w === top.w && st.r > top.r))) top = { w: st.w, r: st.r };
        if (st.w && st.type !== 'warmup') volume += st.w * st.r;
      }
      return { date: d.date, sets: d.sets, best, top, volume, scheme: d.schemes.join('/'), rpe: d.rpe, note: d.notes.join(' · '), source: d.source,
        era: restartDate && d.date >= restartDate ? 'now' : 'before' };
    });
    // Progress tracks the heaviest weight actually lifted each day (any reps). Change is vs the previous
    // non-deload day; PR = heavier than anything before (all-time), eraPr = heaviest since returning.
    let prev = null, prevEra = null, pr = 0, eraPr = 0, seen = false, eraSeen = false;
    rows.forEach((r) => {
      if (r.era !== prevEra) { prev = null; eraPr = 0; eraSeen = false; prevEra = r.era; }
      r.deload = /deload/i.test(r.scheme) || r.sets.some((x) => x.type === 'deload');
      const v = r.top ? r.top.w : null;
      r.delta = v != null && prev != null && !r.deload ? v - prev : null;
      r.pr = v != null && seen && v > pr;
      r.eraPr = v != null && !r.pr && r.era === 'now' && eraSeen && v > eraPr;
      if (v != null) { pr = Math.max(pr, v); eraPr = Math.max(eraPr, v); seen = true; eraSeen = true; }
      if (v != null && !r.deload) prev = v;
    });
    return rows;
  }

  // ---------- 5/3/1 ----------
  function wendlerSets(tm, week, round) {
    const W = WEEKS[week];
    return W.pct.map((p, i) => ({
      w: roundTo(tm * p, round), ideal: half(tm * p), r: W.reps[i], pct: p,
      type: week === 4 ? 'deload' : (i === 2 && W.amrap ? 'amrap' : 'working'),
    }));
  }

  function warmupSets(firstWorking, tm, round, bar) {
    const out = [];
    for (const [p, r] of [[0.4, 5], [0.5, 5], [0.6, 3]]) {
      const w = Math.max(bar || 45, roundTo(tm * p, round));
      // keep at least a 10 lb jump into the first working set, and between warm-ups
      if (w <= firstWorking - 10 && !out.some((s) => Math.abs(s.w - w) < 10)) out.push({ w, r, type: 'warmup' });
    }
    if (!out.length && firstWorking > (bar || 45)) out.push({ w: bar || 45, r: 5, type: 'warmup' });
    return out;
  }

  function supplementalSets(kind, tm, week, round) {
    if (kind === 'fsl' && week !== 4) {
      const w = roundTo(tm * WEEKS[week].pct[0], round), ideal = half(tm * WEEKS[week].pct[0]);
      return [1, 2, 3].map(() => ({ w, ideal, r: 5, type: 'supplemental' }));
    }
    if (kind === 'bbb' && week !== 4) {
      const w = roundTo(tm * 0.5, round), ideal = half(tm * 0.5);
      return [1, 2, 3, 4, 5].map(() => ({ w, ideal, r: 10, type: 'supplemental' }));
    }
    return [];
  }

  const LAYOUTS = {
    pairs: { label: '2 days/wk: pairs (your 2022 split)', days: [['bench', 'deadlift'], ['press', 'squat']] },
    three: { label: '3 days/wk: one main lift + accessories', days: [['press'], ['deadlift'], ['bench'], ['squat']], rolling: true },
    four:  { label: '4 days/wk: one main lift per day', days: [['press'], ['deadlift'], ['bench'], ['squat']] },
  };

  function newPlan(tms, opts) {
    opts = opts || {};
    const layout = opts.layout || 'pairs';
    return {
      active: true, layout, days: LAYOUTS[layout].days.map((d) => d.slice()),
      cycle: 1, week: 1, done: [], deload: opts.deload !== false,
      supplemental: opts.supplemental || 'fsl',
      tm: Object.assign({}, tms), amraps: [], history: [], startedOn: opts.date || todayISO(),
    };
  }

  // Record a finished plan day. results: { lift: {w, r} } for the AMRAP sets.
  function completePlanDay(plan, dayIdx, results, date) {
    const p = JSON.parse(JSON.stringify(plan));
    if (!p.done.includes(dayIdx)) p.done.push(dayIdx);
    for (const lift of Object.keys(results || {})) {
      const res = results[lift];
      const min = WEEKS[p.week].reps[2];
      p.amraps.push({ cycle: p.cycle, week: p.week, lift, w: res.w, r: res.r, min, date });
    }
    let events = [];
    if (p.done.length >= p.days.length) {
      p.done = [];
      p.week += 1;
      const lastWeek = p.deload ? 4 : 3;
      if (p.week > lastWeek) events = endCycle(p);
      else events.push(`Week ${p.week} (${WEEKS[p.week].label}) unlocked.`);
    }
    return { plan: p, events };
  }

  // Standard 5/3/1 progression: +5 upper / +10 lower, or 90% reset if any + set missed its minimum.
  function endCycle(p) {
    const events = [];
    const changes = {};
    for (const lift of Object.keys(p.tm)) {
      const these = p.amraps.filter((a) => a.cycle === p.cycle && a.lift === lift);
      const missed = these.some((a) => a.r < a.min);
      const old = p.tm[lift];
      const next = missed ? roundTo(old * 0.9, 5) : old + (LIFTS[lift] ? LIFTS[lift].inc : 5);
      p.tm[lift] = next;
      changes[lift] = { from: old, to: next, missed };
      events.push(`${liftName(lift)} TM ${old} → ${next}${missed ? ' (missed a + set: reset to 90%)' : ''}`);
    }
    p.history.push({ cycle: p.cycle, changes });
    p.cycle += 1;
    p.week = 1;
    events.unshift(`Cycle ${p.cycle - 1} complete.`);
    return events;
  }

  // If a + set says the TM is well under true strength, suggest raising it (useful while calibrating after a layoff).
  function tmCheck(plan, lift) {
    const last = plan.amraps.filter((a) => a.lift === lift).slice(-1)[0];
    if (!last) return null;
    const implied = roundTo(e1rm(last.w, last.r) * 0.9, 5);
    const tm = plan.tm[lift];
    if (implied - tm >= (LIFTS[lift].region === 'lower' ? 20 : 10)) return { lift, tm, implied, from: last };
    return null;
  }

  // ---------- generator ----------
  const ACCESSORIES = {
    pull: [
      ['Barbell Row', 3, 8], ['Chin-ups', 3, 'max'], ['DB Row', 3, '10/side'], ['Pendlay Row', 4, 6],
      ['Lat Pulldown', 3, 10], ['Face Pull', 3, 15], ['Inverted Row', 3, 10],
    ],
    push: [['Dips', 3, '8-12'], ['Push-ups', 3, 15], ['DB Bench', 3, 10], ['Landmine Press', 3, '8/side'], ['DB Incline', 3, 10]],
    single_leg: [['Bulgarian Split Squat', 3, '8/side'], ['Walking Lunge', 3, '10/side'], ['Step-up', 3, '8/side'], ['Single-leg RDL', 3, '8/side']],
    hinge: [['Romanian Deadlift', 3, 8], ['Back Extension', 3, 12], ['KB Swing', 3, 15], ['Good Morning', 3, 8]],
    core: [['Hanging Knee Raise', 3, 10], ['Ab Wheel', 3, 8], ['Plank', 3, '45s'], ['Pallof Press', 3, '10/side'], ['Suitcase Carry', 3, '40m/side']],
  };

  const METCONS = [
    { name: '12-min EMOM', minutes: 12, stress: ['legs'], text: 'Odd min: 12/10 cal row. Even min: 10 KB swings.' },
    { name: 'Chipper-lite', minutes: 15, stress: ['legs', 'shoulders'], text: '3 rounds: 500m row, 15 push-ups, 20 air squats.' },
    { name: '10-min AMRAP', minutes: 10, stress: ['shoulders'], text: '5 pull-ups, 10 push-ups, 15 air squats.' },
    { name: 'Bike intervals', minutes: 16, stress: [], text: '8 × (30s hard / 90s easy) on the bike or rower.' },
    { name: 'Zone 2', minutes: 20, stress: [], text: '20 min row/bike/ski at conversational pace. Nose-breathing if you can.' },
    { name: 'Carry ladder', minutes: 10, stress: ['back'], text: '5 × 40m farmer carry, 10 sit-ups between. Heavy but unbroken.' },
    { name: 'KB triplet', minutes: 14, stress: ['legs', 'back'], text: '4 rounds: 10 KB swings, 10 goblet squats, 200m run.' },
    { name: 'Row + clean', minutes: 10, stress: ['back', 'legs'], text: 'Every 2 min × 5: 250m row + 3 power cleans (light, crisp).' },
    { name: 'Burpee ladder', minutes: 8, stress: ['shoulders'], text: 'Every minute: add 1 burpee (1, 2, 3...) until you can’t finish inside the minute.' },
  ];

  // Mobility blocks, keyed by limiter keyword
  const MOBILITY = {
    squat: { name: 'Squat-depth prep', items: [
      ['Ankle rocks (knee over toe)', 2, '10/side'], ['90/90 hip switches', 2, '8/side'],
      ['Goblet squat hold (pry at bottom)', 3, '30s'], ['Cossack squat', 2, '6/side'],
    ] },
    general: { name: 'General mobility', items: [
      ['Cat-cow + thoracic openers', 2, 8], ['Couch stretch', 2, '60s/side'], ['Band pull-apart', 2, 20], ['Dead hang', 2, '30s'],
    ] },
  };

  // Seeded RNG so "shuffle" is reproducible per seed
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
  }
  const pick = (arr, rand) => arr[Math.floor(rand() * arr.length)];

  function accessoryEntry(spec, note) {
    const [name, sets, reps] = spec;
    return { lift: idFor(name), accessory: true, note: note || '',
      sets: Array.from({ length: sets }, () => ({ w: null, r: typeof reps === 'number' ? reps : null, target: String(reps), type: 'accessory' })) };
  }

  // Readiness: which main lifts are blocked (sore or trained hard < 48h ago)
  function readiness(sessions, ctx) {
    const out = {};
    for (const lift of MAIN) {
      const last = lastTrained(sessions, lift);
      const since = last ? daysBetween(last, ctx.date) : 999;
      const soreBlock = (ctx.sore || []).some((a) => (SORE_MAP[a] || []).includes(lift));
      out[lift] = { last, since, sore: soreBlock, ready: since >= 2 && !soreBlock };
    }
    return out;
  }

  function sessionMinutes(entries) {
    let m = 0;
    for (const e of entries) {
      if (e.block === 'metcon') m += e.minutes || 12;
      else if (e.block === 'mobility') m += 8;
      else if (e.accessory) m += 7;
      else m += 6 + (e.sets || []).filter((s) => s.type !== 'warmup').length * 2.5;
    }
    return Math.round(m / 5) * 5;
  }

  function buildMainEntry(lift, tm, week, settings, supplemental, rand, prTarget) {
    const round = rounder(settings);
    const main = wendlerSets(tm, week, round);
    const warm = warmupSets(main[0].w, tm, round, settings.bar);
    const supp = supplementalSets(supplemental, tm, week, round);
    const top = main[2];
    const beat = top.type === 'amrap' && prTarget ? repsToBeat(top.w, prTarget.e1rm) : null;
    return {
      lift, scheme: WEEKS[week].label, sets: warm.concat(main, supp),
      tip: top.type === 'amrap'
        ? `+ set: ${top.w} × ${top.r}+. Leave 1–2 reps in the tank.${beat ? ` ${beat} reps beats your best since returning (e1RM ${prTarget.e1rm}).` : ''}`
        : 'Deload: move fast, stay crisp.',
    };
  }

  function accessoriesFor(lifts, ctx, rand, count) {
    const sore = ctx.sore || [];
    const hasUpper = lifts.some((l) => LIFTS[l] && LIFTS[l].region === 'upper');
    const hasLower = lifts.some((l) => LIFTS[l] && LIFTS[l].region === 'lower');
    const pool = ['pull'];
    if (hasUpper && !hasLower && !sore.includes('legs')) pool.push('single_leg');
    else if (hasLower && !hasUpper && !sore.includes('shoulders')) pool.push('push');
    pool.push('core');
    return pool.slice(0, count).map((k) => accessoryEntry(pick(ACCESSORIES[k], rand)));
  }

  function mobilityEntry(profile, lifts) {
    const lim = ((profile && profile.limiters) || []).join(' ').toLowerCase();
    const useSquat = lim.includes('squat') && (!lifts || lifts.includes('squat') || lifts.includes('deadlift'));
    const block = useSquat ? MOBILITY.squat : MOBILITY.general;
    return { lift: block.name, block: 'mobility', accessory: true,
      sets: block.items.map(([name, , reps]) => ({ w: null, r: null, target: `${name} · ${reps}`, type: 'mobility' })) };
  }

  function metconEntry(ctx, rand, maxMin) {
    const sore = ctx.sore || [];
    let pool = METCONS.filter((m) => m.minutes <= maxMin && !m.stress.some((s) => sore.includes(s)));
    if (!pool.length) pool = METCONS.filter((m) => !m.stress.length);
    const m = pick(pool, rand);
    return { lift: m.name, block: 'metcon', accessory: true, minutes: m.minutes, note: m.text,
      sets: [{ w: null, r: null, target: m.text, type: 'metcon' }] };
  }

  /**
   * generate(state, ctx) → up to 3 workout options.
   * state: { sessions, plan, settings, profile }
   * ctx:   { date, minutes, energy (1 low · 2 ok · 3 good), sore: ['legs'|'back'|'shoulders'|'chest'], seed }
   */
  function generate(state, ctx) {
    const { sessions, plan, settings, profile } = state;
    const rand = rng(ctx.seed || 1);
    const ready = readiness(sessions, ctx);
    const minutes = ctx.minutes || 60;
    const energy = ctx.energy || 2;
    const since = settings.restartDate;
    const options = [];

    // 1) Next 5/3/1 day: choose the unfinished day of this week that fits readiness best
    if (plan && plan.active) {
      const open = plan.days.map((lifts, i) => ({ lifts, i })).filter((d) => !plan.done.includes(d.i));
      const scored = open.map((d) => ({ ...d, blocked: d.lifts.filter((l) => !ready[l].ready) }))
        .sort((a, b) => a.blocked.length - b.blocked.length || a.i - b.i);
      const day = scored[0];
      if (day) {
        const lowTime = minutes <= 40;
        const supp = lowTime || energy === 1 ? 'none' : plan.supplemental;
        const entries = day.lifts.map((l) => buildMainEntry(l, plan.tm[l], plan.week, settings, supp, rand, bestE1rm(sessions, l, { since })));
        const nAcc = minutes >= 75 ? 3 : minutes >= 50 ? 2 : 1;
        if (day.lifts.includes('squat') && /squat/i.test(((profile && profile.limiters) || []).join(' '))) entries.unshift(mobilityEntry(profile, day.lifts));
        entries.push(...accessoriesFor(day.lifts, ctx, rand, nAcc));
        const why = [`Cycle ${plan.cycle}, week ${plan.week} (${WEEKS[plan.week].label}), day ${day.i + 1} of ${plan.days.length}.`];
        if (day.blocked.length) why.push(`Heads up: ${day.blocked.map((l) => `${liftName(l)} (${ready[l].sore ? 'sore' : ready[l].since + 'd since last'})`).join(', ')}. Consider capping the + set at RPE 8.`);
        if (supp === 'none' && plan.supplemental !== 'none') why.push('Supplemental sets dropped to fit time/energy.');
        options.push({ kind: 'plan', title: `5/3/1: ${day.lifts.map(liftName).join(' + ')}`, planDay: day.i,
          why, entries, minutes: sessionMinutes(entries) });
      }
    }

    // 2) Off-plan strength: freshest-needed lifts that are ready
    const candidates = MAIN.filter((l) => ready[l].ready).sort((a, b) => ready[b].since - ready[a].since);
    if (candidates.length) {
      const n = minutes >= 55 ? 2 : 1;
      const chosen = [];
      for (const l of candidates) {
        if (chosen.length >= n) break;
        // pair one upper with one lower when possible
        if (chosen.length && LIFTS[chosen[0]].region === LIFTS[l].region && candidates.some((c) => LIFTS[c].region !== LIFTS[chosen[0]].region)) continue;
        chosen.push(l);
      }
      const entries = chosen.map((l) => {
        const tm = (plan && plan.tm[l]) || roundTo(((bestE1rm(sessions, l) || { e1rm: 135 }).e1rm) * 0.65, 5);
        const rd = rounder(settings), topPct = energy === 3 ? 0.85 : energy === 1 ? 0.7 : 0.8;
        const top = roundTo(tm * topPct, rd);
        const back = roundTo(tm * topPct * 0.88, rd);
        const warm = warmupSets(top, tm, rd, settings.bar);
        return { lift: l, scheme: 'top set + back-offs', sets: warm.concat(
          [{ w: top, ideal: half(tm * topPct), r: 5, type: 'working', target: '5 @ RPE 7' }],
          [1, 2, 3].map(() => ({ w: back, ideal: half(tm * topPct * 0.88), r: 5, type: 'working' }))),
          tip: `Work up to a crisp 5 at ~${top} (RPE 7, 3 left in the tank), then 3×5 at ${back}.` };
      });
      if (chosen.includes('squat')) entries.unshift(mobilityEntry(profile, chosen));
      entries.push(...accessoriesFor(chosen, ctx, rand, minutes >= 60 ? 2 : 1));
      if (minutes >= 70) entries.push(metconEntry(ctx, rand, 12));
      const why = [`Picks the lifts you trained least recently: ${chosen.map((l) => `${liftName(l)} (${ready[l].last ? ready[l].since + 'd ago' : 'not since 2023'})`).join(', ')}.`];
      if (plan && plan.active) why.push('Doesn’t advance your 5/3/1 week. Use it as an extra day.');
      options.push({ kind: 'strength', title: `Strength: ${chosen.map(liftName).join(' + ')}`, why, entries, minutes: sessionMinutes(entries) });
    }

    // 3) Conditioning + mobility (always offered; promoted when tired or sore)
    {
      const entries = [mobilityEntry(profile, ['squat']), metconEntry(ctx, rand, Math.max(10, minutes - 20))];
      if (minutes >= 45) {
        entries.push({ lift: 'Pause Squat (technique)', accessory: true, note: '3s pause at the bottom, own the position.',
          sets: [1, 2, 3].map(() => ({ w: roundTo(Math.min(115, ((plan && plan.tm.squat) || 185) * 0.5), rounder(settings)), r: 5, type: 'technique' })) });
        entries.push(accessoryEntry(pick(ACCESSORIES.core, rand)));
      }
      const why = ['Low systemic stress. Builds the squat-depth mobility you flagged and your engine.'];
      if (energy === 1 || (ctx.sore || []).length) why.unshift('Recommended today: you reported low energy or soreness.');
      const opt = { kind: 'conditioning', title: 'Engine + mobility', why, entries, minutes: sessionMinutes(entries) };
      if (energy === 1 || (ctx.sore || []).length >= 2) options.unshift(opt); else options.push(opt);
    }

    return options.slice(0, 3);
  }

  // ---------- context export for Claude ----------
  function claudeContext(state) {
    const { sessions, plan, settings, profile } = state;
    const lines = [];
    lines.push('# My lifting context (exported from Lift Heavy)');
    lines.push(`Date: ${todayISO()} · Units: ${settings.unit || 'lb'} · Restarted training: ${settings.restartDate}`);
    if (profile && profile.limiters && profile.limiters.length) lines.push('Limiters: ' + profile.limiters.join(' | '));
    lines.push('', '## Bests');
    for (const l of MAIN) {
      const all = bestE1rm(sessions, l, { before: settings.restartDate, maxReps: 5 });
      const now = bestE1rm(sessions, l, { since: settings.restartDate });
      const top = heaviest(sessions, l, { before: settings.restartDate });
      lines.push(`- ${liftName(l)}: pre-layoff e1RM ${all ? all.e1rm : '?'} (heaviest ${top ? top.w + '×' + top.r : '?'}); since restart e1RM ${now ? now.e1rm + ` (${now.w}×${now.r} on ${now.date})` : 'none yet'}`);
    }
    if (plan && plan.active) {
      lines.push('', '## Current 5/3/1 plan');
      lines.push(`Cycle ${plan.cycle}, week ${plan.week} (${WEEKS[plan.week].label}); days: ${plan.days.map((d) => d.map((l) => LIFTS[l].short).join('+')).join(' / ')}; done this week: ${plan.done.length}/${plan.days.length}; supplemental: ${plan.supplemental}`);
      lines.push('Training maxes: ' + MAIN.map((l) => `${LIFTS[l].short} ${plan.tm[l]}`).join(', '));
    }
    const days = (settings.trainDays || []).map((d) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d]);
    lines.push('', `Schedule: ${days.join(', ') || 'flexible'} · usual session ${settings.minutes || 60} min`);
    lines.push('', '## Recent sessions (newest first)');
    const recent = sessions.slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 25);
    for (const s of recent) {
      const parts = (s.entries || []).map((e) => {
        const sets = (e.sets || []).filter((x) => x.type !== 'warmup')
          .map((x) => (x.w ? `${x.w}×${x.r == null ? '?' : x.r}${x.failed ? '(miss)' : ''}${x.type === 'amrap' ? '+' : ''}` : (x.target || ''))).join(', ');
        return `${liftName(e.lift)}: ${sets}${e.rpe ? ` @RPE ${e.rpe}` : ''}${e.note ? ` (${e.note})` : ''}`;
      });
      lines.push(`- ${s.date}${s.note ? ' [' + s.note + ']' : ''}: ${parts.join('; ')}`);
    }
    lines.push('', 'Question: ');
    return lines.join('\n');
  }

  const api = {
    LIFTS, MAIN, CATALOG, idFor, WEEKS, LAYOUTS, SORE_MAP, ACCESSORIES, METCONS,
    roundTo, rounder, e1rm, repsToBeat, plates, plateText, daysBetween, todayISO, liftName, isMain,
    allSets, lastTrained, bestE1rm, heaviest, e1rmSeries, suggestTMs, liftHistory,
    wendlerSets, warmupSets, supplementalSets, newPlan, completePlanDay, endCycle, tmCheck,
    readiness, generate, sessionMinutes, claudeContext,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LiftEngine = api;
})(typeof window !== 'undefined' ? window : this);
