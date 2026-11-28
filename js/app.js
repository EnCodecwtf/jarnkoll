import {
  MAIN, ACC, SCHEMES, WORKOUTS, DAY_NAMES, defaultSettings, computeState, accState, buildWorkout, nextType,
  warmups, platesPerSide, restFor, fmtKg, e1rm, finished, volume, dailyWeights, trend, weeklyRate, checks,
  nextDay, uid, toCSV, dayKey, entrySuccess, roundTo, walkStepsOn, blankData, migrateData,
} from './logic.js';
import { scanSupport, startScan } from './scale.js';
import { coachToday, coachAfterSet, coachSummary, tipOfDay, FOCUS } from './coach.js';
import { isNative, lastError, healthStatus, healthConnect, healthRead, openHealthSettings, notifPermission, scheduleRest, cancelRest, stepsAvailable, walkStart, walkStop, walkStatus, walkClearFinished, healthStepsToday } from './native.js';
import { loadData, saveData, putPhoto, deletePhoto, allPhotos, clearAll, requestPersist, addSnapshot, listSnapshots, getSnapshot } from './db.js';

// ---------------------------------------------------------------- state
let data = null;
let photos = [];
let view = 'today';
let param = null;
let ui = { cues: {}, picker: null, histMonth: null, progLift: 'squat', compare: [], modal: null };
const $app = document.getElementById('app');

const blank = () => blankData();

function liftName(id) {
  if (id === 'row' && data.settings.rowVariant === 'supported') return 'Rodd med stöd';
  return (MAIN[id] || ACC[id] || { name: id }).name;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; };
const fmtDate = d => new Date(d).toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short' });
const fmtDateLong = d => new Date(d).toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtTime = s => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

let saveT = null;
async function persist() {
  data.meta.savedAt = new Date().toISOString();
  try {
    const where = await saveData(data);
    const warn = where === 'reserv' ? 'Databasen svarar inte – sparat i en nödkopia. Exportera en backup så snart du kan.' : null;
    if (warn !== ui.saveError) { ui.saveError = warn; paintSaveBanner(); }
  } catch (e) {
    ui.saveError = 'SPARAS INTE! ' + e.message + ' Exportera en backup direkt under Inställningar.';
    paintSaveBanner();
  }
}
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(persist, 150);
}
function saveNow() { clearTimeout(saveT); return persist(); }

function paintSaveBanner() {
  let b = document.getElementById('save-banner');
  if (!ui.saveError) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('div'); b.id = 'save-banner'; b.className = 'save-banner'; document.body.prepend(b); }
  b.textContent = '⚠ ' + ui.saveError;
}

async function snapshot(reason) {
  try { await addSnapshot(data, reason); data.meta.lastSnapshot = new Date().toISOString(); save(); } catch { /* ögonblicksbild är en bonus */ }
}

function go(v, p = null) {
  if (v !== 'body' && ui.scaleStop) { ui.scaleStop(); ui.scaleStop = null; ui.scale = null; }
  view = v; param = p; ui.picker = null; ui.modal = null;
  render();
  window.scrollTo(0, 0);
}

function toast(msg) {
  const t = document.createElement('div');
  t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 2600);
}

// ---------------------------------------------------------------- chart
function lineChart(series, { height = 160, yLabel = 'kg', band = null } = {}) {
  const pts = series.flatMap(s => s.points);
  if (pts.length < 2) return `<div class="chart-empty">För lite data för en graf än – den dyker upp efter några mätningar.</div>`;
  const W = 340, H = height, P = { l: 36, r: 8, t: 10, b: 22 };
  const xs = pts.map(p => +new Date(p.x)), ys = pts.map(p => p.y);
  let x0 = Math.min(...xs), x1 = Math.max(...xs); if (x0 === x1) x1 = x0 + 864e5;
  let y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = Math.max((y1 - y0) * 0.15, 1); y0 -= pad; y1 += pad;
  const X = x => P.l + (x - x0) / (x1 - x0) * (W - P.l - P.r);
  const Y = y => P.t + (1 - (y - y0) / (y1 - y0)) * (H - P.t - P.b);
  const ticks = 4; let grid = '';
  for (let i = 0; i <= ticks; i++) {
    const v = y0 + (y1 - y0) * i / ticks, yy = Y(v);
    grid += `<line x1="${P.l}" x2="${W - P.r}" y1="${yy}" y2="${yy}" class="grid"/><text x="${P.l - 4}" y="${yy + 3}" class="axis" text-anchor="end">${fmtKg(Math.round(v * 10) / 10)}</text>`;
  }
  const d0 = new Date(x0), d1 = new Date(x1);
  grid += `<text x="${P.l}" y="${H - 6}" class="axis">${d0.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })}</text><text x="${W - P.r}" y="${H - 6}" class="axis" text-anchor="end">${d1.toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })}</text>`;
  let body = '';
  if (band) {
    const top = band.map(p => `${X(+new Date(p.x))},${Y(p.y + p.w)}`), bot = band.map(p => `${X(+new Date(p.x))},${Y(p.y - p.w)}`).reverse();
    body += `<polygon points="${top.concat(bot).join(' ')}" class="band"/>`;
  }
  for (const s of series) {
    const p = s.points.map(p => [X(+new Date(p.x)), Y(p.y)]);
    if (s.dots) body += p.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.5" class="dot ${s.cls || ''}"/>`).join('');
    if (s.line !== false && p.length > 1) body += `<polyline points="${p.map(q => q.join(',')).join(' ')}" class="line ${s.cls || ''}"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img" aria-label="Graf ${esc(yLabel)}">${grid}${body}</svg>`;
}

// ---------------------------------------------------------------- render
function render() {
  if (!data.meta.onboarded) { $app.innerHTML = renderOnboard(); return; }
  let html = '';
  switch (view) {
    case 'today': html = renderToday(); break;
    case 'workout': html = renderWorkout(data.active, 'active'); break;
    case 'edit': { const w = data.workouts.find(x => x.id === param); html = w ? renderWorkout(w, 'edit') : renderHistory(); break; }
    case 'summary': html = renderSummary(param); break;
    case 'history': html = renderHistory(); break;
    case 'progress': html = renderProgress(); break;
    case 'body': html = renderBody(); break;
    case 'settings': html = renderSettings(); break;
    default: html = renderToday();
  }
  const nav = view === 'workout' ? '' : renderNav();
  $app.innerHTML = html + nav + renderTimer() + renderPicker() + renderModal();
  updateTimer();
  bindPhotos();
}

function renderNav() {
  const items = [['today', 'Idag', '◉'], ['history', 'Historik', '☰'], ['progress', 'Framsteg', '↗'], ['body', 'Kropp', '◐'], ['settings', 'Inställningar', '⚙']];
  return `<nav class="nav">${items.map(([v, l, i]) => `<button data-act="go" data-v="${v}" class="${view === v || (v === 'history' && view === 'edit') ? 'on' : ''}"><span class="ico">${i}</span>${l}</button>`).join('')}</nav>`;
}

// ---------------------------------------------------------------- onboarding
function renderOnboard() {
  const s = data.settings;
  const days = [1, 2, 3, 4, 5, 6, 0];
  return `<main class="page onboard">
  <h1>Välkommen till Järnkoll</h1>
  <p class="lead">Tre pass i veckan, tunga basövningar och vikter som ökar varje gång. Appen räknar, du lyfter.</p>
  <section class="card">
    <h2>Hur mycket har du lyft innan?</h2>
    <div class="seg" data-group="exp">
      <button data-act="ob-exp" data-v="new" class="${ui.exp !== 'some' ? 'on' : ''}">Aldrig/nästan aldrig</button>
      <button data-act="ob-exp" data-v="some" class="${ui.exp === 'some' ? 'on' : ''}">Lite grann</button>
    </div>
    <p class="muted small">${ui.exp === 'some' ? 'Fyll i startvikter nedan – välj hälften av vad du klarar 5x5 med. Hellre för lätt än för tungt.' : 'Du börjar med tom stång (20 kg) – rodd 30 kg och marklyft 40 kg. Det känns lätt först, och det är meningen: du lär dig tekniken medan vikterna ökar.'}</p>
    ${ui.exp === 'some' ? `<div class="grid2">${Object.keys(MAIN).map(id => `<label>${liftName(id)}<input inputmode="decimal" data-ob-start="${id}" value="${fmtKg(s.lifts[id].start)}"></label>`).join('')}</div>` : ''}
  </section>
  <section class="card">
    <h2>Vilka dagar tränar du?</h2>
    <div class="days">${days.map(d => `<button data-act="ob-day" data-v="${d}" class="${s.days.includes(d) ? 'on' : ''}">${DAY_NAMES[d].slice(0, 3)}</button>`).join('')}</div>
    <p class="muted small">Tre dagar med vilodag emellan är perfekt, t.ex. mån–ons–fre. Missar du en dag fortsätter du bara med nästa pass.</p>
  </section>
  <section class="card">
    <h2>Vad är ditt mål?</h2>
    <div class="seg">
      ${[['strength', 'Bli starkare'], ['gain', 'Bygga muskler'], ['lose', 'Gå ner i vikt']].map(([v, l]) => `<button data-act="ob-goal" data-v="${v}" class="${s.goal === v ? 'on' : ''}">${l}</button>`).join('')}
    </div>
  </section>
  <section class="card">
    <h2>Extraövningar</h2>
    <label class="switch"><input type="checkbox" data-ob-acc ${s.accessories ? 'checked' : ''}><span>Lägg till ett kort valfritt block (≈10 min) för rygg, armar och mage</span></label>
    <p class="muted small">5x5 ger lite träning för överkroppen. Blocket fyller luckan: latsdrag + planka på pass A, dips + benlyft på pass B. Går att ändra när som helst.</p>
  </section>
  <section class="card">
    <h2>Kroppsvikt <span class="muted small">(valfritt)</span></h2>
    <label>Vikt idag (kg)<input inputmode="decimal" data-ob-bw placeholder="t.ex. 78,5"></label>
  </section>
  <button class="btn primary big" data-act="ob-done">Kom igång</button>
  <p class="muted small center">All data sparas bara på din telefon. Inget konto, ingen reklam.</p>
  </main>`;
}

// ---------------------------------------------------------------- today
function renderToday() {
  const s = data.settings;
  const state = computeState(s, data.workouts, data.manual);
  const type = nextType(data.workouts);
  const nd = nextDay(s, data.workouts);
  const f = finished(data.workouts);
  const last = f[f.length - 1];
  const when = !nd ? '' : nd.offset === 0 ? 'Idag' : nd.offset === 1 ? 'I morgon' : DAY_NAMES[nd.date.getDay()].replace(/^./, c => c.toUpperCase());
  const cs = checks({ settings: s, workouts: data.workouts, manual: data.manual, weights: data.weights, measures: data.measures, photos, meta: data.meta });

  // veckoremsa
  const now = new Date();
  const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const strip = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday.getTime() + i * 864e5);
    const done = f.find(w => dayKey(w.finishedAt) === dayKey(d));
    const planned = s.days.includes(d.getDay());
    const isToday = dayKey(d) === dayKey(now);
    return `<div class="sd ${done ? 'done' : ''} ${planned ? 'planned' : ''} ${isToday ? 'today' : ''}"><span>${DAY_NAMES[d.getDay()].slice(0, 2)}</span><b>${done ? done.type : planned ? '·' : ''}</b></div>`;
  }).join('');

  const active = data.active ? `<section class="card accent">
      <h2>Pass ${data.active.type} pågår</h2>
      <p class="muted">Startat ${new Date(data.active.startedAt).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })}</p>
      <button class="btn primary big" data-act="go" data-v="workout">Fortsätt passet</button>
    </section>` : '';

  const list = [...WORKOUTS[type]].map(id => {
    const sch = s.lifts[id].scheme;
    return `<li><span>${liftName(id)}</span><span class="muted">${sch}</span><b>${fmtKg(state[id].weight)} kg</b></li>`;
  }).join('');
  const accList = s.accessories ? (type === 'A' ? s.accA : s.accB).map(id => {
    const a = accState(data.workouts, id);
    return `<li class="acc"><span>${liftName(id)}</span><span class="muted">3×${ACC[id].min}–${ACC[id].max}</span><b>${a.weight ? fmtKg(a.weight) + ' kg' : ACC[id].timed ? 'tid' : 'kroppsvikt'}</b></li>`;
  }).join('') : '';

  return `<main class="page">
    <header class="top"><h1>Järnkoll</h1><span class="muted">${now.toLocaleDateString('sv-SE', { weekday: 'long', day: 'numeric', month: 'long' })}</span></header>
    <div class="strip">${strip}</div>
    ${s.coach !== false ? renderCoach() : ''}
    ${active}
    ${!data.active ? `<section class="card hero">
      <div class="row"><h2>Pass ${type}</h2><span class="pill">${esc(when)}</span></div>
      <ul class="lifts">${list}${accList}</ul>
      <button class="btn primary big" data-act="start">Starta pass ${type}</button>
      ${last ? `<p class="muted small center">Senast: ${fmtDate(last.finishedAt)} · pass ${last.type}</p>` : '<p class="muted small center">Ditt första pass! Lär dig rörelserna med lätt vikt.</p>'}
      ${f.length < 12 ? `<div class="first12"><div class="bar"><div style="width:${Math.round(f.length / 12 * 100)}%"></div></div><p class="small center">Pass <b>${f.length}</b> av 12 – första målet: en vana.</p></div>` : ''}
    </section>` : ''}
    ${renderWalk()}
    ${cs.length ? `<h3 class="sect">Koll – så du inte missar något</h3>${cs.map(renderCheck).join('')}` : `<section class="card soft"><p>✓ Allt under kontroll. Inget att tänka på just nu.</p></section>`}
    ${renderMiniStats(f)}
  </main>`;
}

