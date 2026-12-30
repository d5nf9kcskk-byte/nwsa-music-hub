#!/usr/bin/env node
/**
 * One time: the day each part already posted last changed (#part-dates), for
 * parts posted before the Hub kept it. Every later post keeps its own.
 *
 * FIRST_POSTED is, per piece, the time (UTC) of the first post that held the
 * bytes a part has now, by the start of its sha256: read on 2026-12-30 from
 * the saved copies of past posts and Storage's upload times. A part whose
 * first post could not be proven is not in it, and stays undated.
 *
 * Writes `changedAt` on a part that has none and whose sha256 still matches,
 * and nothing else. Preview by default; --apply writes. Refuses any project
 * but aisymphony-hub. The log is public: counts only. --selfcheck needs no key.
 */
import { fail, projectMismatch } from './lib/hubTool.mjs';

const PROJECT_ID = 'aisymphony-hub';
const FIRST_POSTED = {
  'dPTqhI8h4dGggSw7qq7b': {
    '2026-12-20T20:02': '01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91',
    '2026-12-20T20:03': '01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91 01d7f0846a91',
  },
  'ny27-auld-lang-syne': {
    '2026-12-14T02:33': 'cf29085f8e32 93ae0376cb74 d5ea8a7b1cd6 1fcf1f071f2e c69666b326f0 6f745eb103b7 90c23d078f21 9eec31fe1679 c8c8d53d72dc 62d3e1f9c9b9 39414d7978da 872bd5b59e1f 2a36d1914bc2 1c34ac0489a3 0b4ae3388093 ebf1b753d8bd 39058732f25f aa78a9af8b64 0a28cff4dbeb',
  },
  'ny27-butterfly-lovers': {
    '2026-12-18T03:50': 'fcaf3aed3f40',
    '2026-12-18T03:51': '1d8f6c2b3d28 4303039584ad',
    '2026-12-18T03:52': '0633a88306c3 2958ad6f43f4',
    '2026-12-18T03:53': 'f7c18261c493 7bcef64c3cf8',
    '2026-12-18T03:54': 'fbfd330c7236 e51c50b7d2f7',
    '2026-12-18T03:55': 'a3a0e3cdfe20 45174b0d516d',
    '2026-12-18T03:56': 'b916600a2905 d54f0751c244',
    '2026-12-18T03:57': '09e2d972add5 ac7251f2efba',
    '2026-12-18T04:04': '3d6927c9ffc4',
    '2026-12-18T04:05': '33efdb7ed317 1090fd3eeb91',
    '2026-12-18T04:06': 'e163d501197d c9bdac03dc4b',
    '2026-12-18T04:07': 'f36ce4f7932b 3300908a80f8',
  },
  'ny27-czardas': {
    '2026-12-20T20:06': '251e38bf81a3 db269fdb9fa9',
    '2026-12-20T21:09': '2c77b8b2661a',
  },
  'ny27-festive-overture': {
    '2026-11-25T20:26': 'dc1e96ff7996 1cd427167315 dfb79b5cb94b df54739f0056 f7534a0a0040 38f7ca8309c3 ec656561c352 b29eb1c51eed 2f1b46fcc236 407478b2c306 d1f1500b0eaa c2caba3a8eed fe2a1d3a8a65 b994c454aef6 0a18b1ac738a 6068321fceac a2f5f624b99b dcf54f694e6e 637ca60c3bb3 ab46ed7bcae4 8d93038beb2b b6d673acea30 4b926b367c7e 861d49c5fbcd e31a879912d7 575407faaa7b 2b72d6495552 e71aeec283de 0999fdf36735 44bb5373d8c8 f09cd481fb9c 851af0cf08da',
    '2026-12-15T16:42': 'ac1dce313f6d',
  },
  'ny27-fifth-of-beethoven': {
    '2026-11-25T19:32': 'cb6806a829da 648c9df84c9a b990e89ca0b0 cfe0599282d2 c703d10e18e6 b46c907ac339 986bf66d3673 3eebec02b375 ed2893225e46 223dba66ff25 cc943d90d0a9 67a5fc639b14 44b8668a2e77 a57b5d8f95de 3383b2e48546 0e06a12bc57c 29591fe91146 66bdc3cbf586 ebd4884c0138 44b52b476588 ade88222c939 e4fc183db15d',
    '2026-12-15T16:42': '372bbeccd81d',
  },
  'ny27-granada': {
    '2026-12-03T14:17': 'f4fe76ebc540 bb791be7db6e bfc251405ad4 0c2510cf5e0f c6b43cd359fb a961fcda7d63 cc930441fe3e 8d026c2eecea 185b825e9b7c fd3c3b434079 741f09b5c718 6b967c9cb396 3f06cfa83874 65026ca30786 fda6c5cd9379 f853b4c91ccf 5ba72d10ecdc',
    '2026-12-20T14:36': '73fbc5f75ff2',
    '2026-12-20T14:38': '1aa6c48eabe9',
  },
  'ny27-i-love-you-china': {
    '2026-12-11T19:40': '6abf00d25142 4cb0080df9b8 f19c9c114730 5a6564fd3344 c50a9f3b2972 2498d33dfc38 2e72c658aac8 7c7c2408b749 303ee7878d5b 86337ee11912 b90ac65c4664 eadbb213f9ae e94f80a0b78d 204d6dd1efb0 28670cdcec5e b37ba010ce11 b795e3d25798 fda52a408f9c 0e16d4bf0db4 65a358726f11 650466c761ff 20239dc06c55 8c95ff5717a7 00a336a98150 8855111f06cd ba4357e5c613 7a832ffe03b3',
    '2026-12-20T21:07': '11c3ed786555',
  },
  'ny27-memory': {
    '2026-12-11T15:17': 'd13d227d29aa dce78e154644 5600cdb22774 281370098a23 5891e060a856 ceef33976a9d 67c8d946421a dfdfa5491352 bf18e5466aed 4c568e8d108a 131718339624 e431d716af56 7cc22c19749e 4eb6a6da04db 5d53e6698c06 68626e47ea04 48466dd2efb1 cc05e0a0c3f4 60d556fe13b8 c90d8bccd52d 4d4e6ee368b2 2d63d3e10c84',
    '2026-12-20T21:06': 'fcccbc77729f',
  },
  'ny27-nessun-dorma': {
    '2026-12-20T21:10': '5d2e7f6ac677',
  },
  'ny27-radetzky': {
    '2026-12-14T02:30': 'df47ae6c1e1a fc604e04c83c 5e6139c6d4ed 9833af322acf f6ed66fcc445 3713648fc906 d0085f005968 aa1502bc40f4 e518d0d51ec1 537bdb2c53f0 a91845173943 bf8343ea4661 13b27a192bb0 39cffa2fdfc6 015e71f9d00f 12d4096369b1 b41178d04b44 177d6c2aefb1 3d46387a02bd 714b610c3786 713c757edac5 53979ee63906 c4203b9cf3cf d73c53a8f22d 8236dc90ee28 0d6fb7fa9c4e',
    '2026-12-22T22:16': '6bd41b86b407 a3cc254c9941',
  },
  'ny27-romanian-spring': {
    '2026-11-25T23:17': '39c66ec4b6f5 47170e31807b 06a2973dd5a9 541900915b10 359dffec674a 3bc2beb2d3fe 9bb0b7c1030b 719577ece6f4 d1022f7aae41 4167738fc698 d37a98b237f7 d0a798896f7d 617438134bcc 64f0f9098653 1d78b01a2d04 c2e45b7b560c c2500e9333ab',
    '2026-12-15T16:38': '2a63bece007b 86e9f77c417f',
    '2026-12-20T21:09': 'e96925361cdb',
  },
  'ny27-secret-garden': {
    '2026-12-11T06:42': 'a3de99d3d2e1 f0ba5ce7781a 4e20e68aa4d5 8fdff99a3514 36c256c44ad1 80166e4652fa 8a9f5bd5d8fb',
    '2026-12-27T05:36': '58f2833b2c02 4f0fe869b876 040e252a256f',
  },
  'ny27-sky-full-of-stars': {
    '2026-12-11T12:57': 'c396f6d3f616 5c6c9ba8131d d9c0b308aa38 b0c4c0c891c9 698bbf8ab24c 062d3dde8540 0ae0b1bbf955 aaab9b6f1827 9a07ddb05409 adee8ec1ee83 c0d7bd280fd5 6988590ec1e6',
    '2026-12-15T16:38': '4d8a72e6d386',
    '2026-12-20T21:10': '9e56f92ebf9e',
  },
  'ny27-tico-tico': {
    '2026-12-19T21:13': '2c6c1be4eecb 99a302a996c0 403733fc621b c2ed46215670 a9f5efe64452 dfc0cd36442d 8650f9f6f479 164bfa6c0e8b 1ed61d46b10e 90e3886800e0 80fde84e7a68 9928ce9857c3 c8c34b84a248 384ad65df2bd f8b3d465ed9e d4d9904bf689 1bf7b34a4bca 093ec64dfe4e afab1fd2a5c8 8fcea2cb64bf 543d8f4e3840 ce3cd15f7989 48f4635e32ab 8fe498a28b6f f09ea4895152 e7083f79d502 523eb0fccfbe',
    '2026-12-19T21:36': '6cf0a6f40c26',
    '2026-12-20T21:10': 'd617ed17ab72',
  },
  'ny27-torna-a-surriento': {
    '2026-12-30T17:49': 'f7ba11f845a3 726ba22a9bd0 8c08c509fe0c a64a2d2e7b07 7909a2e36e3c d12150a10a09 6e273f06e900 902c18a8e8e9 24f085f8d7c3 075ea283e886 b493db57e086 786712beb018 528b52745127 d3148952bfc1 f1d2382e305b c1a99b2313f2 d32b5fa74ddc b7281a6271ac',
    '2026-12-30T19:06': '5491c086c777 b09cbece9140',
  },
  'ny27-yao-dance': {
    '2026-12-28T18:23': '8367846f4c12 3303c8f59358 9bfa1c47f35b f7d683d7eecc 55b22483cee4 9b75e4ddfb2d 74532dba45f7 a98caf1ee916 2751a45d4483 1c4ce7feae36 9a354710b3be b1a1a73cb1d4 78c8a6b6b233 771437662e59 3ba5d38184a0 5d66960056d0 9e0b65950e7f a88e93ccfa3d bf9860754054 9294990d7b3f bbe32f9b56da',
  },
  'ny27-zigeunerweisen': {
    '2026-12-15T16:38': '57ce2748cb21',
    '2026-12-20T21:07': 'daf227743209',
  },
};

