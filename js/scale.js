// Xiaomi Body Composition Scale S400 (MJTZC01YM) – läser vågens krypterade
// MiBeacon-annonser (service 0xFE95) direkt via Bluetooth.
// Protokoll enligt öppen källkod (xiaomi-ble, MIT): AES-CCM, 4 byte MIC,
// nonce = MAC (omvänd) + produkt-id + paketräknare + 3 byte utökad räknare.

// ---------------------------------------------------------------- AES-128 (endast kryptering)
const SBOX = new Uint8Array(256);
(() => {
  let p = 1, q = 1;
  do {
    p = p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0);
    q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 0xff;
    if (q & 0x80) q ^= 0x09;
    const x = q ^ ((q << 1) | (q >> 7)) ^ ((q << 2) | (q >> 6)) ^ ((q << 3) | (q >> 5)) ^ ((q << 4) | (q >> 4));
    SBOX[p] = (x ^ 0x63) & 0xff;
  } while (p !== 1);
  SBOX[0] = 0x63;
})();

const xt = b => ((b << 1) ^ (b & 0x80 ? 0x1b : 0)) & 0xff;

export function expandKey(key) {
  const w = new Uint8Array(176);
  w.set(key);
  let rcon = 1;
  for (let i = 16; i < 176; i += 4) {
    let t = w.slice(i - 4, i);
    if (i % 16 === 0) {
      t = new Uint8Array([SBOX[t[1]] ^ rcon, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]);
      rcon = xt(rcon);
    }
    for (let j = 0; j < 4; j++) w[i + j] = w[i + j - 16] ^ t[j];
  }
  return w;
}

export function encryptBlock(rk, input) {
  const s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = input[i] ^ rk[i];
  for (let r = 1; r <= 10; r++) {
    // SubBytes + ShiftRows
    const t = new Uint8Array(16);
    for (let c = 0; c < 4; c++) for (let row = 0; row < 4; row++) t[c * 4 + row] = SBOX[s[((c + row) % 4) * 4 + row]];
    // MixColumns
    if (r < 10) {
      for (let c = 0; c < 4; c++) {
        const a0 = t[c * 4], a1 = t[c * 4 + 1], a2 = t[c * 4 + 2], a3 = t[c * 4 + 3];
        const all = a0 ^ a1 ^ a2 ^ a3;
        t[c * 4] ^= all ^ xt(a0 ^ a1);
        t[c * 4 + 1] ^= all ^ xt(a1 ^ a2);
        t[c * 4 + 2] ^= all ^ xt(a2 ^ a3);
        t[c * 4 + 3] ^= all ^ xt(a3 ^ a0);
      }
    }
    for (let i = 0; i < 16; i++) s[i] = t[i] ^ rk[r * 16 + i];
  }
  return s;
}

// ---------------------------------------------------------------- AES-CCM dekryptering
export function ccmDecrypt(key, nonce, ciphertext, tag, aad) {
  const rk = expandKey(key);
  const M = tag.length, L = 15 - nonce.length;
  const ctr = i => {
    const a = new Uint8Array(16);
    a[0] = L - 1; a.set(nonce, 1);
    for (let j = 0; j < L; j++) a[15 - j] = (i >> (8 * j)) & 0xff;
    return encryptBlock(rk, a);
  };
  const plain = new Uint8Array(ciphertext.length);
  for (let off = 0, i = 1; off < ciphertext.length; off += 16, i++) {
    const ks = ctr(i);
    for (let j = 0; j < 16 && off + j < ciphertext.length; j++) plain[off + j] = ciphertext[off + j] ^ ks[j];
  }
  // CBC-MAC
  const b0 = new Uint8Array(16);
  b0[0] = (aad.length ? 0x40 : 0) | (((M - 2) / 2) << 3) | (L - 1);
  b0.set(nonce, 1);
  for (let j = 0; j < L; j++) b0[15 - j] = (plain.length >> (8 * j)) & 0xff;
  let x = encryptBlock(rk, b0);
  const mac = (blockData) => {
    for (let off = 0; off < blockData.length; off += 16) {
      const blk = new Uint8Array(16);
      blk.set(blockData.subarray(off, off + 16));
      for (let j = 0; j < 16; j++) blk[j] ^= x[j];
      x = encryptBlock(rk, blk);
    }
  };
  if (aad.length) {
    const a = new Uint8Array(2 + aad.length);
    a[0] = aad.length >> 8; a[1] = aad.length & 0xff; a.set(aad, 2);
    mac(a);
  }
  mac(plain);
  const s0 = ctr(0);
  for (let j = 0; j < M; j++) if ((x[j] ^ s0[j]) !== tag[j]) return null;
  return plain;
}

// ---------------------------------------------------------------- MiBeacon
export const hexToBytes = h => new Uint8Array((h.replace(/[^0-9a-f]/gi, '').match(/../g) || []).map(b => parseInt(b, 16)));
export const macToBytes = m => hexToBytes(m); // "8C:D0:B2:F6:BE:EF" -> [8c,d0,...]

