// Funktioner som bara finns i Android-appen (Capacitor): Health Connect och
// riktiga notiser för vilotimern. I webbversionen gör allt här ingenting.
import { Capacitor, registerPlugin } from './vendor/capacitor-core.js';

export const isNative = Capacitor.isNativePlatform();
// Pluginen måste registreras i JS – annars når appen aldrig den inbyggda koden.
const PLUGINS = isNative ? { Health: registerPlugin('Health'), LocalNotifications: registerPlugin('LocalNotifications'), Steps: registerPlugin('Steps') } : {};
const plugin = name => PLUGINS[name] || null;
export let lastError = null;
const fail = (where, e) => { lastError = `${where}: ${e && (e.message || e.errorMessage || e)}`; console.error(lastError); };

const READ = ['weight', 'bodyFat', 'steps'];

export async function healthStatus() {
  const H = plugin('Health');
  if (!H) return 'web';
  try {
    const a = await H.isAvailable();
    if (!a.available) { lastError = 'Health Connect: ' + (a.reason || 'inte tillgängligt'); return 'unavailable'; }
    const s = await H.checkAuthorization({ read: READ });
    return s.readAuthorized.includes('weight') ? 'ok' : 'notconnected';
  } catch (e) { fail('Health Connect-status', e); return 'unavailable'; }
}

export async function healthConnect() {
  const H = plugin('Health');
  if (!H) return false;
  const s = await H.requestAuthorization({ read: READ, write: [] });
  return s.readAuthorized.includes('weight');
}

export async function openHealthSettings() {
  const H = plugin('Health');
  if (H && H.openHealthConnectSettings) await H.openHealthConnectSettings();
}

// Läs vägningar sedan `since` och slå ihop fettprocent som mättes samtidigt.
export async function healthRead(since) {
  const H = plugin('Health');
  if (!H) return [];
  const range = { startDate: new Date(since).toISOString(), endDate: new Date().toISOString(), limit: 1000, ascending: true };
  const { samples: ws } = await H.readSamples({ dataType: 'weight', ...range });
  let fats = [];
  try { fats = (await H.readSamples({ dataType: 'bodyFat', ...range })).samples || []; } catch (e) { fail('Fettprocent', e); }
  return (ws || []).map(w => {
    const t = new Date(w.startDate).getTime();
    const f = fats.find(x => Math.abs(new Date(x.startDate).getTime() - t) < 5 * 60000);
    return {
      date: new Date(t).toISOString(),
      kg: Math.round(w.value * 100) / 100,
      fat: f ? Math.round(f.value * 10) / 10 : null,
      source: 'Health Connect' + (w.sourceName ? ' · ' + w.sourceName : ''),
      extId: `${w.startDate}|${w.value}`,
    };
  });
}

// ---------------------------------------------------------------- notiser
const REST_ID = 4711;

export async function notifPermission() {
  const N = plugin('LocalNotifications');
  if (!N) return null;
  try {
    let p = await N.checkPermissions();
    if (p.display !== 'granted') p = await N.requestPermissions();
    return p.display === 'granted';
  } catch { return false; }
}

export async function scheduleRest(endMs, body) {
  const N = plugin('LocalNotifications');
  if (!N) return false;
  try {
    await N.cancel({ notifications: [{ id: REST_ID }] });
    if (endMs <= Date.now()) return true;
    await N.schedule({ notifications: [{
      id: REST_ID, title: 'Vilan är slut', body: body || 'Dags för nästa set!',
      schedule: { at: new Date(endMs), allowWhileIdle: true },
    }] });
    return true;
  } catch { return false; }
}

export async function cancelRest() {
  const N = plugin('LocalNotifications');
  if (!N) return;
  try { await N.cancel({ notifications: [{ id: REST_ID }] }); } catch { /* */ }
}

// ---------------------------------------------------------------- steg
export async function stepsAvailable() {
  const S = plugin('Steps');
  if (!S) return false;
  try { return (await S.isAvailable()).available; } catch (e) { fail('Stegsensor', e); return false; }
}

export async function walkStart(opts) {
  const S = plugin('Steps');
  if (!S) throw new Error('Promenadläget finns bara i Android-appen');
  await S.start(opts);
}

export async function walkStop() {
  const S = plugin('Steps');
  if (S) await S.stop();
}

export async function walkStatus() {
  const S = plugin('Steps');
  if (!S) return null;
  try { return await S.status(); } catch (e) { fail('Stegstatus', e); return null; }
}

export async function walkClearFinished() {
  const S = plugin('Steps');
  if (S) await S.clearFinished();
}

// Dagens totala steg enligt Health Connect (alla källor, utan dubbelräkning).
export async function healthStepsToday() {
  const H = plugin('Health');
  if (!H) return null;
  try {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    const { samples } = await H.queryAggregated({ dataType: 'steps', startDate: d.toISOString(), endDate: new Date().toISOString(), bucket: 'day', aggregation: 'sum' });
    return samples && samples.length ? Math.round(samples.reduce((a, x) => a + (x.value || 0), 0)) : 0;
  } catch (e) { fail('Steg från Health Connect', e); return null; }
}
