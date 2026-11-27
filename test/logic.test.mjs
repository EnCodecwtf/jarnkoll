import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const s = L.defaultSettings();
let t = new Date('2026-12-01T17:00:00');
const W = [];
function doWorkout(repsFor = () => 5, opts = {}) {
  const type = L.nextType(W);
  const w = L.buildWorkout(s, W, {}, type, t);
  for (const e of w.exercises) for (const x of e.sets) x.reps = e.kind === 'main' ? repsFor(e.id, x.target) : x.target;
  Object.assign(w, opts);
  t = new Date(t.getTime() + 2 * 864e5);
  w.finishedAt = t.toISOString();
  W.push(w);
  return w;
}

// A, B, A ... alternerar och vikter ökar
let w = doWorkout(); assert.equal(w.type, 'A'); assert.equal(w.exercises[0].weight, 20);
w = doWorkout(); assert.equal(w.type, 'B'); assert.equal(w.exercises[0].weight, 22.5); // knäböj ökade
assert.equal(w.exercises.find(e => e.id === 'deadlift').weight, 40);
assert.equal(w.exercises.find(e => e.id === 'deadlift').sets.length, 1);
w = doWorkout(); assert.equal(w.exercises[0].weight, 25);
let st = L.computeState(s, W);
assert.equal(st.deadlift.weight, 45); assert.equal(st.bench.weight, 25);
console.log('✓ linjär progression A/B');

// Missa knäböj 3 pass i rad -> deload 10 %
const before = st.squat.weight; // 27.5
for (let i = 0; i < 3; i++) doWorkout(id => id === 'squat' ? 3 : 5);
st = L.computeState(s, W);
assert.equal(st.squat.weight, L.roundTo(before * 0.9, 2.5));
assert.equal(st.squat.deloads, 1); assert.equal(st.squat.fails, 0);
console.log('✓ deload efter 3 missar:', before, '->', st.squat.weight);

// Dålig dag räknas inte
const sq = st.squat.weight;
doWorkout(id => id === 'squat' ? 2 : 5, { badDay: true });
doWorkout(id => id === 'squat' ? 2 : 5, { badDay: true });
doWorkout(id => id === 'squat' ? 2 : 5, { badDay: true });
st = L.computeState(s, W); assert.equal(st.squat.weight, sq); assert.equal(st.squat.fails, 0);
console.log('✓ dålig dag skyddar mot deload');

// manuell överstyrning
st = L.computeState(s, W, { bench: { weight: 50, at: new Date(t.getTime() + 1000).toISOString() } });
assert.equal(st.bench.weight, 50);
console.log('✓ manuell vikt');

// uppvärmning och skivor
assert.deepEqual(L.warmups(20, 20, 'squat'), []);
const wu = L.warmups(60, 20, 'squat');
assert.deepEqual(wu.map(x => x.weight), [20, 20, 25, 35, 47.5]);
assert.ok(L.warmups(100, 20, 'deadlift').every(x => x.weight < 100));
assert.deepEqual(L.platesPerSide(62.5, 20, s.plates).plates, [20, 1.25]);
assert.deepEqual(L.platesPerSide(100, 20, s.plates).plates, [25, 15]);
assert.equal(L.platesPerSide(61, 20, s.plates).exact, false);
console.log('✓ uppvärmning + skivor', JSON.stringify(wu));

// tillbehör dubbel progression
const a = L.accState(W, 'latpull');
assert.equal(a.suggestUp, true); assert.equal(a.weight, a.lastWeight + 2.5);
console.log('✓ tillbehör ökar vid toppen av intervallet');

// viktrend + takt
const weights = [];
for (let i = 0; i < 30; i++) weights.push({ date: new Date(2026, 10, 1 + i, 7).toISOString(), kg: 80 + i * 0.05 + (i % 2 ? 0.6 : -0.6) });
const tr = L.trend(L.dailyWeights(weights));
assert.ok(Math.abs(tr.at(-1).value - (80 + 26 * 0.05)) < 0.2);
const rate = L.weeklyRate(tr, new Date(2026, 10, 30, 12));
assert.ok(rate > 0.3 && rate < 0.6, 'rate ' + rate);
console.log('✓ 7-dagars trend', tr.at(-1).value.toFixed(2), 'takt %/v', rate.toFixed(2));