function renderCoach() {
  const s = data.settings;
  const c = coachToday({ settings: s, workouts: data.workouts, manual: data.manual, weights: data.weights, walks: data.walks });
  const tip = tipOfDay();
  const showTip = s.coachTips !== false && data.meta.tipHidden !== dayKey(new Date());
  const icon = { start: '👋', welcome: '🤝', celebrate: '🏆', guide: '🧭', pep: '💪', rest: '🌙' }[c.mood] || '💬';
  return `<section class="card coach ${c.mood}">
    <div class="coach-head"><span class="coach-av" aria-hidden="true">${icon}</span><div><span class="muted small">Coach</span><h3>${esc(c.title)}</h3></div></div>
    <p>${esc(c.text)}</p>
    ${c.action ? `<button class="btn" data-act="check" data-c='${esc(JSON.stringify(c.action))}'>${esc(c.action.label)}</button>` : ''}
    ${showTip ? `<div class="tip"><span class="pill">Dagens tips · ${esc(tip.cat)}</span><p class="small">${esc(tip.text)}</p><button class="link small" data-act="tip-hide">Dölj för idag</button></div>` : ''}
  </section>`;
}

function renderWalk() {
  const s = data.settings;
  const goal = s.stepGoal || 10000;
  const w = ui.walk || {};
  const done = walkStepsOn(data.walks) + (w.running ? w.steps || 0 : 0);
  const pct = Math.min(100, Math.round(done / goal * 100));
  const left = Math.max(0, goal - done);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 864e5);
    const n = walkStepsOn(data.walks, dayKey(d)) + (i === 6 && w.running ? w.steps || 0 : 0);
    return `<div class="wd ${n >= goal ? 'ok' : ''}" title="${n} steg"><i style="height:${Math.max(4, Math.min(100, n / goal * 100))}%"></i><span>${DAY_NAMES[d.getDay()].slice(0, 2)}</span></div>`;
  }).join('');
  const fmtN = n => n.toLocaleString('sv-SE');
  let btn;
  if (!isNative) btn = `<p class="muted small">Promenadläget (räknar i fickan och säger till var ${fmtN(s.stepEvery)}:e steg) finns i Android-appen.</p>`;
  else if (w.running) btn = `<p class="walk-live">${fmtN(w.steps || 0)} <small>steg denna promenad</small></p><button class="btn big" data-act="walk-stop">Avsluta promenaden</button>`;
  else btn = `<button class="btn primary big" data-act="walk-start">🚶 Starta promenad</button>`;
  return `<section class="card walk ${w.running ? 'accent' : ''}">
    <div class="row"><h2>Promenad</h2><span class="pill">${done >= goal ? '✓ Mål nått' : fmtN(left) + ' kvar'}</span></div>
    <p class="big">${fmtN(done)} <span class="muted small">/ ${fmtN(goal)} steg idag</span></p>
    <div class="bar"><div style="width:${pct}%"></div></div>
    ${btn}
    <div class="week">${days}</div>
    ${ui.hcSteps != null ? `<p class="muted small">Totalt idag enligt telefonen (inkl. jobb): ${fmtN(ui.hcSteps)} steg</p>` : ''}
  </section>`;
}

async function pollWalk() {
  if (!isNative || document.hidden) return;
  const st = await walkStatus();
  if (!st) return;
  let changed = false;
  if (st.finished && st.finished.length) {
    for (const f of st.finished) {
      if (!data.walks.some(x => x.start === new Date(f.start).toISOString())) {
        data.walks.push({ id: uid(), start: new Date(f.start).toISOString(), end: new Date(f.end).toISOString(), steps: f.steps });
        changed = true;
      }
    }
    await walkClearFinished();
    save();
  }
  const prev = ui.walk || {};
  ui.walk = { running: st.running, steps: st.steps, startedAt: st.startedAt };
  if (changed || prev.running !== st.running) { if (view === 'today') render(); return; }
  if (st.running && prev.steps !== st.steps && view === 'today') {
    // uppdatera bara siffrorna utan att rita om hela sidan
    const card = document.querySelector('.card.walk');
    if (card) card.outerHTML = renderWalk();
  }
}

async function refreshSteps() {
  if (!isNative) return;
  const n = await healthStepsToday();
  if (n != null && n !== ui.hcSteps) { ui.hcSteps = n; if (view === 'today') render(); }
}

function renderCheck(c) {
  return `<section class="card check ${c.level}">
    <h4>${esc(c.title)}</h4><p>${esc(c.text)}</p>
    ${c.action ? `<button class="btn" data-act="check" data-c='${esc(JSON.stringify(c.action))}'>${esc(c.action.label)}</button>` : ''}
  </section>`;
}

function renderMiniStats(f) {
  if (!f.length) return '';
  const weekAgo = Date.now() - 7 * 864e5, monthAgo = Date.now() - 30 * 864e5;
  const wk = f.filter(w => new Date(w.finishedAt) > weekAgo).length;
  const mo = f.filter(w => new Date(w.finishedAt) > monthAgo).length;
  return `<section class="stats">
    <div><b>${f.length}</b><span>pass totalt</span></div>
    <div><b>${wk}/${data.settings.days.length}</b><span>denna vecka</span></div>
    <div><b>${mo}</b><span>senaste 30 d</span></div>
  </section>`;
}

// ---------------------------------------------------------------- workout
function renderWorkout(w, mode) {
  if (!w) return renderToday();
  const s = data.settings;
  const elapsed = mode === 'active' ? `<span class="muted" id="elapsed"></span>` : `<span class="muted">${fmtDateLong(w.finishedAt)}</span>`;
  const cards = w.exercises.map((e, i) => renderExercise(w, e, i, mode)).join('');
  const hasAcc = w.exercises.some(e => e.kind === 'acc');
  const firstAcc = w.exercises.findIndex(e => e.kind === 'acc');
  const mainCards = w.exercises.map((e, i) => i < (firstAcc < 0 ? 99 : firstAcc) ? renderExercise(w, e, i, mode) : '').join('');
  const accCards = hasAcc ? w.exercises.map((e, i) => i >= firstAcc ? renderExercise(w, e, i, mode) : '').join('') : '';
  void cards;
  return `<main class="page workout">
    <header class="top sticky">
      ${mode === 'active' ? `<button class="btn ghost" data-act="go" data-v="today">‹ Idag</button>` : `<button class="btn ghost" data-act="go" data-v="history">‹ Historik</button>`}
      <div class="ttl"><h1>Pass ${w.type}</h1>${elapsed}</div>
      ${mode === 'active' ? `<button class="btn primary" data-act="finish">Klar</button>` : `<button class="btn" data-act="edit-done">Spara</button>`}
    </header>
    ${mode === 'active' && s.coach !== false ? renderWorkoutCoach(w) : ''}
    ${mainCards}
    ${hasAcc ? `<div class="divider"><span>Extra (valfritt)</span></div>${accCards}` : ''}
    ${mode === 'active' && s.accessories === false ? '' : ''}
    <section class="card">
      <h3>Efter passet</h3>
      <label>Kroppsvikt idag (kg) <span class="muted small">valfritt</span><input inputmode="decimal" data-wf="bodyweight" value="${w.bodyweight != null ? fmtKg(w.bodyweight) : ''}" placeholder="–"></label>
      <label>Anteckningar<textarea data-wf="notes" rows="2" placeholder="Hur kändes det? Sömn, ont någonstans, teknik…">${esc(w.notes)}</textarea></label>
      <label class="switch"><input type="checkbox" data-wf="badDay" ${w.badDay ? 'checked' : ''}><span>Dålig dag (sjuk, sov dåligt…) – missade reps räknas inte mot sänkning</span></label>
    </section>
    ${mode === 'active' ? `<button class="btn primary big" data-act="finish">Avsluta passet</button>
      <button class="btn danger ghost" data-act="discard">Avbryt passet utan att spara</button>` :
      `<button class="btn primary big" data-act="edit-done">Spara ändringar</button>
      <button class="btn danger ghost" data-act="delete-workout">Radera passet</button>`}
    <div class="spacer"></div>
  </main>`;
}

