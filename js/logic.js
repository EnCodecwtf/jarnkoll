// Järnkoll – ren logik utan DOM. Allt här kan testas i Node.

export const MAIN = {
  squat:    { name: 'Knäböj',         start: 20, inc: 2.5, cues: ['Fötterna axelbrett, tårna lätt utåt', 'Bryt i höft och knä samtidigt, knäna följer tårna', 'Ner tills höftvecket är under knäts överkant, upp med rak rygg'] },
  bench:    { name: 'Bänkpress',      start: 20, inc: 2.5, cues: ['Skulderbladen ihop och ner, fötterna i golvet', 'Sänk stången kontrollerat till nedre bröstet', 'Pressa upp och lätt bakåt mot axlarna'] },
  row:      { name: 'Skivstångsrodd', start: 30, inc: 2.5, cues: ['Böj fram med rak rygg, ca 45° (eller rodd med stöd)', 'Dra stången mot nedre bröstet/naveln', 'Armbågarna bakåt, ingen gungning med ryggen'] },
  ohp:      { name: 'Militärpress',   start: 20, inc: 2.5, cues: ['Spänn rumpa och mage, stå stadigt', 'Pressa rakt upp, flytta huvudet bakåt så stången passerar', 'Lås ut över huvudet med stången över mittfoten'] },
  deadlift: { name: 'Marklyft',       start: 40, inc: 5,   cues: ['Stången över mittfoten, smalbenen nära', 'Rak rygg, bröstet upp, spänn innan du lyfter', 'Tryck ifrån med benen, stången nära kroppen hela vägen'] },
};

export const ACC = {
  latpull:  { name: 'Latsdrag',             min: 8,  max: 12, inc: 2.5, start: 25, cues: ['Dra stången mot övre bröstet', 'Armbågarna ner och bak', 'Kontrollerat upp'] },
  chins:    { name: 'Chins',                min: 5,  max: 10, inc: 2.5, start: 0, bodyweight: true, cues: ['Underhandsgrepp, axelbrett', 'Hakan över stången', 'Hela vägen ner varje rep'] },
  dips:     { name: 'Dips',                 min: 6,  max: 12, inc: 2.5, start: 0, bodyweight: true, cues: ['Lätt framåtlutad', 'Ner tills överarmen är parallell', 'Lås ut upptill'] },
  pushups:  { name: 'Armhävningar',         min: 8,  max: 15, inc: 0,   start: 0, bodyweight: true, cues: ['Kroppen rak som en planka', 'Bröstet nästan i golvet', 'Armbågarna ca 45° från kroppen'] },
  plank:    { name: 'Planka (sekunder)',    min: 30, max: 60, inc: 0,   start: 0, bodyweight: true, timed: true, cues: ['Underarmarna under axlarna', 'Spänn rumpa och mage', 'Andas lugnt'] },
  legraise: { name: 'Hängande benlyft',     min: 6,  max: 12, inc: 0,   start: 0, bodyweight: true, cues: ['Häng stilla utan gung', 'Lyft knäna/benen mot bröstet', 'Långsamt ner'] },
  curl:     { name: 'Bicepscurl',           min: 8,  max: 12, inc: 1.25, start: 15, cues: ['Armbågarna still mot sidorna', 'Ingen gungning', 'Långsamt ner'] },
  facepull: { name: 'Face pulls',           min: 12, max: 15, inc: 2.5, start: 10, cues: ['Dra repet mot ansiktet', 'Armbågarna högt', 'Kläm ihop skulderbladen'] },
};

export const SCHEMES = {
  '5x5': { sets: 5, reps: 5 },
  '3x5': { sets: 3, reps: 5 },
  '1x5': { sets: 1, reps: 5 },
  '3x3': { sets: 3, reps: 3 },
  '1x3': { sets: 1, reps: 3 },
};

export const DAY_NAMES = ['söndag', 'måndag', 'tisdag', 'onsdag', 'torsdag', 'fredag', 'lördag'];