export function parseMiBeacon(data, macStr, bindkeyHex) {
  if (data.length < 5) return null;
  const frctrl = data[0] | (data[1] << 8);
  const version = frctrl >> 12;
  const encrypted = (frctrl >> 3) & 1;
  const hasMac = (frctrl >> 4) & 1;
  const hasCap = (frctrl >> 5) & 1;
  const hasObj = (frctrl >> 6) & 1;
  const productId = data[2] | (data[3] << 8);
  const counter = data[4];
  let i = 5;
  let mac = macStr ? macToBytes(macStr) : null;
  if (hasMac) { mac = data.slice(5, 11).reverse(); i += 6; }
  if (hasCap) { const cap = data[i]; i += 1; if (cap & 0x20) i += 1; }
  const res = { version, productId, counter, encrypted: !!encrypted, hasObj: !!hasObj, mac, objects: [] };
  if (!hasObj) return res;
  let payload;
  if (encrypted) {
    if (version < 4 || !bindkeyHex || !mac || mac.length !== 6) { res.needsKey = true; return res; }
    const key = hexToBytes(bindkeyHex);
    if (key.length !== 16 || data.length < i + 9) return res;
    const nonce = new Uint8Array(12);
    nonce.set([...mac].reverse(), 0);
    nonce.set(data.slice(2, 5), 6);
    nonce.set(data.slice(data.length - 7, data.length - 4), 9);
    payload = ccmDecrypt(key, nonce, data.slice(i, data.length - 7), data.slice(data.length - 4), new Uint8Array([0x11]));
    if (!payload) { res.badKey = true; return res; }
  } else {
    payload = data.slice(i);
  }
  for (let p = 0; p + 3 <= payload.length;) {
    const type = payload[p] | (payload[p + 1] << 8), len = payload[p + 2];
    res.objects.push({ type, data: payload.slice(p + 3, p + 3 + len) });
    p += 3 + len;
  }
  return res;
}

// 0x6E16: <BII profile, data, timestamp
export function decodeS400(obj) {
  if (obj.type !== 0x6e16 || obj.data.length < 5) return null;
  const d = obj.data;
  const profile = d[0];
  const v = (d[1] | (d[2] << 8) | (d[3] << 16) | (d[4] << 24)) >>> 0;
  let mass = v & 0x7ff;
  const hr = (v >>> 11) & 0x7f;
  const imp = v >>> 18;
  if (mass === 0x7ff) mass = 0;
  const out = { profile, kg: mass ? mass / 10 : null, heartRate: hr > 0 && hr < 127 ? hr + 50 : null, impedanceLow: null, impedanceHigh: null, stabilized: false, reset: false };
  if (!mass && !hr && !imp) { out.reset = true; return out; }
  if (!mass && !hr) { out.impedanceHigh = imp / 10; out.stabilized = true; }
  else if (imp) { out.impedanceLow = imp / 10; }
  else out.stabilized = true;
  return out;
}

// Samlar ihop paketen från en vägning till en mätning.
export class Weighing {
  constructor(onResult) { this.onResult = onResult; this.cur = null; this.seen = new Set(); this.last = null; }
  feed(m) {
    if (!m) return;
    if (m.reset) { this.flush(); return; }
    this.cur = this.cur || { profile: m.profile };
    if (m.kg) this.cur.kg = m.kg;
    if (m.heartRate) this.cur.heartRate = m.heartRate;
    if (m.impedanceLow) this.cur.impedanceLow = m.impedanceLow;
    if (m.impedanceHigh) this.cur.impedanceHigh = m.impedanceHigh;
    if (m.stabilized && this.cur.kg) this.flush();
  }
  flush() {
    if (this.cur && this.cur.kg) {
      const r = { ...this.cur, at: new Date().toISOString() };
      // samma vägning skickas flera gånger – släpp dubbletter inom 2 min
      if (!this.last || this.last.kg !== r.kg || Date.now() - new Date(this.last.at) > 120000) {
        this.last = r; this.onResult(r);
      }
    }
    this.cur = null;
  }
}

// ---------------------------------------------------------------- Web Bluetooth
export function scanSupport() {
  if (!('bluetooth' in navigator)) return 'none';
  if (typeof navigator.bluetooth.requestLEScan !== 'function') return 'flag';
  return 'ok';
}

const FE95 = '0000fe95-0000-1000-8000-00805f9b34fb';

export async function startScan({ mac, bindkey, onResult, onStatus }) {
  const sup = scanSupport();
  if (sup !== 'ok') throw new Error(sup === 'none' ? 'Bluetooth stöds inte i den här webbläsaren. Använd Chrome på Android.' : 'Slå på chrome://flags/#enable-experimental-web-platform-features och starta om Chrome.');
  const w = new Weighing(onResult);
  let lastCounter = -1;
  const handler = ev => {
    const dv = ev.serviceData && ev.serviceData.get(FE95);
    if (!dv) return;
    const bytes = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
    const p = parseMiBeacon(bytes, mac, bindkey);
    if (!p) return;
    if (p.productId !== 0x3bd5 && p.productId !== 0x4fc2 && p.productId !== 0x4b05) return; // S400 / S400 Pro
    if (p.badKey) { onStatus && onStatus('Vågen hittad men nyckeln/MAC stämmer inte.'); return; }
    if (!p.hasObj) { onStatus && onStatus('Vågen hittad – kliv på.'); return; }
    if (p.counter === lastCounter) return;
    lastCounter = p.counter;
    for (const o of p.objects) {
      const m = decodeS400(o);
      if (m) {
        if (m.kg && !m.stabilized) onStatus && onStatus(`Mäter… ${String(m.kg).replace('.', ',')} kg`);
        w.feed(m);
      }
    }
  };
  navigator.bluetooth.addEventListener('advertisementreceived', handler);
  const scan = await navigator.bluetooth.requestLEScan({ acceptAllAdvertisements: true, keepRepeatedDevices: true });
  onStatus && onStatus('Letar efter vågen… kliv på den.');
  return () => {
    try { scan.stop(); } catch { /* */ }
    navigator.bluetooth.removeEventListener('advertisementreceived', handler);
  };
}