function renderWorkoutCoach(w) {
  const cur = w.exercises.find(e => e.kind === 'main' && !e.skipped && e.sets.some(x => x.reps == null));
  if (!cur) return `<section class="card coach soft"><div class="coach-head"><span class="coach-av">🏁</span><div><span class="muted small">Coach</span><p>Huvudlyften klara! ${w.exercises.some(e => e.kind === 'acc') ? 'Extrablocket är valfritt – gör det du orkar.' : 'Tryck Klar när du är färdig.'}</p></div></div></section>`;
  const tips = FOCUS[cur.id];
  const tip = tips[(new Date(w.startedAt).getDate()) % tips.length];
  return `<section class="card coach soft"><div class="coach-head"><span class="coach-av">🎯</span><div><span class="muted small">Coach · fokus i ${esc(liftName(cur.id).toLowerCase())}</span><p>${esc(tip)}</p></div></div></section>`;
}

function renderExercise(w, e, i, mode) {
  const s = data.settings;
  const isAcc = e.kind === 'acc';
  const def = isAcc ? ACC[e.id] : MAIN[e.id];
  const pl = !isAcc || (e.weight && !def.bodyweight) ? platesPerSide(e.weight, s.bar, s.plates) : null;
  const plateTxt = pl && e.weight > s.bar && !isAcc ? `<div class="plates" title="Skivor per sida">${renderBarbell(pl)}<span>Per sida: ${pl.plates.length ? pl.plates.map(fmtKg).join(' + ') : '–'}${pl.rest ? ` <b class="warn">(+${fmtKg(pl.rest)} saknas)</b>` : ''}</span></div>` : (!isAcc && e.weight <= s.bar ? `<div class="plates"><span>Tom stång</span></div>` : '');
  const allDone = e.sets.every(x => x.reps != null);
  const ok = !isAcc && entrySuccess(e);
  const unit = def.timed ? 's' : '';
  const sets = e.sets.map((x, j) => {
    const cls = x.reps == null ? '' : (x.reps >= (isAcc ? (x.min ?? x.target) : x.target) ? 'ok' : 'fail');
    return `<button class="set ${cls}" data-act="set" data-e="${i}" data-s="${j}" aria-label="Set ${j + 1}">${x.reps == null ? (isAcc ? `${x.min}–${x.target}` : x.target) : x.reps + unit}</button>`;
  }).join('');
  const wu = e.warmups && e.warmups.length && !e.skipped ? `<div class="warmups"><span class="muted small">Uppvärmning</span>${e.warmups.map((x, j) => `<button class="wu ${x.done ? 'done' : ''}" data-act="wu" data-e="${i}" data-s="${j}">${fmtKg(x.weight)}×${x.reps}</button>`).join('')}</div>` : '';
  const sch = isAcc ? `3×${def.min}–${def.max}${def.timed ? ' s' : ''}` : `${e.sets.length}×${e.sets[0]?.target ?? 5}`;
  const a = isAcc ? accState(data.workouts.filter(x => x.id !== w.id), e.id) : null;
  const accHint = isAcc && a?.lastReps ? `<p class="muted small">Förra gången: ${a.lastWeight ? fmtKg(a.lastWeight) + ' kg · ' : ''}${a.lastReps.map(r => r ?? '–').join(', ')}${a.suggestUp ? (def.inc ? ' → dags att öka vikten!' : ' → försök fler reps eller lägg till vikt') : ''}</p>` : (isAcc ? `<p class="muted small">Gör ${def.min}–${def.max} ${def.timed ? 'sekunder' : 'reps'} per set. Klarar du ${def.max} i alla set ökar du ${def.inc ? 'vikten' : 'svårigheten'} nästa gång.</p>` : '');
  const feel = !isAcc && allDone && !e.skipped ? `<div class="feel"><span class="muted small">Hur kändes sista setet?</span>${[['easy', 'Lätt'], ['ok', 'Lagom'], ['max', 'Max']].map(([v, l]) => `<button class="${e.feel === v ? 'on' : ''}" data-act="feel" data-e="${i}" data-v="${v}">${l}</button>`).join('')}</div>` : '';
  const result = !isAcc && allDone && !e.skipped ? `<p class="result ${ok ? 'ok' : 'fail'}">${ok ? `✓ Klart! Nästa gång: ${fmtKg(e.weight + s.lifts[e.id].inc)} kg` : w.badDay ? 'Dålig dag – räknas inte mot dig.' : 'Inte alla reps – samma vikt nästa gång. Helt normalt.'}</p>` : '';
  const showCues = ui.cues[e.id];
  return `<section class="card ex ${e.skipped ? 'skipped' : ''} ${isAcc ? 'acc' : ''}">
    <div class="exhead">
      <div><h2>${liftName(e.id)}</h2><span class="muted small">${sch}</span></div>
      <button class="weight" data-act="weight" data-e="${i}">${e.weight || def.bodyweight ? (e.weight ? fmtKg(e.weight) + '<small> kg</small>' : '<small>kroppsvikt</small>') : fmtKg(e.weight) + '<small> kg</small>'}</button>
    </div>
    ${plateTxt}
    ${wu}
    ${e.skipped ? '<p class="muted">Hoppades över.</p>' : `<div class="sets">${sets}</div>`}
    ${accHint}${result}${feel}
    <div class="exfoot">
      <button class="link" data-act="cues" data-id="${e.id}">${showCues ? 'Dölj' : 'Hur gör jag?'}</button>
      <button class="link" data-act="skip" data-e="${i}">${e.skipped ? 'Ångra hoppa över' : 'Hoppa över'}</button>
      ${isAcc && mode === 'active' ? `<button class="link" data-act="swap" data-e="${i}">Byt övning</button>` : ''}
    </div>
    ${showCues ? `<ol class="cues">${def.cues.map(c => `<li>${esc(c)}</li>`).join('')}</ol><a class="link small" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(liftName(e.id) + ' teknik')}">Se video ↗</a>` : ''}
  </section>`;
}

function renderBarbell(pl) {
  const h = { 25: 44, 20: 44, 15: 40, 10: 34, 5: 26, 2.5: 20, 1.25: 16 };
  let x = 46, out = '';
  for (const p of pl.plates) {
    const hh = h[p] || 30, w = p >= 10 ? 7 : 5;
    out += `<rect x="${x}" y="${25 - hh / 2}" width="${w}" height="${hh}" rx="1.5" class="plate p${String(p).replace('.', '_')}"/>`;
    x += w + 1;
  }
  return `<svg viewBox="0 0 130 50" class="barbell" aria-hidden="true"><rect x="0" y="23" width="130" height="4" rx="2" class="bar"/><rect x="40" y="18" width="5" height="14" rx="1" class="bar"/>${out}</svg>`;
}

// ---------------------------------------------------------------- timer
function renderTimer() {
  const t = data.timer;
  if (!t || (view !== 'workout')) return '';
  return `<div class="timer" id="timer">
    <div class="tmain"><div class="tbig" id="tbig">0:00</div><div class="tmsg" id="tmsg">${esc(t.msg || '')}</div></div>
    <div class="tbtns"><button data-act="t-add" data-v="30">+30 s</button><button data-act="t-stop">Klar</button></div>
    <div class="tprog"><div id="tprog"></div></div>
  </div>`;
}

let tick = null, beeped = null;
function startTimer(sec, msg) {
  if (!sec) return;
  data.timer = { start: Date.now(), end: Date.now() + sec * 1000, msg };
  beeped = null;
  save();
  render();
  scheduleNotify();
}

function updateTimer() {
  const el = document.getElementById('elapsed');
  if (el && data.active) el.textContent = '⏱ ' + fmtTime((Date.now() - new Date(data.active.startedAt)) / 1000);
  const t = data.timer;
  const big = document.getElementById('tbig');
  if (!t || !big) return;
  const left = (t.end - Date.now()) / 1000;
  const total = (t.end - t.start) / 1000;
  const box = document.getElementById('timer');
  if (left <= 0) {
    big.textContent = '+' + fmtTime(-left);
    box.classList.add('done');
    document.getElementById('tmsg').textContent = 'Dags för nästa set!';
    if (beeped !== t.end) { beeped = t.end; alarm(); }
  } else {
    big.textContent = fmtTime(left);
    box.classList.remove('done');
  }
  const pr = document.getElementById('tprog');
  if (pr) pr.style.width = Math.min(100, Math.max(0, (1 - left / total) * 100)) + '%';
}

function alarm() {
  const s = data.settings;
  if (s.vibrate && navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]);
  if (s.sound) beep();
  if (document.hidden) notify('Vilan är slut', 'Dags för nästa set!');
}

let actx = null;
function beep() {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = actx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(actx.destination);
      g.gain.setValueAtTime(0.0001, t0 + i * 0.35);
      g.gain.exponentialRampToValueAtTime(0.4, t0 + i * 0.35 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.35 + 0.25);
      o.start(t0 + i * 0.35); o.stop(t0 + i * 0.35 + 0.3);
    }
  } catch { /* */ }
}

let notifyT = null;
function scheduleNotify() {
  clearTimeout(notifyT);
  const t = data.timer;
  if (!t) { cancelRest(); return; }
  if (isNative) { scheduleRest(t.end, t.msg); return; }
  notifyT = setTimeout(() => { if (document.hidden) notify('Vilan är slut', 'Dags för nästa set!'); }, Math.max(0, t.end - Date.now()));
}

async function notify(title, body) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration();
    if (reg) reg.showNotification(title, { body, tag: 'rest', renotify: true, vibrate: [300, 150, 300], icon: 'icon.svg' });
    else new Notification(title, { body });
  } catch { /* */ }
}

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch { /* */ }
}

// ---------------------------------------------------------------- picker & modal
function renderPicker() {
  const p = ui.picker;
  if (!p) return '';
  const w = p.mode === 'active' ? data.active : data.workouts.find(x => x.id === param);
  const e = w.exercises[p.e];
  const def = e.kind === 'acc' ? ACC[e.id] : MAIN[e.id];
  let opts;
  if (def.timed) opts = Array.from({ length: 25 }, (_, i) => i * 5);
  else if (e.kind === 'acc') opts = Array.from({ length: Math.max(def.max + 6, 16) }, (_, i) => i);
  else opts = Array.from({ length: e.sets[p.s].target + 1 }, (_, i) => e.sets[p.s].target - i);
  return `<div class="sheet-bg" data-act="picker-close"></div><div class="sheet">
    <h3>${liftName(e.id)} – set ${p.s + 1}</h3><p class="muted small">Hur många ${def.timed ? 'sekunder' : 'reps'} klarade du?</p>
    <div class="pick">${opts.map(n => `<button data-act="pick" data-v="${n}" class="${e.sets[p.s].reps === n ? 'on' : ''}">${n}</button>`).join('')}</div>
    <button class="btn ghost" data-act="pick" data-v="clear">Rensa set</button>
  </div>`;
}

function renderModal() {
  const m = ui.modal;
  if (!m) return '';
  return `<div class="sheet-bg" data-act="modal-close"></div><div class="sheet">${m.html}</div>`;
}

function modal(html) { ui.modal = { html }; render(); }

// ---------------------------------------------------------------- summary
function renderSummary(id) {
  const w = data.workouts.find(x => x.id === id);
  if (!w) return renderToday();
  const s = data.settings;
  const before = computeState(s, data.workouts.filter(x => x.id !== id), data.manual);
  const after = computeState(s, data.workouts, data.manual);
  const mins = Math.round((new Date(w.finishedAt) - new Date(w.startedAt)) / 60000);
  const rows = w.exercises.filter(e => e.kind === 'main').map(e => {
    const ok = entrySuccess(e);
    const pr = !e.skipped && before[e.id].sessions > 0 && e.weight > (before[e.id].best || 0) && e.sets.some(x => x.reps > 0);
    const st = after[e.id];
    let next = `${fmtKg(st.weight)} kg`;
    if (st.justDeloaded === w.id) next += ' (sänkt – bygg upp igen, det är normalt)';
    return `<li><span>${liftName(e.id)}${pr ? ' <span class="pill pr">Rekord!</span>' : ''}</span><span class="${e.skipped ? 'muted' : ok ? 'ok' : 'fail'}">${e.skipped ? 'hoppade' : ok ? '✓' : e.sets.map(x => x.reps ?? 0).join('/')}</span><b>→ ${next}</b></li>`;
  }).join('');
  const nt = nextType(data.workouts);
  const nd = nextDay(s, data.workouts);
  return `<main class="page">
    <header class="top"><h1>Bra jobbat! 💪</h1></header>
    <section class="card hero">
      <h2>Pass ${w.type} klart</h2>
      <div class="stats inline"><div><b>${mins}</b><span>minuter</span></div><div><b>${Math.round(volume(w)).toLocaleString('sv-SE')}</b><span>kg totalt lyft</span></div><div><b>${finished(data.workouts).length}</b><span>pass totalt</span></div></div>
      ${s.coach !== false ? `<div class="coach-head"><span class="coach-av">💬</span><p>${esc(coachSummary(w, data.workouts, s, data.manual, data.weights))}</p></div>` : ''}
      <h3>Nästa gång</h3>
      <ul class="lifts">${rows}</ul>
      <p class="muted">Nästa pass: <b>${nt}</b>${nd ? ` – ${nd.offset === 1 ? 'i morgon' : DAY_NAMES[nd.date.getDay()]}` : ''}. Vila, ät och sov gott.</p>
    </section>
    ${w.bodyweight == null ? `<section class="card soft"><p>Tips: väg dig i morgon bitti – det ger bäst trend.</p></section>` : ''}
    <button class="btn primary big" data-act="go" data-v="today">Till startsidan</button>
  </main>`;
}

// ---------------------------------------------------------------- history
function renderHistory() {
  const f = finished(data.workouts).reverse();
  const m = ui.histMonth ? new Date(ui.histMonth) : new Date();
  m.setDate(1); m.setHours(0, 0, 0, 0);
  const first = (m.getDay() + 6) % 7;
  const daysIn = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const byDay = new Map(f.map(w => [dayKey(w.finishedAt), w]));
  let cal = ['må', 'ti', 'on', 'to', 'fr', 'lö', 'sö'].map(d => `<div class="cd h">${d}</div>`).join('');
  for (let i = 0; i < first; i++) cal += '<div class="cd"></div>';
  for (let d = 1; d <= daysIn; d++) {
    const k = dayKey(new Date(m.getFullYear(), m.getMonth(), d));
    const w = byDay.get(k);
    cal += `<div class="cd ${w ? 'done' : ''} ${k === dayKey(new Date()) ? 'today' : ''}" ${w ? `data-act="open" data-id="${w.id}"` : ''}>${d}${w ? `<b>${w.type}</b>` : ''}</div>`;
  }
  const monthCount = f.filter(w => { const d = new Date(w.finishedAt); return d.getMonth() === m.getMonth() && d.getFullYear() === m.getFullYear(); }).length;
  return `<main class="page">
    <header class="top"><h1>Historik</h1><span class="muted">${f.length} pass</span></header>
    <section class="card">
      <div class="row"><button class="btn ghost" data-act="month" data-v="-1">‹</button><h3>${m.toLocaleDateString('sv-SE', { month: 'long', year: 'numeric' })} · ${monthCount} pass</h3><button class="btn ghost" data-act="month" data-v="1">›</button></div>
      <div class="cal">${cal}</div>
    </section>
    ${f.length ? f.map(w => `<section class="card hist" data-act="open" data-id="${w.id}">
      <div class="row"><h3>Pass ${w.type}</h3><span class="muted">${fmtDate(w.finishedAt)}${w.badDay ? ' · dålig dag' : ''}</span></div>
      <ul class="mini">${w.exercises.filter(e => !e.skipped).map(e => `<li><span>${liftName(e.id)}</span><span>${e.weight ? fmtKg(e.weight) + ' kg' : ''}</span><span class="${e.kind === 'main' ? (entrySuccess(e) ? 'ok' : 'fail') : 'muted'}">${e.sets.map(s => s.reps ?? '–').join('/')}</span></li>`).join('')}</ul>
      ${w.notes ? `<p class="muted small">“${esc(w.notes)}”</p>` : ''}
    </section>`).join('') : '<section class="card soft"><p>Inga pass än. Ditt första pass hamnar här.</p></section>'}
  </main>`;
}

// ---------------------------------------------------------------- progress
function renderProgress() {
  const s = data.settings;
  const f = finished(data.workouts);
  const state = computeState(s, data.workouts, data.manual);
  const id = ui.progLift;
  const isAcc = !!ACC[id];
  const pts = [], e1 = [];
  for (const w of f) {
    const e = w.exercises.find(x => x.id === id && !x.skipped);
    if (!e) continue;
    const best = Math.max(0, ...e.sets.map(x => x.reps || 0));
    if (!best) continue;
    pts.push({ x: w.finishedAt, y: e.weight });
    if (!isAcc) e1.push({ x: w.finishedAt, y: Math.max(...e.sets.map(x => e1rm(e.weight, x.reps || 0))) });
  }
  const tabs = [...Object.keys(MAIN), ...Object.keys(ACC).filter(a => f.some(w => w.exercises.some(e => e.id === a)))];
  const totalVol = f.reduce((a, w) => a + volume(w), 0);
  const totalMin = f.reduce((a, w) => a + (new Date(w.finishedAt) - new Date(w.startedAt)) / 60000, 0);
  const tr = trend(dailyWeights(data.weights));
  return `<main class="page">
    <header class="top"><h1>Framsteg</h1></header>
    <section class="stats">
      <div><b>${f.length}</b><span>pass</span></div>
      <div><b>${(totalVol / 1000).toLocaleString('sv-SE', { maximumFractionDigits: 1 })} t</b><span>totalt lyft</span></div>
      <div><b>${Math.round(totalMin / 60)}</b><span>timmar</span></div>
    </section>
    <section class="card">
      <h3>Rekord & nuläge</h3>
      <table class="tbl"><tr><th></th><th>Nästa</th><th>Bästa</th><th>≈1RM</th></tr>
      ${Object.keys(MAIN).map(l => `<tr><td>${liftName(l)}</td><td>${fmtKg(state[l].weight)}</td><td>${state[l].best ? fmtKg(state[l].best) : '–'}</td><td>${state[l].bestE1rm ? fmtKg(Math.round(state[l].bestE1rm)) : '–'}</td></tr>`).join('')}
      </table>
      <p class="muted small">≈1RM är en uppskattning av max för 1 rep (Epley). Styrkan är ditt bästa mått på muskeltillväxt.</p>
    </section>
    <section class="card">
      <div class="tabs">${tabs.map(t => `<button data-act="prog" data-v="${t}" class="${t === id ? 'on' : ''}">${liftName(t)}</button>`).join('')}</div>
      ${lineChart([{ points: pts, cls: 'a', dots: true }, ...(isAcc ? [] : [{ points: e1, cls: 'b' }])])}
      ${!isAcc ? '<p class="legend"><span class="k a"></span>Arbetsvikt <span class="k b"></span>≈1RM</p>' : ''}
    </section>
    ${tr.length > 1 && s.showBodyNumbers ? `<section class="card"><h3>Styrka mot kroppsvikt</h3><p class="muted small">Om styrkan ökar medan vikten står still bygger du muskler och tappar fett.</p>${lineChart([{ points: tr.map(p => ({ x: p.day, y: p.value })), cls: 'c' }])}</section>` : ''}
  </main>`;
}

// ---------------------------------------------------------------- body
function renderBody() {
  const s = data.settings;
  const daily = dailyWeights(data.weights);
  const tr = trend(daily);
  const rate = weeklyRate(tr);
  const lastT = tr[tr.length - 1];
  const month = tr.length ? tr.find(p => new Date(p.day) >= new Date(Date.now() - 30 * 864e5)) : null;
  const diff = lastT && month ? lastT.value - month.value : null;
  const fatDaily = daily.filter(d => d.fat != null);
  const fatSpan = fatDaily.length ? (new Date(fatDaily[fatDaily.length - 1].day) - new Date(fatDaily[0].day)) / 864e5 : 0;
  const fatTr = trend(fatDaily, 'fat', 28);
  const ms = [...data.measures].sort((a, b) => new Date(b.date) - new Date(a.date));
  const nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const ph = [...photos].sort((a, b) => new Date(b.date) - new Date(a.date));
  return `<main class="page">
    <header class="top"><h1>Kropp</h1></header>
    <section class="card">
      <h3>Väg in</h3>
      <div class="grid2">
        <label>Vikt (kg)<input inputmode="decimal" id="w-kg" placeholder="t.ex. 78,4"></label>
        <label>Fett % <span class="muted small">valfritt</span><input inputmode="decimal" id="w-fat" placeholder="från vågen"></label>
      </div>
      <label>När<input type="datetime-local" id="w-date" value="${nowLocal}"></label>
      <button class="btn primary" data-act="add-weight">Spara vägning</button>
      <p class="muted small">Bäst: på morgonen, efter toaletten, före mat och dryck. Vikten svänger 1–2 kg mellan dagar – titta på trenden.</p>
    </section>
    ${s.showBodyNumbers ? `<section class="card">
      <h3>Viktrend <span class="muted small">7-dagarssnitt</span></h3>
      ${lastT ? `<p class="big">${fmtKg(Math.round(lastT.value * 10) / 10)} kg ${diff != null && Math.abs(diff) >= 0.05 ? `<span class="muted small">${diff > 0 ? '+' : '−'}${fmtKg(Math.abs(Math.round(diff * 10) / 10))} kg senaste månaden</span>` : '<span class="muted small">stabil</span>'}</p>` : ''}
      ${lineChart([{ points: daily.map(d => ({ x: d.day, y: d.kg })), cls: 'raw', dots: true, line: false }, { points: tr.map(p => ({ x: p.day, y: p.value })), cls: 'a' }])}
      ${rate != null ? `<p class="muted small">Takt: ${rate >= 0 ? '+' : '−'}${fmtKg(Math.abs(Math.round(rate * 100) / 100))} % per vecka.${s.goal === 'gain' ? ' För muskelbygge är ca +0,25–0,5 %/vecka lagom.' : ''}</p>` : ''}
    </section>` : `<section class="card soft"><p>Siffror är dolda. Du kan slå på dem i inställningarna.</p></section>`}
    ${s.showBodyComp && fatDaily.length ? `<section class="card">
      <h3>Fettprocent <span class="muted small">uppskattning</span></h3>
      ${fatSpan >= 28 ? lineChart([{ points: fatTr.map(p => ({ x: p.day, y: p.value })), cls: 'b' }], { band: fatTr.map(p => ({ x: p.day, y: p.value, w: 3 })) }) : `<p class="muted">Visas som trend när du har 4 veckors data (${Math.floor(fatSpan)}/28 dagar).</p>`}
      <p class="muted small">Hemmavågar (bioimpedans) kan slå fel med ±3–6 procentenheter och påverkas av vätska, salt, träning och tid på dygnet. Bandet visar osäkerheten. Jämför med midjemåttet.</p>
    </section>` : ''}
    <section class="card">
      <h3>Måttband <span class="muted small">var 4:e vecka</span></h3>
      <div class="grid2">
        ${[['waist', 'Midja'], ['chest', 'Bröst'], ['arm', 'Överarm'], ['thigh', 'Lår']].map(([k, l]) => `<label>${l} (cm)<input inputmode="decimal" id="m-${k}"></label>`).join('')}
      </div>
      <button class="btn" data-act="add-measure">Spara mått</button>
      <p class="muted small">Mät på samma ställe varje gång: midjan vid naveln, överarmen spänd på tjockaste stället, låret mitt emellan knä och höft.</p>
      ${ms.length ? `<table class="tbl"><tr><th>Datum</th><th>Midja</th><th>Bröst</th><th>Arm</th><th>Lår</th><th></th></tr>${ms.map(m => `<tr><td>${new Date(m.date).toLocaleDateString('sv-SE')}</td><td>${fmtKg(m.waist)}</td><td>${fmtKg(m.chest)}</td><td>${fmtKg(m.arm)}</td><td>${fmtKg(m.thigh)}</td><td><button class="link" data-act="del-measure" data-id="${m.id}">×</button></td></tr>`).join('')}</table>` : ''}
    </section>
    <section class="card">
      <h3>Progressbilder <span class="muted small">var 4:e vecka</span></h3>
      <p class="muted small">Samma ljus, samma tre vinklar (fram, sida, bak). Sparas bara på telefonen. Markera två för att jämföra.</p>
      <label class="btn">📷 Ta/välj bild<input type="file" accept="image/*" capture="environment" id="photo-in" hidden></label>
      ${ui.compare.length === 2 ? `<div class="compare">${ui.compare.map(id => { const p = photos.find(x => x.id === id); return p ? `<figure><img data-photo="${p.id}" alt=""><figcaption>${new Date(p.date).toLocaleDateString('sv-SE')}</figcaption></figure>` : ''; }).join('')}</div>` : ''}
      <div class="photos">${ph.map(p => `<figure class="${ui.compare.includes(p.id) ? 'sel' : ''}" data-act="photo-sel" data-id="${p.id}"><img data-photo="${p.id}" alt=""><figcaption>${new Date(p.date).toLocaleDateString('sv-SE')} <button class="link" data-act="del-photo" data-id="${p.id}">×</button></figcaption></figure>`).join('')}</div>
    </section>
    ${isNative ? renderHealth() : renderScale()}
    <section class="card">
      <h3>Vägningar</h3>
      ${data.weights.length ? `<table class="tbl">${[...data.weights].sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 30).map(w => `<tr><td>${new Date(w.date).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${fmtKg(w.kg)} kg</td><td>${w.fat != null ? fmtKg(w.fat) + ' %' : ''}</td><td class="muted small">${esc(w.source || '')}</td><td><button class="link" data-act="del-weight" data-id="${w.id}">×</button></td></tr>`).join('')}</table>` : '<p class="muted">Inga vägningar än.</p>'}
    </section>
  </main>`;
}

function renderHealth() {
  const st = ui.health || 'checking';
  const last = data.meta.healthSyncAt ? new Date(data.meta.healthSyncAt).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }) : null;
  return `<section class="card ${st === 'ok' ? '' : 'accent'}">
    <h3>Automatisk vägning</h3>
    ${st === 'ok' ? `<p class="small">✓ Kopplad till Health Connect. Kliv på vågen – vikten dyker upp här av sig själv${last ? ` (senast hämtat ${last})` : ''}.</p>
      <button class="btn" data-act="health-sync">Hämta nu</button> <button class="btn ghost" data-act="health-connect">Tillåt även steg</button> <button class="btn ghost" data-act="health-settings">Behörigheter</button>` :
    st === 'unavailable' ? `<p class="small warn">Health Connect kunde inte nås. Finns det inte på telefonen: installera <b>Health Connect</b> från Play Butik (ingår från Android 14).</p><button class="btn" data-act="health-sync">Försök igen</button>` :
    st === 'checking' ? `<p class="muted small">Kontrollerar Health Connect…</p>` :
    `<p class="small">Låt Järnkoll läsa <b>vikt och fettprocent</b> från Health Connect. Inget skrivs tillbaka och inget lämnar telefonen.</p>
      <button class="btn primary big" data-act="health-connect">Koppla Health Connect</button>`}
    ${lastError ? `<p class="muted small">Teknisk info: ${esc(lastError)}</p>` : ''}
    <details><summary class="small">Så kommer vågen in i Health Connect</summary>
      <ol class="small">
        <li>Installera <b>ScaleLauncher</b> (F-Droid) och följ dess guide för Xiaomi S400. Xiaomi Home behövs bara en gång för att hämta vågens nyckel.</li>
        <li>Slå på Health Connect i ScaleLauncher.</li>
        <li>Klart – varje vägning landar i Järnkoll, även när appen är stängd.</li>
      </ol>
    </details>
  </section>`;
}

async function syncHealth(manual = false) {
  if (!isNative) return;
  ui.health = await healthStatus();
  if (ui.health !== 'ok') { if (view === 'body') render(); return; }
  try {
    const since = data.meta.healthSyncAt ? new Date(new Date(data.meta.healthSyncAt).getTime() - 2 * 864e5) : new Date(Date.now() - 30 * 864e5);
    const rows = await healthRead(since);
    const have = new Set(data.weights.map(w => w.extId).filter(Boolean));
    let added = 0;
    for (const r of rows) if (!have.has(r.extId)) { data.weights.push({ id: uid(), ...r }); added++; }
    data.meta.healthSyncAt = new Date().toISOString();
    save();
    if (!rows.length && manual) { toast('Health Connect har inga vägningar senaste 30 dagarna – kolla att ScaleLauncher skriver dit'); return render(); }
    if (added || manual) toast(added ? `${added} ny${added > 1 ? 'a' : ''} vägning${added > 1 ? 'ar' : ''} från vågen` : 'Inga nya vägningar');
    if (added || view === 'body') render();
  } catch (e) { ui.healthErr = String(e && (e.message || e)); if (manual) toast('Kunde inte läsa Health Connect: ' + ui.healthErr); if (view === 'body') render(); }
}

function renderScale() {
  const s = data.settings;
  const sup = scanSupport();
  const ready = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(s.scaleMac) && /^[0-9a-f]{32}$/i.test(s.scaleKey);
  const sc = ui.scale;
  return `<section class="card ${sc ? 'accent' : ''}" id="scale">
    <h3>Våg: Xiaomi S400</h3>
    ${sc ? `<div class="scale-live" id="scale-live">${esc(sc.live || '…')}</div><p class="center muted" id="scale-status">${esc(sc.status || '')}</p>
      <button class="btn big" data-act="scale-stop">Sluta lyssna</button>` :
    ready ? `<button class="btn primary big" data-act="scale-start" ${sup !== 'ok' ? 'disabled' : ''}>⚖ Väg mig med vågen</button>
      <p class="muted small">Tryck, kliv sedan på vågen. Vikten sparas automatiskt när den är klar.</p>` :
      `<p class="small">Appen kan läsa vågen direkt via Bluetooth. Vågen krypterar sina data, så du behöver vågens <b>MAC-adress</b> och <b>nyckel</b> (en gång).</p>`}
    ${sup === 'flag' ? `<p class="small warn">Chrome behöver en inställning: öppna <code>chrome://flags/#enable-experimental-web-platform-features</code>, välj <b>Enabled</b> och starta om Chrome.</p>` : ''}
    ${sup === 'none' ? `<p class="small warn">Bluetooth-läsning kräver Chrome på Android.</p>` : ''}
    <details ${ready ? '' : 'open'}><summary class="small">Inställningar för vågen</summary>
      <label>MAC-adress<input data-set="scaleMac" value="${esc(s.scaleMac)}" placeholder="AA:BB:CC:DD:EE:FF" autocapitalize="characters"></label>
      <label>Nyckel (bindkey, 32 tecken)<input data-set="scaleKey" value="${esc(s.scaleKey)}" placeholder="0123456789abcdef…" autocomplete="off" spellcheck="false"></label>
      <p class="muted small">Så hämtar du dem: vågen ska vara kopplad i appen <b>Xiaomi Home</b>. Kör sedan verktyget <i>Xiaomi Cloud Tokens Extractor</i> på en dator och logga in med ditt Xiaomi-konto – det visar MAC och "BLE KEY" för vågen. Nyckeln sparas bara på telefonen.</p>
    </details>
  </section>`;
}

const photoURLs = new Map();
function bindPhotos() {
  document.querySelectorAll('img[data-photo]').forEach(img => {
    const id = img.dataset.photo;
    let u = photoURLs.get(id);
    if (!u) {
      const p = photos.find(x => x.id === id);
      if (!p) return;
      u = URL.createObjectURL(p.blob); photoURLs.set(id, u);
    }
    img.src = u;
  });
}

// ---------------------------------------------------------------- settings
function renderSettings() {
  const s = data.settings;
  const state = computeState(s, data.workouts, data.manual);
  const days = [1, 2, 3, 4, 5, 6, 0];
  const accOpts = (sel, pass, slot) => `<select data-acc="${pass}" data-slot="${slot}">${['', ...Object.keys(ACC)].map(a => `<option value="${a}" ${sel === a ? 'selected' : ''}>${a ? ACC[a].name : '— ingen —'}</option>`).join('')}</select>`;
  return `<main class="page">
    <header class="top"><h1>Inställningar</h1></header>
    <section class="card">
      <h3>Lyft</h3>
      <p class="muted small">"Nästa vikt" är vad du kör nästa pass. Ändra om något känns fel – progressionen fortsätter därifrån.</p>
      <table class="tbl form">
        <tr><th></th><th>Nästa vikt</th><th>Upplägg</th><th>Ökning</th></tr>
        ${Object.keys(MAIN).map(id => `<tr><td>${liftName(id)}</td>
          <td><input inputmode="decimal" data-next="${id}" value="${fmtKg(state[id].weight)}"></td>
          <td><select data-scheme="${id}">${Object.keys(SCHEMES).map(k => `<option ${s.lifts[id].scheme === k ? 'selected' : ''}>${k}</option>`).join('')}</select></td>
          <td><select data-inc="${id}">${[1.25, 2.5, 5].map(k => `<option value="${k}" ${s.lifts[id].inc === k ? 'selected' : ''}>+${fmtKg(k)}</option>`).join('')}</select></td></tr>`).join('')}
      </table>
      <label>Rodd<select data-set="rowVariant"><option value="pendlay" ${s.rowVariant === 'pendlay' ? 'selected' : ''}>Skivstångsrodd från golv</option><option value="supported" ${s.rowVariant === 'supported' ? 'selected' : ''}>Rodd med stöd (lättare för ryggen)</option></select></label>
      <div class="grid2">
        <label>Sänk efter missade pass i rad<input inputmode="numeric" data-setn="deloadAfter" value="${s.deloadAfter}"></label>
        <label>Sänkning (%)<input inputmode="numeric" data-setn="deloadPct" value="${s.deloadPct}"></label>
      </div>
    </section>
    <section class="card">
      <h3>Extraövningar</h3>
      <label class="switch"><input type="checkbox" data-setb="accessories" ${s.accessories ? 'checked' : ''}><span>Visa extrablocket i passen</span></label>
      ${s.accessories ? `<div class="grid2"><div><b>Pass A</b>${accOpts(s.accA[0], 'A', 0)}${accOpts(s.accA[1], 'A', 1)}${accOpts(s.accA[2], 'A', 2)}</div><div><b>Pass B</b>${accOpts(s.accB[0], 'B', 0)}${accOpts(s.accB[1], 'B', 1)}${accOpts(s.accB[2], 'B', 2)}</div></div>` : ''}
    </section>
    <section class="card">
      <h3>Schema</h3>
      <div class="days">${days.map(d => `<button data-act="day" data-v="${d}" class="${s.days.includes(d) ? 'on' : ''}">${DAY_NAMES[d].slice(0, 3)}</button>`).join('')}</div>
      <label>Mål<select data-set="goal">${[['strength', 'Bli starkare'], ['gain', 'Bygga muskler'], ['lose', 'Gå ner i vikt']].map(([v, l]) => `<option value="${v}" ${s.goal === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    </section>
    <section class="card">
      <h3>Coach</h3>
      <label class="switch"><input type="checkbox" data-setb="coach" ${s.coach !== false ? 'checked' : ''}><span>Coachen peppar och guidar på startsidan och under passet</span></label>
      <label class="switch"><input type="checkbox" data-setb="coachTips" ${s.coachTips !== false ? 'checked' : ''}><span>Dagens tips (sömn, mat, kreatin, teknik …)</span></label>
    </section>
    <section class="card">
      <h3>Promenad</h3>
      <div class="grid2">
        <label>Dagsmål (steg)<input inputmode="numeric" data-setn="stepGoal" value="${s.stepGoal}"></label>
        <label>Säg till var … steg<input inputmode="numeric" data-setn="stepEvery" value="${s.stepEvery}"></label>
      </div>
      <label class="switch"><input type="checkbox" data-setb="stepVoice" ${s.stepVoice ? 'checked' : ''}><span>Rösten säger antal steg (annars bara vibration)</span></label>
      <p class="muted small">Målet räknar stegen från dina promenader – det du gör med flit utöver jobb och vardag.</p>
    </section>
    <section class="card">
      <h3>Vilotimer</h3>
      <div class="grid3">
        <label>Lyckat set (s)<input inputmode="numeric" data-rest="easy" value="${s.rest.easy}"></label>
        <label>Tungt set (s)<input inputmode="numeric" data-rest="hard" value="${s.rest.hard}"></label>
        <label>Missat set (s)<input inputmode="numeric" data-rest="fail" value="${s.rest.fail}"></label>
      </div>
      <label>Extraövningar (s)<input inputmode="numeric" data-setn="accRest" value="${s.accRest}"></label>
      <label class="switch"><input type="checkbox" data-setb="sound" ${s.sound ? 'checked' : ''}><span>Ljud när vilan är slut</span></label>
      <label class="switch"><input type="checkbox" data-setb="vibrate" ${s.vibrate ? 'checked' : ''}><span>Vibration</span></label>
      <button class="btn" data-act="notif">Tillåt notiser (när skärmen är släckt)</button>
    </section>
    <section class="card">
      <h3>Stång & skivor</h3>
      <label>Stångvikt (kg)<input inputmode="decimal" data-setn="bar" value="${fmtKg(s.bar)}"></label>
      <p class="muted small">Antal par skivor som finns:</p>
      <div class="grid3">${Object.keys(s.plates).map(Number).sort((a, b) => b - a).map(p => `<label>${fmtKg(p)} kg<input inputmode="numeric" data-plate="${p}" value="${s.plates[p]}"></label>`).join('')}</div>
      <label class="switch"><input type="checkbox" id="micro" ${s.plates[0.5] != null ? 'checked' : ''} data-act="micro"><span>Mikroskivor (0,5 kg) finns</span></label>
    </section>
    <section class="card">
      <h3>Kropp</h3>
      <label class="switch"><input type="checkbox" data-setb="showBodyNumbers" ${s.showBodyNumbers ? 'checked' : ''}><span>Visa viktsiffror och grafer</span></label>
      <label class="switch"><input type="checkbox" data-setb="showBodyComp" ${s.showBodyComp ? 'checked' : ''}><span>Visa fettprocent från vågen (som trend)</span></label>
      <label class="switch"><input type="checkbox" data-setb="foodHints" ${s.foodHints ? 'checked' : ''}><span>Tips om mat/sömn när lyften står still</span></label>
    </section>
    <section class="card">
      <h3>Din data</h3>
      <p class="muted small">Allt sparas bara på den här telefonen.${data.meta.lastBackup ? ` Senaste backup: ${new Date(data.meta.lastBackup).toLocaleDateString('sv-SE')}.` : ' Ingen backup gjord än.'}</p>
      <button class="btn primary" data-act="export">Exportera backup (JSON)</button>
      <button class="btn" data-act="export-photos">Backup inkl. bilder</button>
      <button class="btn" data-act="csv">Exportera till kalkylark (CSV)</button>
      <label class="btn">Återställ från backup<input type="file" accept="application/json,.json" id="import-in" hidden></label>
      <button class="btn danger ghost" data-act="wipe">Radera all data</button>
    </section>
    <section class="card">
      <h3>Automatiska säkerhetskopior</h3>
      <p class="muted small">Appen sparar en kopia efter varje pass och en gång per dag (de 15 senaste). De ligger på telefonen – exportera ändå ibland ifall telefonen försvinner.</p>
      <div id="snaps"><button class="btn" data-act="snaps">Visa kopior</button></div>
    </section>
    <p class="muted small center">Järnkoll · inspirerad av 5x5-metoden · data stannar hos dig</p>
  </main>`;
}

// ---------------------------------------------------------------- actions
function activeOrEdit() { return view === 'workout' ? data.active : data.workouts.find(x => x.id === param); }

function setReps(w, ei, si, reps) {
  const e = w.exercises[ei];
  e.sets[si].reps = reps;
  save();
  if (view !== 'workout' || reps == null) return render();
  // starta vilotimer
  const s = data.settings;
  const set = e.sets[si];
  const lastSet = e.sets.every(x => x.reps != null);
  const lastEx = w.exercises.slice(ei + 1).every(x => x.skipped);
  if (lastSet && lastEx) { data.timer = null; cancelRest(); render(); if (s.coach !== false) { const b = computeState(s, data.workouts.filter(x => x.id !== w.id), data.manual)[e.id]; const m = coachAfterSet(e, si, b ? b.best : null, e.kind === 'main' ? e.weight + s.lifts[e.id].inc : null); if (m) toast(m); } return; }
  let sec = restFor(s, set, e.kind), msg;
  const before = computeState(s, data.workouts.filter(x => x.id !== w.id), data.manual)[e.id];
  const coachMsg = s.coach !== false ? coachAfterSet(e, si, before ? before.best : null, e.kind === 'main' ? e.weight + s.lifts[e.id].inc : null) : null;
  if (e.kind === 'acc') msg = 'Vila – nästa set när du är redo';
  else if (set.reps < set.target) msg = `Inte alla reps – vila ${Math.round(s.rest.fail / 60)} min`;
  else msg = `Lätt? Vila ${fmtTime(s.rest.easy)}. Tungt? Ta ${fmtTime(s.rest.hard)}.`;
  if (lastSet) msg = 'Nästa övning: ' + liftName(w.exercises.slice(ei + 1).find(x => !x.skipped)?.id) + ' – ' + msg;
  if (coachMsg) msg = coachMsg + '\n' + msg;
  startTimer(sec, msg);
}

const handlers = {
  go: el => go(el.dataset.v),
  'ob-exp': el => { ui.exp = el.dataset.v; render(); },
  'ob-day': el => { toggleDay(+el.dataset.v); render(); },
  'ob-goal': el => { data.settings.goal = el.dataset.v; render(); },
  'ob-done': () => {
    const s = data.settings;
    if (ui.exp === 'some') document.querySelectorAll('[data-ob-start]').forEach(i => { const v = num(i.value); if (v) s.lifts[i.dataset.obStart].start = roundTo(v, 2.5); });
    s.accessories = document.querySelector('[data-ob-acc]').checked;
    const bw = num(document.querySelector('[data-ob-bw]').value);
    if (bw) data.weights.push({ id: uid(), date: new Date().toISOString(), kg: bw, source: 'manuell' });
    if (!s.days.length) s.days = [1, 3, 5];
    data.meta.onboarded = true;
    saveNow(); requestPersist();
    go('today');
  },
  start: async () => {
    const t = nextType(data.workouts);
    data.active = buildWorkout(data.settings, data.workouts, data.manual, t);
    data.timer = null;
    save();
    keepAwake(true);
    if (isNative) notifPermission();
    else try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* */ }
    go('workout');
  },
  set: el => {
    const w = activeOrEdit(); const ei = +el.dataset.e, si = +el.dataset.s;
    const e = w.exercises[ei], st = e.sets[si];
    if (st.reps == null) {
      const def = e.kind === 'acc' ? ACC[e.id] : MAIN[e.id];
      let r = st.target;
      if (e.kind === 'acc') {
        const prev = e.sets.slice(0, si).reverse().find(x => x.reps != null);
        r = prev ? prev.reps : (def.timed ? def.min : def.min);
        ui.picker = { e: ei, s: si, mode: view === 'workout' ? 'active' : 'edit' };
        st.reps = r; save(); render(); return;
      }
      setReps(w, ei, si, r);
    } else {
      ui.picker = { e: ei, s: si, mode: view === 'workout' ? 'active' : 'edit' };
      render();
    }
  },
  pick: el => {
    const w = activeOrEdit(); const p = ui.picker; ui.picker = null;
    const v = el.dataset.v === 'clear' ? null : +el.dataset.v;
    setReps(w, p.e, p.s, v);
  },
  'picker-close': () => {
    const p = ui.picker; ui.picker = null;
    const w = activeOrEdit();
    const e = w.exercises[p.e];
    if (e.kind === 'acc' && e.sets[p.s].reps != null && view === 'workout') return setReps(w, p.e, p.s, e.sets[p.s].reps);
    render();
  },
  'modal-close': () => { ui.modal = null; render(); },
  wu: el => { const w = activeOrEdit(); const x = w.exercises[+el.dataset.e].warmups[+el.dataset.s]; x.done = !x.done; save(); render(); },
  feel: el => { const w = activeOrEdit(); const e = w.exercises[+el.dataset.e]; e.feel = e.feel === el.dataset.v ? null : el.dataset.v; save(); render(); },
  cues: el => { ui.cues[el.dataset.id] = !ui.cues[el.dataset.id]; render(); },
  skip: el => { const w = activeOrEdit(); const e = w.exercises[+el.dataset.e]; e.skipped = !e.skipped; save(); render(); },
  weight: el => {
    const w = activeOrEdit(); const ei = +el.dataset.e; const e = w.exercises[ei];
    modal(`<h3>Vikt – ${liftName(e.id)}</h3>
      <div class="stepper"><button data-act="wstep" data-e="${ei}" data-v="-2.5">−2,5</button><input id="wval" inputmode="decimal" value="${fmtKg(e.weight)}"><button data-act="wstep" data-e="${ei}" data-v="2.5">+2,5</button></div>
      <p class="muted small">${e.kind === 'main' ? 'Ändrar bara det här passet. Progressionen fortsätter från vikten du faktiskt lyfter.' : 'Extravikt i kg (0 = kroppsvikt).'}</p>
      <button class="btn primary big" data-act="wsave" data-e="${ei}">Spara</button>`);
  },
  wstep: el => { const i = document.getElementById('wval'); i.value = fmtKg(Math.max(0, (num(i.value) || 0) + +el.dataset.v)); },
  wsave: el => {
    const w = activeOrEdit(); const e = w.exercises[+el.dataset.e];
    const v = num(document.getElementById('wval').value);
    if (v != null) {
      e.weight = v;
      if (e.kind === 'main') e.warmups = warmups(v, data.settings.bar, e.id).map(x => ({ ...x, done: false }));
    }
    ui.modal = null; save(); render();
  },
  swap: el => {
    const ei = +el.dataset.e; const w = activeOrEdit();
    modal(`<h3>Byt övning</h3><div class="list">${Object.keys(ACC).filter(a => !w.exercises.some(x => x.id === a)).map(a => `<button class="btn" data-act="swap-to" data-e="${ei}" data-v="${a}">${ACC[a].name}</button>`).join('')}</div>
      <p class="muted small">Gäller detta pass. Ändra standard i Inställningar.</p>`);
  },
  'swap-to': el => {
    const w = activeOrEdit(); const ei = +el.dataset.e; const id = el.dataset.v; const def = ACC[id];
    const a = accState(data.workouts, id);
    w.exercises[ei] = { kind: 'acc', id, weight: a.weight, sets: Array.from({ length: 3 }, () => ({ target: def.max, min: def.min, reps: null })), feel: null, skipped: false };
    ui.modal = null; save(); render();
  },
  't-add': el => { if (data.timer) { data.timer.end += +el.dataset.v * 1000; beeped = null; save(); scheduleNotify(); updateTimer(); } },
  't-stop': () => { data.timer = null; cancelRest(); save(); render(); },
  finish: () => {
    const w = data.active;
    const missing = [];
    for (const e of w.exercises) {
      if (e.skipped) continue;
      const left = e.sets.filter(x => x.reps == null).length;
      if (left) missing.push(`${liftName(e.id)}: ${left} set ej loggade`);
    }
    if (w.bodyweight == null && !data.weights.some(x => dayKey(x.date) === dayKey(new Date()))) missing.push('Kroppsvikt inte loggad (valfritt)');
    if (missing.length) {
      modal(`<h3>Missa inget</h3><ul class="miss">${missing.map(m => `<li>${esc(m)}</li>`).join('')}</ul>
        <p class="muted small">Ej loggade set räknas som 0 reps för huvudlyften (= missat). Extraövningar utan set räknas som överhoppade.</p>
        <button class="btn primary big" data-act="finish-ok">Avsluta ändå</button><button class="btn" data-act="modal-close">Tillbaka till passet</button>`);
    } else handlers['finish-ok']();
  },
  'finish-ok': () => {
    const w = data.active;
    for (const e of w.exercises) {
      if (e.skipped) continue;
      if (e.kind === 'acc' && e.sets.every(x => x.reps == null)) { e.skipped = true; continue; }
      for (const x of e.sets) if (x.reps == null) x.reps = 0;
    }
    w.finishedAt = new Date().toISOString();
    if (w.bodyweight != null) data.weights.push({ id: uid(), date: w.finishedAt, kg: w.bodyweight, source: 'pass' });
    data.workouts.push(w);
    // manuella överstyrningar är förbrukade
    for (const e of w.exercises) if (e.kind === 'main') delete data.manual[e.id];
    data.active = null; data.timer = null; cancelRest();
    saveNow().then(() => snapshot('Efter pass ' + w.type)); keepAwake(false);
    go('summary', w.id);
  },
  discard: () => modal(`<h3>Avbryta passet?</h3><p>Inget från det här passet sparas.</p><button class="btn danger big" data-act="discard-ok">Ja, avbryt</button><button class="btn" data-act="modal-close">Nej, fortsätt</button>`),
  'discard-ok': () => { data.active = null; data.timer = null; cancelRest(); saveNow(); keepAwake(false); go('today'); },
  open: el => go('edit', el.dataset.id),
  'edit-done': () => { saveNow(); toast('Sparat'); go('history'); },
  'delete-workout': () => modal(`<h3>Radera passet?</h3><p>Progressionen räknas om utan det.</p><button class="btn danger big" data-act="delete-ok">Radera</button><button class="btn" data-act="modal-close">Avbryt</button>`),
  'delete-ok': () => { data.workouts = data.workouts.filter(w => w.id !== param); saveNow(); go('history'); },
  month: el => { const m = ui.histMonth ? new Date(ui.histMonth) : new Date(); m.setDate(1); m.setMonth(m.getMonth() + +el.dataset.v); ui.histMonth = m.toISOString(); render(); },
  prog: el => { ui.progLift = el.dataset.v; render(); },
  check: el => {
    const a = JSON.parse(el.dataset.c);
    if (a.type === 'goto') go(a.view);
    else if (a.type === 'backup') exportData(false);
    else if (a.type === 'inc') { data.settings.lifts[a.lift].inc = a.inc; save(); toast(`${liftName(a.lift)}: ökar nu med ${fmtKg(a.inc)} kg`); render(); }
    else if (a.type === 'scheme') { data.settings.lifts[a.lift].scheme = a.scheme; save(); toast(`${liftName(a.lift)}: ${a.scheme}`); render(); }
    else if (a.type === 'reduce') {
      const st = computeState(data.settings, data.workouts, data.manual);
      const at = new Date().toISOString();
      for (const id of Object.keys(MAIN)) data.manual[id] = { weight: Math.max(data.settings.bar, roundTo(st[id].weight * (1 - a.pct / 100), 2.5)), at };
      save(); toast(`Vikterna sänkta ${a.pct} %`); render();
    }
  },
  'add-weight': () => {
    const kg = num(document.getElementById('w-kg').value);
    if (!kg || kg < 20 || kg > 400) return toast('Skriv in en rimlig vikt');
    const fat = num(document.getElementById('w-fat').value);
    const d = document.getElementById('w-date').value;
    data.weights.push({ id: uid(), date: d ? new Date(d).toISOString() : new Date().toISOString(), kg, fat: fat ?? null, source: 'manuell' });
    save(); toast('Vägning sparad'); render();
  },
  'del-weight': el => { data.weights = data.weights.filter(w => w.id !== el.dataset.id); save(); render(); },
  'add-measure': () => {
    const m = { id: uid(), date: new Date().toISOString() };
    let any = false;
    for (const k of ['waist', 'chest', 'arm', 'thigh']) { const v = num(document.getElementById('m-' + k).value); m[k] = v; if (v) any = true; }
    if (!any) return toast('Fyll i minst ett mått');
    data.measures.push(m); save(); toast('Mått sparade'); render();
  },
  'del-measure': el => { data.measures = data.measures.filter(m => m.id !== el.dataset.id); save(); render(); },
  'photo-sel': el => {
    const id = el.dataset.id;
    ui.compare = ui.compare.includes(id) ? ui.compare.filter(x => x !== id) : [...ui.compare, id].slice(-2);
    render();
  },
  'del-photo': async (el, ev) => {
    ev.stopPropagation();
    if (!confirm('Radera bilden?')) return;
    await deletePhoto(el.dataset.id);
    photos = photos.filter(p => p.id !== el.dataset.id);
    ui.compare = ui.compare.filter(x => x !== el.dataset.id);
    render();
  },
  day: el => { toggleDay(+el.dataset.v); save(); render(); },
  'scale-start': async () => {
    const s = data.settings;
    ui.scale = { status: 'Startar Bluetooth…', live: '…' };
    render();
    try {
      ui.scaleStop = await startScan({
        mac: s.scaleMac, bindkey: s.scaleKey.toLowerCase(),
        onStatus: msg => { if (!ui.scale) return; ui.scale.status = msg; const m = msg.match(/([\d,]+) kg/); if (m) ui.scale.live = m[1] + ' kg'; paintScale(); },
        onResult: r => {
          data.weights.push({ id: uid(), date: r.at, kg: r.kg, fat: null, heartRate: r.heartRate ?? null, impedance: r.impedanceLow ?? null, impedanceHigh: r.impedanceHigh ?? null, profile: r.profile, source: 'S400' });
          save();
          if (navigator.vibrate) navigator.vibrate(200);
          ui.scale = { live: fmtKg(r.kg) + ' kg', status: `✓ Sparad${r.heartRate ? ` · puls ${r.heartRate}` : ''}. Kliv av – eller väg nästa.` };
          render();
        },
      });
    } catch (e) { ui.scale = null; toast(e.message || 'Kunde inte starta Bluetooth'); render(); }
  },
  'health-connect': async () => { try { await healthConnect(); } catch { /* */ } await syncHealth(true); render(); },
  'health-sync': () => syncHealth(true),
  'health-settings': () => openHealthSettings(),
  'walk-start': async () => {
    const s = data.settings;
    try {
      await walkStart({ goal: s.stepGoal || 10000, every: s.stepEvery || 1000, voice: !!s.stepVoice, baseToday: walkStepsOn(data.walks) });
      ui.walk = { running: true, steps: 0, startedAt: Date.now() };
      toast('Promenad startad – stoppa telefonen i fickan');
      render();
    } catch (e) { toast(e.message || 'Kunde inte starta'); }
  },
  'walk-stop': async () => { await walkStop(); setTimeout(pollWalk, 600); toast('Promenad sparad'); },
  'tip-hide': () => { data.meta.tipHidden = dayKey(new Date()); save(); render(); },
  'scale-stop': () => { if (ui.scaleStop) ui.scaleStop(); ui.scaleStop = null; ui.scale = null; render(); },
  notif: async () => {
    if (isNative) { const ok = await notifPermission(); return toast(ok ? 'Notiser på' : 'Notiser nekade – ändra i Androids inställningar'); }
    if (!('Notification' in window)) return toast('Notiser stöds inte här');
    const r = await Notification.requestPermission();
    toast(r === 'granted' ? 'Notiser på' : 'Notiser nekade');
  },
  micro: el => { if (el.checked) data.settings.plates[0.5] = 2; else delete data.settings.plates[0.5]; save(); render(); },
  snaps: async () => {
    const list = await listSnapshots();
    const el = document.getElementById('snaps');
    if (!el) return;
    el.innerHTML = list.length ? `<table class="tbl">${list.map(x => `<tr><td>${new Date(x.at).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })}</td><td class="muted small">${esc(x.reason || '')}</td><td>${x.workouts} pass</td><td><button class="link" data-act="snap-restore" data-at="${x.at}">Återställ</button></td></tr>`).join('')}</table>` : '<p class="muted">Inga kopior än.</p>';
  },
  'snap-restore': el => modal(`<h3>Återställ kopia?</h3><p>Datan ersätts med kopian från ${new Date(el.dataset.at).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' })}. Nuvarande data sparas först som en egen kopia.</p><button class="btn primary big" data-act="snap-restore-ok" data-at="${el.dataset.at}">Återställ</button><button class="btn" data-act="modal-close">Avbryt</button>`),
  'snap-restore-ok': async el => {
    try {
      const d = await getSnapshot(el.dataset.at);
      if (!d) throw new Error('kopian saknas');
      await snapshot('Före återställning');
      data = migrate(d); data.active = null; data.timer = null;
      await saveNow(); toast('Kopia återställd'); go('today');
    } catch (e) { toast('Kunde inte återställa: ' + e.message); }
  },
  export: () => exportData(false),
  'export-photos': () => exportData(true),
  csv: () => { download(`jarnkoll-${dayKey(new Date())}.csv`, '﻿' + toCSV(data.workouts), 'text/csv'); },
  wipe: () => modal(`<h3>Radera all data?</h3><p>Alla pass, vägningar, mått och bilder raderas från telefonen. Det går inte att ångra. Gör en backup först!</p><button class="btn danger big" data-act="wipe-ok">Radera allt</button><button class="btn" data-act="modal-close">Avbryt</button>`),
  'wipe-ok': async () => { await clearAll(); data = blank(); photos = []; ui = { cues: {}, picker: null, histMonth: null, progLift: 'squat', compare: [], modal: null }; go('today'); },
};

