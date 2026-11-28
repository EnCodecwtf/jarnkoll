// Coachen – regelbaserad, lokal. Peppar, följer, guidar och vägleder utifrån
// data appen redan har. Inga servrar, ingen AI-tjänst.
//
// Skyddsräcken (från teamets genomgång):
//  - aldrig skam, aldrig "du missade", aldrig streaks som kan brytas
//  - kroppsvikt är aldrig huvudsak; inga kalorisiffror; inga löften om kg muskler
//  - ett budskap i taget, högst en åtgärd
//  - efter uppehåll: välkomna, sänk ribban, aldrig räkna upp vad som missats
import {
  MAIN, WORKOUTS, DAY_NAMES, computeState, finished, nextType, nextDay, dailyWeights, trend, weeklyRate,
  walkStepsOn, dayKey, fmtKg, entrySuccess,
} from './logic.js';

// --- Fokus per lyft (en kort teknikpunkt att tänka på idag) -------------
export const FOCUS = {
  squat: ['Andas in och spänn magen före varje rep – ryggen ska vara stum.', 'Tryck knäna utåt över tårna hela vägen ner.'],
  bench: ['Skulderbladen ihop och ner innan du lyfter av stången.', 'Stången nuddar samma punkt på bröstet varje rep.'],
  row: ['Ryggen still – det är armbågarna som drar.', 'Dra mot naveln och håll en kort paus där.'],
  ohp: ['Spänn rumpan – då blir ländryggen stadig.', 'Flytta huvudet ur vägen, tryck sedan in det under stången.'],
  deadlift: ['Spänn dig innan du lyfter – dra stången mot kroppen.', 'Stången skrapar smalbenen hela vägen upp.'],
};

// --- Tips om dagen ---------------------------------------------------------
export const TIPS = [
  ['Sömn', 'Sikta på 7–9 timmars sömn. Sömnbrist sänker både styrkan på passet och kroppens förmåga att bygga muskler.'],
  ['Sömn', 'Lägg dig och vakna på ungefär samma tid varje dag, även helger. Regelbundenhet hjälper sömnen mer än de flesta prylar.'],
  ['Protein', 'Ungefär 1,6 g protein per kg kroppsvikt och dag räcker för de flesta som vill bygga muskler. Mer än så ger liten extra effekt.'],
  ['Protein', 'Fördela proteinet på 3–5 måltider med 20–40 g per mål. Dagssumman betyder mer än exakt när du äter.'],
  ['Kreatin', 'Kreatinmonohydrat, 3–5 g om dagen, är ett av de bäst studerade tillskotten och kan ge något bättre styrkeutveckling. Tiden spelar ingen roll – ta det varje dag.'],
  ['Kreatin', 'De första veckorna med kreatin går vikten ofta upp 1–2 kg. Det är vatten i musklerna, inte fett – helt normalt.'],
  ['Vassle', 'Vassleprotein är ett bekvämt sätt att nå proteinmålet, men gör inget vanlig mat inte gör. Räcker maten behöver du det inte.'],
  ['Uppvärmning', 'Värm upp med lättare set av själva övningen före arbetsseten. Det förbereder tekniken bättre än lång stretching.'],
  ['Vila', 'Vila 2–5 minuter mellan tunga set i baslyften. Ordentlig vila ger fler reps och bättre resultat än att stressa igenom.'],
  ['Teknik', 'Teknik före vikt. Hellre en ökning mindre och fem kontrollerade reps än fem du knappt tar dig igenom.'],
  ['Steg', 'Promenader stör inte styrketräningen. De är bra för hjärta, blodsocker och återhämtning – och varje steg räknas.'],
  ['Normalt', 'Ett pass som inte blev av, eller ett set som inte gick hela vägen, är helt normalt. Det som räknas är månader, inte enstaka veckor.'],
  ['Energi', 'För att bygga muskler behövs oftast ett litet överskott. En viktuppgång på 0,25–0,5 % i veckan (snittvikt) är lagom.'],
  ['Vätska', 'Drick så att urinen är ljusgul, och lite extra när du tränar. Vätskebalansen syns också på vågen.'],
  ['Alkohol', 'Mycket alkohol försämrar sömn och muskeluppbyggnad några dygn. Ett glas då och då gör liten skillnad – en blöt kväll märks.'],
];

export function tipOfDay(now = new Date()) {
  const day = Math.floor(new Date(dayKey(now)).getTime() / 864e5);
  const [cat, text] = TIPS[((day % TIPS.length) + TIPS.length) % TIPS.length];
  return { cat, text };
}