/** The parts with the days filled in, and how many were. */
export function fill(parts, days = {}) {
  let filled = 0;
  const next = parts.map(p => {
    if (p.changedAt || typeof p.sha256 !== 'string') return p;
    const day = Object.keys(days).find(t => days[t].split(' ').includes(p.sha256.slice(0, 12)));
    if (!day) return p;
    filled++;
    return { ...p, changedAt: Date.parse(`${day}:00Z`) };
  });
  return { next, filled };
}

if (process.argv.includes('--selfcheck')) {
  const { default: assert } = await import('node:assert/strict');
  const [a, b, c] = ['a', 'b', 'c'].map(x => x.repeat(64));
  const { next, filled } = fill([{ label: 'A', sha256: a }, { label: 'B', sha256: b, changedAt: 7 }, { label: 'C', sha256: c }], { '2026-12-01T10:00': `${a.slice(0, 12)} ${b.slice(0, 12)}` });
  assert.deepEqual([next, filled], [[{ label: 'A', sha256: a, changedAt: Date.UTC(2026, 11, 1, 10) }, { label: 'B', sha256: b, changedAt: 7 }, { label: 'C', sha256: c }], 1],
    'an undated part whose bytes match gets its day; a dated or changed one is left alone');
  for (const days of Object.values(FIRST_POSTED)) for (const [t, shas] of Object.entries(days)) {
    assert(Date.parse(`${t}:00Z`) > Date.UTC(2026, 10, 1) && Date.parse(`${t}:00Z`) < Date.UTC(2026, 11, 31) && shas.split(' ').every(s => /^[0-9a-f]{12}$/.test(s)), 'every line reads');
  }
  console.log('aiso-part-dates self-check: ok');
  process.exit(0);
}