function paintScale() {
  const a = document.getElementById('scale-live'), b = document.getElementById('scale-status');
  if (a && ui.scale) a.textContent = ui.scale.live || '…';
  if (b && ui.scale) b.textContent = ui.scale.status || '';
}

function toggleDay(d) {
  const s = data.settings;
  s.days = s.days.includes(d) ? s.days.filter(x => x !== d) : [...s.days, d].sort();
}

function download(name, content, type) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function exportData(withPhotos) {
  const out = { app: 'jarnkoll', exportedAt: new Date().toISOString(), data: { ...data, timer: null } };
  if (withPhotos) {
    out.photos = await Promise.all(photos.map(p => new Promise(res => {
      const r = new FileReader(); r.onload = () => res({ id: p.id, date: p.date, dataUrl: r.result }); r.readAsDataURL(p.blob);
    })));
  }
  download(`jarnkoll-backup-${dayKey(new Date())}.json`, JSON.stringify(out), 'application/json');
  data.meta.lastBackup = new Date().toISOString();
  save(); toast('Backup exporterad'); render();
}

async function importData(file) {
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'jarnkoll' || !j.data || !Array.isArray(j.data.workouts)) throw new Error('fel format');
    if (!confirm(`Ersätta all nuvarande data med backupen från ${new Date(j.exportedAt).toLocaleDateString('sv-SE')} (${j.data.workouts.length} pass)?`)) return;
    await snapshot('Före återställning');
    data = migrate(j.data);
    if (Array.isArray(j.photos)) {
      for (const p of j.photos) {
        const blob = await (await fetch(p.dataUrl)).blob();
        const ph = { id: p.id, date: p.date, blob };
        await putPhoto(ph);
      }
      photos = await allPhotos();
    }
    await saveNow(); toast('Backup återställd'); go('today');
  } catch (e) { toast('Kunde inte läsa filen: ' + e.message); }
}