export function defaultSettings() {
  return {
    bar: 20,
    // antal PAR av skivor som finns på gymmet
    plates: { 25: 4, 20: 4, 15: 2, 10: 2, 5: 2, 2.5: 2, 1.25: 2 },
    rest: { easy: 90, hard: 180, fail: 300 },
    accRest: 90,
    days: [1, 3, 5],
    goal: 'strength', // strength | gain | lose
    accessories: true,
    accA: ['latpull', 'plank'],
    accB: ['dips', 'legraise'],
    rowVariant: 'pendlay', // pendlay | supported
    lifts: {
      squat:    { scheme: '5x5', inc: 2.5, start: 20 },
      bench:    { scheme: '5x5', inc: 2.5, start: 20 },
      row:      { scheme: '5x5', inc: 2.5, start: 30 },
      ohp:      { scheme: '5x5', inc: 2.5, start: 20 },
      deadlift: { scheme: '1x5', inc: 5,   start: 40 },
    },
    deloadAfter: 3,
    deloadPct: 10,
    sound: true,
    vibrate: true,
    showBodyComp: true,
    showBodyNumbers: true,
    foodHints: true,
    height: null,
    scaleMac: '',
    scaleKey: '',
    scaleAuto: true,
    stepGoal: 10000,
    stepEvery: 1000,
    stepVoice: true,
  };
}

export const WORKOUTS = { A: ['squat', 'bench', 'row'], B: ['squat', 'ohp', 'deadlift'] };

export function roundTo(x, step = 2.5) {
  return Math.round((x + 1e-9) / step) * step;
}

export function fmtKg(x) {
  if (x == null || isNaN(x)) return '–';
  const r = Math.round(x * 100) / 100;
  return String(r).replace('.', ',');
}