let sa;
try { sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? ''); }
catch { fail('FIREBASE_SERVICE_ACCOUNT_JSON is not set, or is not valid JSON. Nothing was read.'); }
const wrong = projectMismatch(sa, PROJECT_ID);
if (wrong) fail(wrong);
const { initializeApp, cert } = await import('firebase-admin/app');
const { getFirestore } = await import('firebase-admin/firestore');
initializeApp({ credential: cert(sa) });
const db = getFirestore();
const apply = process.argv.includes('--apply');
let filled = 0, blank = 0;
for (const id of Object.keys(FIRST_POSTED)) {
  const ref = db.doc(`repertoire/${id}`);
  // In a transaction: a part replaced meanwhile keeps its own new day.
  await db.runTransaction(async tx => {
    const parts = (await tx.get(ref)).get('memberParts');
    if (!Array.isArray(parts)) return [0, 0];
    const f = fill(parts, FIRST_POSTED[id]);
    if (apply && f.filled) tx.update(ref, { memberParts: f.next });
    return [f.filled, f.next.filter(p => !p.changedAt).length];
  }).then(([f, n]) => { filled += f; blank += n; });
}
console.log(`${apply ? 'Filled' : 'PREVIEW, nothing written: would fill'} ${filled} parts; ${blank} stay with no date.`);