function migrate(d) { return migrateData(d); }

// ---------------------------------------------------------------- events
document.addEventListener('click', ev => {
  const el = ev.target.closest('[data-act]');
  if (!el || el.tagName === 'INPUT' && el.type === 'checkbox' && el.dataset.act !== 'micro') return;
  if (el.dataset.act === 'micro') return; // hanteras i change
  const h = handlers[el.dataset.act];
  if (h) { ev.preventDefault(); h(el, ev); }
});

document.addEventListener('change', async ev => {
  const el = ev.target;
  const s = data.settings;
  if (el.id === 'photo-in' && el.files[0]) {
    const f = el.files[0];
    const blob = await shrink(f);
    const p = { id: uid(), date: new Date().toISOString(), blob };
    await putPhoto(p); photos.push(p); toast('Bild sparad'); render(); return;
  }
  if (el.id === 'import-in' && el.files[0]) return importData(el.files[0]);
  if (el.dataset.act === 'micro') return handlers.micro(el);
  if (el.dataset.wf) {
    const w = activeOrEdit();
    if (el.dataset.wf === 'bodyweight') w.bodyweight = num(el.value);
    else if (el.dataset.wf === 'badDay') { w.badDay = el.checked; render(); }
    else w.notes = el.value;
    return save();
  }
  if (el.dataset.next) {
    const v = num(el.value);
    if (v != null) { data.manual[el.dataset.next] = { weight: roundTo(v, 1.25), at: new Date().toISOString() }; toast(`${liftName(el.dataset.next)}: ${fmtKg(roundTo(v, 1.25))} kg nästa pass`); }
  } else if (el.dataset.scheme) s.lifts[el.dataset.scheme].scheme = el.value;
  else if (el.dataset.inc) s.lifts[el.dataset.inc].inc = +el.value;
  else if (el.dataset.set) s[el.dataset.set] = el.value.trim();
  else if (el.dataset.setn) { const v = num(el.value); if (v != null) s[el.dataset.setn] = v; }
  else if (el.dataset.setb) s[el.dataset.setb] = el.checked;
  else if (el.dataset.rest) { const v = num(el.value); if (v) s.rest[el.dataset.rest] = v; }
  else if (el.dataset.plate) { const v = num(el.value); if (v != null) s.plates[el.dataset.plate] = v; }
  else if (el.dataset.acc) {
    const key = el.dataset.acc === 'A' ? 'accA' : 'accB';
    const arr = [...s[key]]; arr[+el.dataset.slot] = el.value; s[key] = arr.filter(Boolean);
  } else return;
  save(); render();
});