export function e1rm(weight, reps) {
  if (!weight || !reps) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

export function finished(workouts) {
  return workouts.filter(w => w.finishedAt).sort((a, b) => new Date(a.finishedAt) - new Date(b.finishedAt));
}

export function nextType(workouts) {
  const f = finished(workouts);
  if (!f.length) return 'A';
  return f[f.length - 1].type === 'A' ? 'B' : 'A';
}

export function entrySuccess(entry) {
  return entry.sets.length > 0 && entry.sets.every(s => s.reps != null && s.reps >= s.target);
}

// Räkna fram nuvarande läge för varje huvudlyft genom att spela upp historiken.
export function computeState(settings, workouts, manual = {}) {
  const state = {};
  for (const id of Object.keys(MAIN)) {
    const ls = settings.lifts[id];
    state[id] = { weight: ls.start, fails: 0, deloads: 0, lastDeloadAt: null, sessions: 0, lastAt: null, lastSuccess: null, best: 0, bestE1rm: 0, scheme: null };
  }
  for (const w of finished(workouts)) {
    for (const e of w.exercises) {
      if (e.kind !== 'main' || e.skipped) continue;
      const st = state[e.id];
      if (!st) continue;
      // vikten i passet är facit; manuella ändringar före passet påverkar inte
      const inc = settings.lifts[e.id].inc;
      // nytt upplägg (t.ex. 5x5 -> 3x5): börja räkna missar och sänkningar från noll
      const scheme = `${e.sets.length}x${e.sets[0]?.target ?? 5}`;
      if (st.scheme && st.scheme !== scheme) { st.deloads = 0; st.fails = 0; }
      st.scheme = scheme;
      const ok = entrySuccess(e);
      st.sessions++;
      st.lastAt = w.finishedAt;
      st.lastSuccess = ok;
      const doneReps = e.sets.filter(s => s.reps > 0);
      for (const s of doneReps) {
        if (e.weight > st.best) st.best = e.weight;
        st.bestE1rm = Math.max(st.bestE1rm, e1rm(e.weight, s.reps));
      }
      if (ok) {
        st.weight = e.weight + inc;
        st.fails = 0;
      } else if (w.badDay) {
        st.weight = e.weight;
      } else {
        st.fails++;
        if (st.fails >= settings.deloadAfter) {
          st.weight = Math.max(settings.bar, roundTo(e.weight * (1 - settings.deloadPct / 100), 2.5));
          st.fails = 0;
          st.deloads++;
          st.lastDeloadAt = w.finishedAt;
          st.justDeloaded = w.id;
        } else {
          st.weight = e.weight;
        }
      }
    }
  }
  // manuella överstyrningar efter senaste passet för lyftet
  for (const [id, m] of Object.entries(manual)) {
    const st = state[id];
    if (!st || !m) continue;
    if (!st.lastAt || new Date(m.at) > new Date(st.lastAt)) st.weight = m.weight;
  }
  return state;
}

// Tillbehör: dubbel progression. Klarade alla set övre gränsen -> öka vikten.
export function accState(workouts, id) {
  const def = ACC[id];
  let res = { weight: def.start, lastReps: null, suggestUp: false, lastAt: null };
  for (const w of finished(workouts)) {
    const e = w.exercises.find(x => x.kind === 'acc' && x.id === id && !x.skipped);
    if (!e) continue;
    const done = e.sets.filter(s => s.reps != null);
    if (!done.length) continue;
    const allTop = e.sets.every(s => s.reps != null && s.reps >= def.max);
    res = {
      weight: allTop && def.inc ? e.weight + def.inc : e.weight,
      lastReps: e.sets.map(s => s.reps),
      suggestUp: allTop,
      lastAt: w.finishedAt,
      lastWeight: e.weight,
    };
  }
  return res;
}

export function liftSets(settings, id) {
  const sch = SCHEMES[settings.lifts[id].scheme] || SCHEMES['5x5'];
  return Array.from({ length: sch.sets }, () => ({ target: sch.reps, reps: null }));
}

export function buildWorkout(settings, workouts, manual, type, now = new Date()) {
  const state = computeState(settings, workouts, manual);
  const exercises = WORKOUTS[type].map(id => ({
    kind: 'main', id, weight: state[id].weight, sets: liftSets(settings, id), warmups: [], feel: null, skipped: false,
  }));
  for (const e of exercises) e.warmups = warmups(e.weight, settings.bar, e.id).map(w => ({ ...w, done: false }));
  if (settings.accessories) {
    for (const id of (type === 'A' ? settings.accA : settings.accB)) {
      const def = ACC[id];
      if (!def) continue;
      const a = accState(workouts, id);
      exercises.push({ kind: 'acc', id, weight: a.weight, sets: Array.from({ length: 3 }, () => ({ target: def.max, min: def.min, reps: null })), feel: null, skipped: false });
    }
  }
  return {
    id: uid(), type, startedAt: now.toISOString(), finishedAt: null, bodyweight: null, notes: '', badDay: false, exercises,
  };
}

// Uppvärmning: 2x5 tom stång, sedan stegring 40/60/80 %.
export function warmups(work, bar, id) {
  if (!work || work <= bar) return [];
  const out = [];
  const fromFloor = id === 'deadlift' || id === 'row';
  if (!fromFloor) out.push({ weight: bar, reps: 5 }, { weight: bar, reps: 5 });
  const steps = fromFloor ? [[0.5, 5], [0.7, 3], [0.85, 2]] : [[0.4, 5], [0.6, 3], [0.8, 2]];
  let last = fromFloor ? 0 : bar;
  for (const [pct, reps] of steps) {
    let w = roundTo(work * pct, 2.5);
    if (w < bar) w = bar;
    if (w > last && w < work) { out.push({ weight: w, reps }); last = w; }
  }
  if (fromFloor && !out.length) out.push({ weight: bar, reps: 5 });
  return out;
}

// Skivor per sida, girigt med hänsyn till hur många par som finns.
export function platesPerSide(total, bar, platePairs) {
  let side = (total - bar) / 2;
  if (side <= 0) return { plates: [], rest: 0, exact: total === bar };
  const sizes = Object.keys(platePairs).map(Number).sort((a, b) => b - a);
  const plates = [];
  for (const s of sizes) {
    let n = platePairs[s] || 0;
    while (n > 0 && side >= s - 1e-9) { plates.push(s); side -= s; n--; }
  }
  side = Math.round(side * 1000) / 1000;
  return { plates, rest: side, exact: side === 0 };
}

export function restFor(settings, set, kind = 'main') {
  if (kind === 'acc') return settings.accRest;
  if (set.reps == null) return 0;
  if (set.reps < set.target) return settings.rest.fail;
  return settings.rest.easy;
}

export function volume(w) {
  let v = 0;
  for (const e of w.exercises) {
    if (e.skipped) continue;
    for (const s of e.sets) if (s.reps) v += (e.weight || 0) * (ACC[e.id]?.timed ? 0 : s.reps);
  }
  return v;
}

// --- Kroppsdata ---------------------------------------------------------

export function dayKey(d) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

// En mätning per dag (dagens första före kl 10, annars första) -> 7-dagars rullande snitt.
export function dailyWeights(entries) {
  const byDay = new Map();
  const sorted = [...entries].filter(e => e.kg).sort((a, b) => new Date(a.date) - new Date(b.date));
  for (const e of sorted) {
    const k = dayKey(e.date);
    const cur = byDay.get(k);
    const morning = new Date(e.date).getHours() < 10;
    if (!cur || (morning && !cur.morning)) byDay.set(k, { day: k, kg: e.kg, fat: e.fat ?? null, morning, date: e.date });
  }
  return [...byDay.values()].sort((a, b) => a.day.localeCompare(b.day));
}

export function trend(daily, key = 'kg', windowDays = 7) {
  const out = [];
  for (let i = 0; i < daily.length; i++) {
    const t = new Date(daily[i].day).getTime();
    const win = daily.filter(d => d[key] != null && t - new Date(d.day).getTime() < windowDays * 864e5 && new Date(d.day).getTime() <= t);
    if (!win.length) continue;
    out.push({ day: daily[i].day, value: win.reduce((s, d) => s + d[key], 0) / win.length, raw: daily[i][key] });
  }
  return out;
}

export function trendAt(tr, day) {
  let best = null;
  for (const p of tr) if (p.day <= day) best = p;
  return best;
}

// Förändring i % per vecka över de senaste `weeks` veckorna.
export function weeklyRate(tr, now = new Date(), weeks = 3) {
  if (tr.length < 2) return null;
  const end = trendAt(tr, dayKey(now));
  const startDay = dayKey(new Date(now.getTime() - weeks * 7 * 864e5));
  const start = trendAt(tr, startDay);
  if (!end || !start || start.day === end.day) return null;
  const span = (new Date(end.day) - new Date(start.day)) / (7 * 864e5);
  if (span < weeks * 0.7) return null;
  return ((end.value - start.value) / start.value) * 100 / span;
}

// --- Koll: saker man inte ska missa ------------------------------------

export function checks({ settings, workouts, manual, weights, measures, photos, meta, now = new Date() }) {
  const out = [];
  const f = finished(workouts);
  const state = computeState(settings, workouts, manual);
  const last = f[f.length - 1];
  const daysSince = last ? Math.floor((now - new Date(last.finishedAt)) / 864e5) : null;

  if (last && daysSince >= 14) {
    out.push({ id: 'timeoff', level: 'warn', title: `${daysSince} dagar sedan senaste passet`,
      text: daysSince >= 28 ? 'Välkommen tillbaka! Efter så lång tid är det klokt att sänka vikterna ca 20 % och bygga upp igen.' : 'Välkommen tillbaka! Sänk gärna vikterna ca 10 % första passet.',
      action: { type: 'reduce', pct: daysSince >= 28 ? 20 : 10, label: `Sänk alla vikter ${daysSince >= 28 ? 20 : 10} %` } });
  }

  for (const id of Object.keys(MAIN)) {
    const st = state[id];
    if (st.fails === settings.deloadAfter - 1 && st.fails > 0) {
      out.push({ id: 'fail-' + id, level: 'info', title: `${MAIN[id].name}: ${st.fails} missade pass i rad`,
        text: `Klarar du inte ${fmtKg(st.weight)} kg nästa gång sänks vikten ${settings.deloadPct} %. Det är helt normalt – sov och ät ordentligt inför passet.` });
    }
    if (st.deloads >= 2 && settings.lifts[id].scheme === '5x5') {
      out.push({ id: 'scheme-' + id, level: 'info', title: `${MAIN[id].name}: dags att byta till 3x5?`,
        text: `Du har sänkt vikten ${st.deloads} gånger. Färre set per pass låter dig fortsätta öka.`,
        action: { type: 'scheme', lift: id, scheme: '3x5', label: 'Byt till 3x5' } });
    } else if (st.deloads >= 3 && settings.lifts[id].scheme === '3x5') {
      out.push({ id: 'scheme3-' + id, level: 'info', title: `${MAIN[id].name}: prova 3x3?`,
        text: 'Linjär progression börjar ta slut. Byt till 3x3 eller till mindre ökningar (1,25 kg).',
        action: { type: 'scheme', lift: id, scheme: '3x3', label: 'Byt till 3x3' } });
    }
  }

  // Stagnation + vikt: frågande, aldrig dömande.
  const stalled = Object.keys(MAIN).filter(id => state[id].fails >= 2 || (state[id].lastDeloadAt && now - new Date(state[id].lastDeloadAt) < 21 * 864e5));
  if (stalled.length >= 2) {
    const tr = trend(dailyWeights(weights));
    const rate = weeklyRate(tr, now, 3);
    let text = 'Lyften har stått still några pass. Vanligaste orsakerna är sömn, mat och stress. Hur har det sett ut?';
    if (settings.foodHints && settings.goal !== 'lose' && rate != null && rate < 0.1) {
      text += ' Vikten har legat stabil de senaste veckorna – lite mer mat (särskilt protein, ca 1,6 g per kg kroppsvikt) brukar hjälpa.';
    }
    out.push({ id: 'stall', level: 'info', title: 'Flera lyft står still', text });
  }

  // Kropp
  const lastW = weights.length ? weights.reduce((a, b) => new Date(a.date) > new Date(b.date) ? a : b) : null;
  if (!lastW || now - new Date(lastW.date) > 7 * 864e5) {
    out.push({ id: 'weigh', level: 'soft', title: 'Ingen vägning senaste veckan', text: 'Väg dig gärna på morgonen, efter toaletten och före frukost. Trenden är det som räknas.', action: { type: 'goto', view: 'body', label: 'Väg in' } });
  }
  const lastM = measures.length ? measures.reduce((a, b) => new Date(a.date) > new Date(b.date) ? a : b) : null;
  if (f.length >= 1 && (!lastM || now - new Date(lastM.date) > 28 * 864e5)) {
    out.push({ id: 'measure', level: 'soft', title: 'Dags för måttband', text: 'Mät midja, överarm, lår och bröst var 4:e vecka – det bästa måttet på muskler bredvid styrkan.', action: { type: 'goto', view: 'body', label: 'Mät' } });
  }
  const lastP = photos.length ? photos.reduce((a, b) => new Date(a.date) > new Date(b.date) ? a : b) : null;
  if (f.length >= 1 && (!lastP || now - new Date(lastP.date) > 28 * 864e5)) {
    out.push({ id: 'photo', level: 'soft', title: 'Dags för progressbild', text: 'Samma ljus, samma tre vinklar. Bilderna sparas bara på din telefon.', action: { type: 'goto', view: 'body', label: 'Ta bild' } });
  }
  if (f.length >= 3 && (!meta.lastBackup || now - new Date(meta.lastBackup) > 14 * 864e5)) {
    out.push({ id: 'backup', level: 'warn', title: 'Säkerhetskopiera din data', text: 'All data finns bara på den här telefonen. Exportera en backup så du aldrig tappar din historik.', action: { type: 'backup', label: 'Exportera nu' } });
  }
  return out;
}

// Nästa planerade träningsdag (idag räknas om inget pass gjorts idag).
export function nextDay(settings, workouts, now = new Date()) {
  const f = finished(workouts);
  const doneToday = f.some(w => dayKey(w.finishedAt) === dayKey(now));
  for (let i = doneToday ? 1 : 0; i < 8; i++) {
    const d = new Date(now.getTime() + i * 864e5);
    if (settings.days.includes(d.getDay())) return { date: d, offset: i };
  }
  return null;
}

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

// --- CSV ----------------------------------------------------------------
export function toCSV(workouts) {
  const rows = [['datum', 'pass', 'övning', 'typ', 'vikt_kg', 'set', 'mål_reps', 'reps', 'känsla', 'kroppsvikt', 'dålig_dag', 'anteckning']];
  for (const w of finished(workouts)) {
    for (const e of w.exercises) {
      const name = (MAIN[e.id] || ACC[e.id] || { name: e.id }).name;
      e.sets.forEach((s, i) => rows.push([dayKey(w.finishedAt), w.type, name, e.kind, e.weight, i + 1, s.target, e.skipped ? 'hoppade' : (s.reps ?? ''), e.feel || '', w.bodyweight ?? '', w.badDay ? 'ja' : '', (w.notes || '').replace(/\n/g, ' ')]));
    }
  }
  return rows.map(r => r.map(c => {
    const s = String(c);
    return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(',')).join('\n');
}

// --- Steg ---------------------------------------------------------------
export function walkStepsOn(walks, day = dayKey(new Date())) {
  return walks.filter(w => dayKey(w.start) === day).reduce((a, w) => a + (w.steps || 0), 0);
}

// --- Datamigrering --------------------------------------------------------
// Varje gång datans form ändras: höj DATA_VERSION och lägg till ett steg nedan.
export const DATA_VERSION = 2;

export function blankData() {
  return {
    version: DATA_VERSION, settings: defaultSettings(), workouts: [], weights: [], measures: [], walks: [], manual: {}, active: null, timer: null,
    meta: { onboarded: false, lastBackup: null, created: new Date().toISOString(), savedAt: null },
  };
}

export function migrateData(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.workouts)) throw new Error('Okänt dataformat');
  const d = JSON.parse(JSON.stringify(input));
  let v = Number(d.version) || 1;
  if (v > DATA_VERSION) throw new Error('Datan kommer från en nyare version av Järnkoll – uppdatera appen först.');
  // v1 -> v2: promenader och sparad-tidsstämpel
  if (v < 2) { d.walks = Array.isArray(d.walks) ? d.walks : []; v = 2; }
  // Fyll på nya inställningar med standardvärden utan att röra befintliga
  const b = blankData();
  const out = { ...b, ...d, settings: { ...b.settings, ...(d.settings || {}) }, meta: { ...b.meta, ...(d.meta || {}) } };
  out.settings.lifts = { ...b.settings.lifts, ...(d.settings?.lifts || {}) };
  for (const id of Object.keys(b.settings.lifts)) out.settings.lifts[id] = { ...b.settings.lifts[id], ...out.settings.lifts[id] };
  out.settings.rest = { ...b.settings.rest, ...(d.settings?.rest || {}) };
  for (const k of ['workouts', 'weights', 'measures', 'walks']) if (!Array.isArray(out[k])) out[k] = [];
  out.version = DATA_VERSION;
  return out;
}
