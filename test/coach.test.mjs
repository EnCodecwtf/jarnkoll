import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as C from '../js/coach.js';

const S = () => L.defaultSettings();
function make(settings, n, { fail = [], feel = null, start = '2027-03-01T17:00:00', gapDays = 2, badDay = false } = {}) {
  const W = []; let t = new Date(start);
  for (let i = 0; i < n; i++) {
    const w = L.buildWorkout(settings, W, {}, L.nextType(W), t);
    for (const e of w.exercises) { for (const x of e.sets) x.reps = fail.includes(e.id) ? 3 : x.target; if (feel) e.feel = feel; }
    w.badDay = badDay;
    t = new Date(t.getTime() + gapDays * 864e5); w.finishedAt = t.toISOString(); W.push(w);
  }
  return { W, t };
}
const ctx = (settings, W, now, extra = {}) => ({ settings, workouts: W, manual: {}, weights: [], walks: [], now, ...extra });
const BANNED = /missade|misslyck|slarv|du lovade|tappade|streak/i;

// Första gången
{ const s = S(); const c = C.coachToday(ctx(s, [], new Date('2027-03-01T08:00:00')));
  assert.equal(c.mood, 'start'); console.log('✓ välkomnar nybörjaren:', c.title); }

// Passdag: peppar med fokus
{ const s = S(); const { W, t } = make(s, 2);
  const monday = new Date(t); while (!s.days.includes(monday.getDay()) || L.dayKey(monday) === L.dayKey(t)) monday.setDate(monday.getDate() + 1); monday.setHours(7);
  const c = C.coachToday(ctx(s, W, monday));
  assert.equal(c.mood, 'pep'); assert.match(c.text, /Fokus/); console.log('✓ passdag:', c.title, '|', c.text); }

// Uppehåll: nämner aldrig antal dagar, föreslår omstart
{ const s = S(); const { W, t } = make(s, 6);
  const c = C.coachToday(ctx(s, W, new Date(t.getTime() + 20 * 864e5)));
  assert.equal(c.mood, 'welcome'); assert.equal(c.action.type, 'reduce'); assert.equal(c.action.pct, 15);
  assert.doesNotMatch(c.text + c.title, /\d+ dagar/); console.log('✓ omstart efter 20 d:', c.action.label);
  const c2 = C.coachToday(ctx(s, W, new Date(t.getTime() + 50 * 864e5)));
  assert.equal(c2.action.pct, 45); console.log('✓ omstart efter 50 d:', c2.action.label); }

// Stagnation + stillastående vikt -> energi
{ const s = S(); const { W, t } = make(s, 2, { fail: ['bench', 'squat'] });
  const weights = Array.from({ length: 30 }, (_, i) => ({ date: new Date(t.getTime() - (29 - i) * 864e5).toISOString(), kg: 80 }));
  const d = C.diagnose('squat', ctx(s, W, t, { weights }));
  assert.equal(d.cause, 'Energi'); console.log('✓ diagnos energi:', d.text); }

// Max-känsla + miss -> mindre steg
{ const s = S(); const { W, t } = make(s, 3, { feel: 'max' });
  const extra = make(s, 0); void extra;
  const w = L.buildWorkout(s, W, {}, L.nextType(W), t); for (const e of w.exercises) { for (const x of e.sets) x.reps = e.id === 'squat' ? 4 : x.target; e.feel = 'max'; }
  w.finishedAt = new Date(t.getTime() + 2 * 864e5).toISOString(); W.push(w);
  const d = C.diagnose('squat', ctx(s, W, new Date(w.finishedAt)));
  assert.equal(d.cause, 'För snabb ökning'); assert.equal(d.action.inc, 1.25); console.log('✓ diagnos max-känsla:', d.action.label); }

// Ojämn rytm
{ const s = S(); const { W, t } = make(s, 4, { fail: ['squat'], gapDays: 6 });
  const d = C.diagnose('squat', ctx(s, W, t)); assert.equal(d.cause, 'Ojämn rytm'); console.log('✓ diagnos rytm'); }

// Milstolpar: första pass, 12 pass, kroppsvikt
{ const s = S(); s.lifts.squat.start = 75; const { W } = make(s, 12);
  const ms = C.milestones(W, 77.5, s).map(m => m.id);
  assert.ok(ms.includes('pass1') && ms.includes('pass12') && ms.includes('squat-bw1') && ms.includes('plates20'));
  console.log('✓ milstolpar:', ms.join(', ')); }

// Efter set: rekord och miss utan skam
{ const e = { kind: 'main', id: 'bench', weight: 50, sets: Array.from({ length: 5 }, () => ({ target: 5, reps: 5 })) };
  const m = C.coachAfterSet(e, 4, 47.5, 52.5); assert.match(m, /50 kg|Rekord/); console.log('✓ rekordrepliken:', m);
  const f = { kind: 'main', id: 'bench', weight: 50, sets: [{ target: 5, reps: 3 }] };
  const m2 = C.coachAfterSet(f, 0, 50, 52.5); assert.doesNotMatch(m2, BANNED); console.log('✓ miss-repliken:', m2); }

// Skyddsräcken: inga förbjudna ord i någon text
{ const all = [...C.TIPS.map(t => t[1]), ...Object.values(C.FOCUS).flat()];
  const s = S();
  for (const scen of [make(s, 4, { fail: ['squat', 'bench'] }), make(s, 4, { badDay: true, fail: ['squat'] }), make(s, 6, { fail: ['squat'], gapDays: 6 })]) {
    for (const id of Object.keys(L.MAIN)) { const d = C.diagnose(id, ctx(s, scen.W, scen.t)); if (d) all.push(d.text); }
    const c = C.coachToday(ctx(s, scen.W, scen.t)); all.push(c.title, c.text);
    all.push(C.coachSummary(scen.W.at(-1), scen.W, s, {}, []));
  }
  const bad = all.filter(x => BANNED.test(x));
  assert.deepEqual(bad, [], 'förbjudna ord: ' + bad.join(' | '));
  console.log('✓ skyddsräcken:', all.length, 'texter utan skamord'); }

// Tips om dagen roterar
{ const a = C.tipOfDay(new Date('2027-01-01T12:00')), b = C.tipOfDay(new Date('2027-01-02T12:00')); assert.notEqual(a.text, b.text); console.log('✓ dagens tips:', a.cat, '→', b.cat); }