// checks: backup + tid ledig
const cs = L.checks({ settings: s, workouts: W, manual: {}, weights: [], measures: [], photos: [], meta: {}, now: new Date(t.getTime() + 20 * 864e5) });
const ids = cs.map(c => c.id);
assert.ok(ids.includes('timeoff') && ids.includes('backup') && ids.includes('weigh') && ids.includes('measure'));
console.log('✓ koll-listan:', ids.join(', '));

// CSV
const csv = L.toCSV(W); assert.ok(csv.split('\n').length > 50 && csv.includes('Knäböj'));
console.log('✓ CSV', csv.split('\n').length, 'rader');

// Byte av upplägg nollställer sänkningsräkningen
{
  const s2 = L.defaultSettings();
  const W2 = []; let t2 = new Date('2027-01-01T17:00:00');
  const run = (fail) => { const w = L.buildWorkout(s2, W2, {}, L.nextType(W2), t2); for (const e of w.exercises) for (const x of e.sets) x.reps = (e.id === 'squat' && fail) ? 2 : x.target; t2 = new Date(t2.getTime() + 2 * 864e5); w.finishedAt = t2.toISOString(); W2.push(w); };
  for (let i = 0; i < 6; i++) run(true); // två sänkningar på 5x5
  assert.equal(L.computeState(s2, W2).squat.deloads, 2);
  s2.lifts.squat.scheme = '3x5';
  for (let i = 0; i < 3; i++) run(true); // en sänkning på 3x5
  const st2 = L.computeState(s2, W2).squat;
  assert.equal(st2.deloads, 1, 'räknas om från noll efter byte');
  const ids2 = L.checks({ settings: s2, workouts: W2, manual: {}, weights: [], measures: [], photos: [], meta: {}, now: t2 }).map(c => c.id);
  assert.ok(!ids2.includes('scheme3-squat'), 'föreslår inte 3x3 efter bara en sänkning på 3x5');
  console.log('✓ byte av upplägg nollställer sänkningar');
}

// Stagnation kräver minst 2 missar i rad på minst 2 lyft
{
  const s3 = L.defaultSettings();
  const W3 = []; let t3 = new Date('2027-02-01T17:00:00');
  const run = (fail) => { const w = L.buildWorkout(s3, W3, {}, 'A', t3); for (const e of w.exercises) for (const x of e.sets) x.reps = (fail.includes(e.id)) ? 3 : x.target; t3 = new Date(t3.getTime() + 2 * 864e5); w.finishedAt = t3.toISOString(); W3.push(w); };
  run(['squat', 'bench']);
  let ids = L.checks({ settings: s3, workouts: W3, manual: {}, weights: [], measures: [], photos: [], meta: {}, now: t3 }).map(c => c.id);
  assert.ok(!ids.includes('stall'), 'en miss är inte stagnation');
  run(['squat', 'bench']);
  ids = L.checks({ settings: s3, workouts: W3, manual: {}, weights: [], measures: [], photos: [], meta: {}, now: t3 }).map(c => c.id);
  assert.ok(ids.includes('stall'), 'två missar i rad på två lyft är stagnation');
  console.log('✓ stagnation kräver 2 missar i rad');
}

// Migrering av gammal data (v1 utan promenader, ofullständiga inställningar)
{
  const old = { version: 1, settings: { bar: 15, lifts: { squat: { scheme: '3x5' } } }, workouts: W.slice(0, 2), weights: [{ date: '2026-11-27', kg: 80 }], measures: [], manual: {}, meta: { onboarded: true } };
  const m = L.migrateData(old);
  assert.equal(m.version, L.DATA_VERSION);
  assert.deepEqual(m.walks, []);
  assert.equal(m.settings.bar, 15);
  assert.equal(m.settings.lifts.squat.scheme, '3x5');
  assert.equal(m.settings.lifts.squat.inc, 2.5, 'saknade fält fylls i');
  assert.equal(m.settings.stepGoal, 10000);
  assert.equal(m.workouts.length, 2);
  assert.equal(m.meta.onboarded, true);
  assert.throws(() => L.migrateData({ version: 99, workouts: [] }), /nyare version/);
  assert.throws(() => L.migrateData({ foo: 1 }), /Okänt/);
  // migrering ändrar inte originalet
  assert.equal(old.walks, undefined);
  console.log('✓ migrering v1 -> v' + L.DATA_VERSION);
}