const pick = (arr, seed) => arr[Math.abs(seed) % arr.length];
const daySeed = d => Math.floor(new Date(dayKey(d)).getTime() / 864e5);

// --- Milstolpar ------------------------------------------------------------
export function milestones(workouts, bodyweight, settings) {
  const f = finished(workouts);
  const out = [];
  const best = {};
  const schemes = {};
  f.forEach((w, i) => {
    const n = i + 1;
    if ([1, 10, 25, 50, 100, 200].includes(n)) out.push({ id: 'pass' + n, at: w.finishedAt, wid: w.id, text: n === 1 ? 'Första passet – resan har börjat!' : `${n} pass genomförda.` });
    if (n === 12) out.push({ id: 'pass12', at: w.finishedAt, wid: w.id, text: '12 pass! Första målet nått – nu är det en vana.' });
    for (const e of w.exercises) {
      if (e.kind === 'acc' && e.id === 'chins' && !e.skipped && e.sets.some(s => s.reps > 0) && !out.some(m => m.id === 'chins1')) out.push({ id: 'chins1', at: w.finishedAt, wid: w.id, text: 'Din första chins – starkt!' });
      if (e.kind !== 'main' || e.skipped || !e.sets.some(s => s.reps > 0)) continue;
      const sch = `${e.sets.length}x${e.sets[0]?.target}`;
      if (schemes[e.id] === '5x5' && sch === '3x5') out.push({ id: `${e.id}-3x5`, at: w.finishedAt, wid: w.id, text: `Du har lämnat nybörjarstadiet i ${MAIN[e.id].name.toLowerCase()}.` });
      schemes[e.id] = sch;
      const prev = best[e.id] || 0;
      if (e.weight <= prev) continue;
      best[e.id] = e.weight;
      if (prev < 60 && e.weight >= 60 && !out.some(m => m.id === 'plates20')) out.push({ id: 'plates20', at: w.finishedAt, wid: w.id, text: 'Första gången med 20-kilosskivor på stången!' });
      if (prev < 100 && e.weight >= 100) out.push({ id: `${e.id}-100`, at: w.finishedAt, wid: w.id, text: `${MAIN[e.id].name}: 100 kg!` });
      if (bodyweight) {
        const ratios = { squat: [1, 1.5], bench: [1], deadlift: [1.5, 2], ohp: [0.75], row: [] }[e.id];
        for (const r of ratios) {
          const t = bodyweight * r;
          if (prev < t && e.weight >= t) out.push({ id: `${e.id}-bw${r}`, at: w.finishedAt, wid: w.id, text: `${MAIN[e.id].name} med ${r === 1 ? 'din egen kroppsvikt' : String(r).replace('.', ',') + ' gånger kroppsvikten'} – starkt!` });
        }
      }
    }
  });
  void settings;
  return out;
}

// --- Diagnos: varför står ett lyft still? ------------------------------------
export function restartPct(daysSince) {
  if (daysSince >= 42) return 45;
  if (daysSince >= 14) return 15;
  return 0;
}

