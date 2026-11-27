import assert from 'node:assert/strict';
import { parseMiBeacon, decodeS400, ccmDecrypt, hexToBytes, Weighing } from '../js/scale.js';

const b = s => new Uint8Array(Buffer.from(s, 'latin1'));
const cases = [
  { name: 'S400 vikt+impedans', data: b('HY\xd5;\n\xbc\x07\x8f\xf24\x8c\x84A8\xe90"\x00\x00\x00\x9eS\x85\x99'), mac: '8C:D0:B2:F6:BE:EF', key: '0728974d657a4b60964c1b1677f35f7c', exp: { kg: 69.9, impedanceLow: 543.2, heartRate: 92, profile: 1, stabilized: false } },
  { name: 'S400 paket 2', data: b('HY\xd5;\x0b\xd6\xef\x0b%\xdbrx^~/F\xd6\x00\x00\x00\xd8d-\xf6'), mac: '8C:D0:B2:F6:BE:EF', key: '0728974d657a4b60964c1b1677f35f7c', exp: { impedanceHigh: 497.6, profile: 1, stabilized: true } },
  { name: 'S400 Pro paket 2', data: b('HY\x05K\x12\xa3\xbcm\xb8)\x94\xe1\r\xd1b\xd04\x00\x00\x00^U\xf7\xe5'), mac: 'D0:7B:6F:F6:BE:EF', key: '5b3c8a1e9d2f47c6b0a4e8d1c7f29a63', exp: { impedanceHigh: 498.0, stabilized: true } },
  { name: 'S400 strumpor', data: b('HY\xd5;\x71\x53\x04\x38\xb5\x89\x4b\x24\x2c\x20\x99\x08\xda\x00\x00\x00\x47\x9e\xcd\xa3'), mac: '04:AE:47:67:C6:7C', key: '02d2900363ef629c736a4549677acbee', exp: { kg: 74.7, stabilized: true } },
  { name: 'S400 kliver av', data: b('HY\xd5;\x72\x03\x6c\x67\x94\x35\x5a\x19\xdb\xc8\x64\xbf\xb3\x00\x00\x00\xe4\x15\x1d\xc8'), mac: '04:AE:47:67:C6:7C', key: '02d2900363ef629c736a4549677acbee', exp: { reset: true } },
];

// CCM korskontroll mot Node:s inbyggda aes-128-ccm
{
  const crypto = await import('node:crypto');
  for (let n = 0; n < 50; n++) {
    const key = crypto.randomBytes(16), nonce = crypto.randomBytes(12), pt = crypto.randomBytes(1 + (n % 40)), aad = Buffer.from([0x11]);
    const c = crypto.createCipheriv('aes-128-ccm', key, nonce, { authTagLength: 4 });
    c.setAAD(aad, { plaintextLength: pt.length });
    const ct = Buffer.concat([c.update(pt), c.final()]), tag = c.getAuthTag();
    const out = ccmDecrypt(key, nonce, ct, tag, aad);
    assert.ok(out, 'tag avvisad');
    assert.equal(Buffer.from(out).toString('hex'), pt.toString('hex'));
  }
  console.log('✓ AES-CCM stämmer mot Node crypto (50 slumpfall)');
}

for (const c of cases) {
  const p = parseMiBeacon(c.data, c.mac, c.key);
  assert.ok(p && !p.badKey, c.name + ': dekryptering misslyckades');
  const o = p.objects.find(o => o.type === 0x6e16);
  assert.ok(o, c.name + ': inget 0x6E16-objekt');
  const m = decodeS400(o);
  for (const [k, v] of Object.entries(c.exp)) assert.equal(m[k], v, `${c.name}: ${k}`);
  console.log('✓', c.name, JSON.stringify(m));
}

// fel nyckel ska ge badKey
{
  const p = parseMiBeacon(cases[0].data, cases[0].mac, '00000000000000000000000000000000');
  assert.equal(p.badKey, true); console.log('✓ fel nyckel upptäcks');
}

// hela vägningen: viktpaket -> impedans hög -> en mätning
{
  const out = [];
  const w = new Weighing(r => out.push(r));
  for (const c of cases.slice(0, 2)) w.feed(decodeS400(parseMiBeacon(c.data, c.mac, c.key).objects[0]));
  assert.equal(out.length, 1); assert.equal(out[0].kg, 69.9); assert.equal(out[0].impedanceHigh, 497.6); assert.equal(out[0].heartRate, 92);
  console.log('✓ vägning ihopsatt', JSON.stringify(out[0]));
}