document.addEventListener('input', ev => {
  const el = ev.target;
  if (el.dataset.wf === 'notes') { activeOrEdit().notes = el.value; save(); }
});

async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file);
    const max = 1400, sc = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas'); c.width = Math.round(bmp.width * sc); c.height = Math.round(bmp.height * sc);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  } catch { return file; }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && data) { syncHealth(); pollWalk(); refreshSteps(); }
  if (!document.hidden && data?.active) { keepAwake(true); updateTimer(); }
});

// ---------------------------------------------------------------- boot
async function boot() {
  const loaded = await loadData();
  try { data = loaded.data ? migrate(loaded.data) : blank(); }
  catch (e) { data = blank(); ui.saveError = 'Kunde inte läsa sparad data: ' + e.message; }
  if (loaded.source === 'reserv') ui.saveError = 'Läste data från nödkopian – databasen svarade inte. Exportera en backup.';
  photos = await allPhotos();
  if (data.active) view = 'workout';
  render();
  paintSaveBanner();
  if (data.meta.onboarded && (!data.meta.lastSnapshot || Date.now() - new Date(data.meta.lastSnapshot) > 864e5)) snapshot('Daglig');
  if (data.active) keepAwake(true);
  tick = setInterval(updateTimer, 250);
  syncHealth();
  if (isNative) { setInterval(pollWalk, 2000); pollWalk(); refreshSteps(); setInterval(refreshSteps, 5 * 60000); }
  if (!isNative && 'serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
}
boot();

// för tester
window.__jk = { get data() { return data; }, handlers, go };