export function diagnose(liftId, { settings, workouts, manual, weights, walks, now = new Date() }) {
  const state = computeState(settings, workouts, manual)[liftId];
  const f = finished(workouts);
  const entries = f.map(w => ({ w, e: w.exercises.find(x => x.id === liftId && !x.skipped) })).filter(x => x.e);
  const last3 = entries.slice(-3);
  const maxFeels = last3.filter(x => x.e.feel === 'max').length;
  const twoWeeks = f.filter(w => now - new Date(w.finishedAt) < 14 * 864e5);
  const badDays = twoWeeks.filter(w => w.badDay).length;
  const rate = weeklyRate(trend(dailyWeights(weights || [])), now, 3);
  const last = f[f.length - 1];
  const daysSince = last ? (now - new Date(last.finishedAt)) / 864e5 : 0;
  const recent = f.slice(-4);
  const gaps = recent.slice(1).map((w, i) => (new Date(w.finishedAt) - new Date(recent[i].finishedAt)) / 864e5);
  const avgGap = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0;
  const stepsBefore = last ? walkStepsOn(walks || [], dayKey(new Date(new Date(last.finishedAt).getTime() - 864e5))) : 0;
  const name = MAIN[liftId].name;
  const lname = name.toLowerCase();
  const inc = settings.lifts[liftId].inc;
  const scheme = settings.lifts[liftId].scheme;

  const pct = restartPct(daysSince);
  if (pct) return { cause: 'Omstart', text: 'Styrkan sitter kvar längre än man tror. Vi börjar lite lättare och bygger upp den igen på några veckor.', action: { type: 'reduce', pct, label: `Starta om på ${100 - pct} % av vikterna` } };
  if (state.fails >= 2 && settings.goal !== 'lose' && rate != null && rate < 0.1) return { cause: 'Energi', text: 'Vikten står still och lyften också. Testa en extra måltid med protein varje dag i två veckor.' };
  if (maxFeels >= 2 && state.fails >= 1 && inc > 1.25) return { cause: 'För snabb ökning', text: `Du har gått på max ett tag i ${lname}. Mindre steg håller dig i rörelse längre.`, action: { type: 'inc', lift: liftId, inc: 1.25, label: 'Öka med 1,25 kg i stället' } };
  if (state.fails >= 1 && avgGap > 4) return { cause: 'Ojämn rytm', text: 'Med tre pass i veckan brukar lyften röra sig igen. Kolla gärna att dagarna i schemat passar ditt liv.', action: { type: 'goto', view: 'settings', label: 'Ändra träningsdagar' } };
  if (state.fails >= 1 && (badDays >= 2 || stepsBefore > 15000)) return { cause: 'Återhämtning', text: 'Kroppen verkar sliten. Fundera på sömnen, och spara de långa promenaderna till dagen efter passet.' };
  if (state.deloads >= 2 && scheme === '5x5') return { cause: 'Nästa steg', text: `Helt normalt och ett tecken på framsteg: ${lname} har vuxit ur 5x5. Färre set låter dig fortsätta öka.`, action: { type: 'scheme', lift: liftId, scheme: '3x5', label: 'Byt till 3x5' } };
  if (state.fails >= 1) return { cause: 'Normalt', text: `En miss är bara information. Samma vikt nästa gång – vila ordentligt och tänk: ${FOCUS[liftId][0].toLowerCase()}` };
  return null;
}

// --- Dagens coachmeddelande -------------------------------------------------
export function coachToday({ settings, workouts, manual, weights, walks, now = new Date() }) {
  const f = finished(workouts);
  const state = computeState(settings, workouts, manual);
  const type = nextType(workouts);
  const last = f[f.length - 1];
  const seed = daySeed(now);
  const daysSince = last ? (now - new Date(last.finishedAt)) / 864e5 : null;
  const doneToday = last && dayKey(last.finishedAt) === dayKey(now);
  const nd = nextDay(settings, workouts, now);
  const trainingDay = nd && nd.offset === 0;
  const goal = settings.stepGoal || 10000;
  const stepsToday = walkStepsOn(walks || [], dayKey(now));
  const hour = now.getHours();
  const bw = latestWeight(weights);

  // 1. Första gången
  if (!f.length) return { mood: 'start', title: 'Välkommen! Jag är din coach.', text: 'Första passet handlar om att lära sig rörelserna – vikterna är lätta med flit. Ta det lugnt, gör uppvärmningen och fråga "Hur gör jag?" vid varje övning.' };

  // 2. Tillbaka efter uppehåll
  const pct = restartPct(daysSince);
  if (pct) {
    return { mood: 'welcome', title: 'Kul att se dig!', text: pick(['Livet händer. Det viktiga är att du är här nu – ett pass idag räcker.', 'Styrkan sitter kvar längre än man tror. Vi kör lite lättare idag så kroppen hinner med.'], seed), action: { type: 'reduce', pct, label: `Starta om på ${100 - pct} % av vikterna` } };
  }

  // 3. Firande av milstolpe från senaste passet
  const ms = milestones(workouts, bw, settings).filter(m => last && m.wid === last.id && (now - new Date(m.at)) < 2 * 864e5);
  if (ms.length && !doneToday) return { mood: 'celebrate', title: '🎉 ' + ms[0].text, text: ms.length > 1 ? `Och: ${ms.slice(1).map(m => m.text.toLowerCase()).join(' ')}` : 'Det där kommer du minnas. Nästa pass bygger vidare.' };

  // 4. Diagnos för lyft som står still (det som står still mest först)
  const stuck = Object.keys(MAIN).filter(id => state[id].fails >= 2 || (state[id].lastDeloadAt && now - new Date(state[id].lastDeloadAt) < 14 * 864e5) || state[id].deloads >= 2)
    .sort((a, b) => state[b].fails - state[a].fails);
  for (const id of stuck) {
    const d = diagnose(id, { settings, workouts, manual, weights, walks, now });
    if (d && d.cause !== 'Normalt' && d.cause !== 'Omstart') return { mood: 'guide', title: `${MAIN[id].name}: ${d.cause.toLowerCase()}`, text: d.text, action: d.action };
  }

  // 5. Passdag
  if (doneToday) {
    const left = goal - stepsToday;
    return { mood: 'rest', title: 'Bra jobbat idag!', text: left > 0 && settings.stepGoal ? `Nu är det återhämtning: mat, vatten och sömn. Orkar du en promenad senare – ${left.toLocaleString('sv-SE')} steg kvar till målet.` : 'Nu är det återhämtning: mat, vatten och sömn. Musklerna växer mellan passen.' };
  }
  if (trainingDay) {
    const main = WORKOUTS[type][Math.abs(seed) % WORKOUTS[type].length];
    const sq = state.squat;
    const greet = hour < 10 ? 'God morgon!' : hour < 17 ? 'Passdag idag!' : 'Kvällspass?';
    return { mood: 'pep', title: `${greet} Pass ${type} väntar.`, text: `Knäböj ${fmtKg(sq.weight)} kg idag. Fokus i ${MAIN[main].name.toLowerCase()}: ${pick(FOCUS[main], seed)}` };
  }

  // 6. Vilodag
  const when = nd ? (nd.offset === 1 ? 'i morgon' : DAY_NAMES[nd.date.getDay()]) : 'snart';
  if (settings.stepGoal && stepsToday < goal && hour >= 12) return { mood: 'rest', title: 'Vilodag – men inte soffdag', text: `Nästa pass är ${when}. En promenad idag hjälper återhämtningen: ${(goal - stepsToday).toLocaleString('sv-SE')} steg kvar till målet.` };
  return { mood: 'rest', title: 'Vilodag', text: `Nästa pass (${type}) är ${when}. Vila är en del av programmet – det är nu du blir starkare.` };
}

// --- Under passet -------------------------------------------------------------
export function coachAfterSet(entry, setIndex, prevBest, nextWeight) {
  if (entry.kind !== 'main') return null;
  const set = entry.sets[setIndex];
  const lastSet = entry.sets.every(s => s.reps != null);
  const seed = Date.now();
  const lname = MAIN[entry.id].name.toLowerCase();
  if (set.reps != null && set.reps < set.target) {
    return pick(['En miss är bara information. Samma vikt nästa gång.', 'Det var nära. Vila ordentligt och ge nästa set allt.'], seed);
  }
  if (lastSet && entrySuccess(entry)) {
    if (prevBest != null && prevBest > 0 && entry.weight > prevBest) return pick([`Ny högsta vikt: ${fmtKg(entry.weight)} kg i ${lname}. Det har du byggt upp själv.`, `Rekord! Förra toppen var ${fmtKg(prevBest)} kg.`], seed);
    return pick([nextWeight ? `Klart. Nästa gång blir det ${fmtKg(nextWeight)} kg.` : 'Klart – snyggt jobbat.', 'Snyggt jobbat. Vila och ta nästa övning.'], seed);
  }
  if (setIndex === 0) return pick(['Bra start – samma teknik i resten av seten.', 'Första setet klart. Hitta rytmen.'], seed);
  return null;
}

// --- Efter passet ---------------------------------------------------------------
export function coachSummary(w, workouts, settings, manual, weights) {
  const all = finished(workouts);
  const n = all.findIndex(x => x.id === w.id) + 1;
  const ms = milestones(workouts, latestWeight(weights), settings).filter(m => m.wid === w.id);
  const mains = w.exercises.filter(e => e.kind === 'main' && !e.skipped);
  const ok = mains.filter(entrySuccess).length;
  const maxFelt = mains.filter(e => e.feel === 'max').map(e => MAIN[e.id].name.toLowerCase());
  const lines = [];
  if (ms.length) lines.push('🎉 ' + ms.map(m => m.text).join(' '));
  if (ok === mains.length) lines.push(pick(['Alla lyft klara – perfekt pass.', 'Rent pass, allt satt. Vikterna ökar nästa gång.'], n));
  else if (ok === 0) lines.push(w.badDay ? 'Tung dag, och det är okej – den räknas inte mot dig.' : 'Tung dag idag. Samma vikter nästa gång – sömn och mat gör stor skillnad.');
  else lines.push(`${ok} av ${mains.length} lyft klara. Resten tar vi nästa gång med samma vikt.`);
  if (maxFelt.length) lines.push(`${maxFelt.join(' och ').replace(/^./, c => c.toUpperCase())} kändes max – ta gärna lite extra vila mellan seten nästa gång.`);
  if (n < 12) lines.push(`Pass ${n} av 12 mot första målet.`);
  return lines.join(' ');
}

export function latestWeight(weights) {
  if (!weights || !weights.length) return null;
  return [...weights].sort((a, b) => new Date(b.date) - new Date(a.date))[0].kg;
}

