// Who wears what: each person's garments, hair, beard and hat in the Unity game's shapes (People/Looks.cs), chosen once from
// who they are (their name for the keepers and the story's people, their kind of visitor, their age) and the look they had
// already (npcs.js dress(): its skin, hair, shirt, trousers and hat colours, whether they wear a hat or a beard), by a hash
// of their key: the same person is always the same, and no draw of the people's own random numbers is taken. The result is
// look.folk, plain values people-mesh.js builds from.
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); return (h ^ (h >>> 13)) >>> 0; };
const lift = (c, k) => (Math.min(255, Math.round(((c >> 16) & 255) * k)) << 16) | (Math.min(255, Math.round(((c >> 8) & 255) * k)) << 8) | Math.min(255, Math.round((c & 255) * k));
const draws = (key) => { let a = hash(key); return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

// the Unity game's own eight, by the names they have here too
const GUS = { broad: 1.13, deep: 1.1, belly: 0.85, arms: 1.12, skin: 0xc58a68, hair: 0xa9a49a, shirt: 0xa8402f, plaid: 0x5c2a2a, pants: 0x55523f, boot: 0x4d3627, braces: 0x2b3a3a, hairs: 'short', beard: 'full', sleeves: 'rolled' };
const JOSIE = { broad: 0.88, deep: 0.92, hips: 0.3, arms: 0.8, woman: true, skin: 0xd69c78, hair: 0x7a4a2c, shirt: 0x5f8a56, pants: 0x41566e, boot: 0x7a4a34, overCol: 0xd0ae78, hairs: 'tail', over: 'apron', sleeves: 'short' };
const TAUNO = { broad: 0.95, deep: 0.92, belly: 0.18, arms: 0.9, skin: 0xc79676, hair: 0xb9b4aa, shirt: 0x8d9aa0, pants: 0x3c3f3f, boot: 0x4a3326, overCol: 0x8a6440, hat: 0xc79a3c, hatFront: 0xe9dfc6, band: 0x3f6a45, hairs: 'short', hats: 'seed', over: 'coat', pin: 1 };
const MARLYS = { broad: 0.96, deep: 1.02, belly: 0.35, hips: 0.6, arms: 0.88, woman: true, skin: 0xd2a083, hair: 0xc9c5bb, shirt: 0xe6dcc6, pants: 0x4c4a55, boot: 0x5a4236, overCol: 0x87506a, hairs: 'bun', over: 'cardigan' };
const HAP = { belly: 0.4, skin: 0xb97f5e, hair: 0xd6d1c5, shirt: 0x4f6b52, pants: 0x5d5340, boot: 0x4a3326, overCol: 0xb99a62, hat: 0x7a6547, band: 0x33302b, hairs: 'short', beard: 'moustache', hats: 'felt', over: 'vest' };
const TASHA = { broad: 0.9, deep: 0.94, hips: 0.3, arms: 0.84, woman: true, skin: 0x9a6446, hair: 0x2c2424, shirt: 0x3f7f98, pants: 0x6e664c, boot: 0x5a4030, belt: 0x33302b, hairs: 'braid', sleeves: 'rolled' };
const WADE = { broad: 1.07, deep: 1.02, belly: 0.15, arms: 1.04, skin: 0xc08a66, hair: 0x4a3b30, shirt: 0xc9c6ba, pants: 0x46596d, boot: 0x6a4a34, overCol: 0x2f4252, hat: 0x7a4238, hairs: 'short', hats: 'ball', over: 'jacket' };
const RANGER = { shirt: 0xb5aa8a, pants: 0x4a5a41, boot: 0x4d3627, belt: 0x3a2a1e, hat: 0xc3a976, band: 0x5a3b28, hats: 'ranger', sleeves: 'long', badge: 1, over: null, plaid: 0, braces: 0 };
const W = { woman: true, broad: 0.92, deep: 0.96, arms: 0.86, hips: 0.4 };

const NAMED = {
  // the keepers with a place of their own (outfitters.js)
  'Gus Lindgren': GUS,
  'Ruth Aho': { ...W, belly: 0.4, hips: 0.6, skin: 0xd2a083, hair: 0xa9a29a, shirt: 0xd9cdb2, pants: 0x4a4a52, overCol: 0x5f7d93, over: 'apron', sleeves: 'rolled', hairs: 'bun' },
  'Bev Kangas': { ...W, belly: 0.2, skin: 0xcf9a78, hair: 0x9a8f84, shirt: 0x5a7a8a, plaid: 0x2f4452, pants: 0x4f4a3c, overCol: 0x8a7a4c, over: 'vest', sleeves: 'rolled', hairs: 'bob' },
  'Arvid Strand': { broad: 0.98, belly: 0.15, skin: 0xb98260, hair: 0xd9d5cb, shirt: 0x6f7f8a, pants: 0x4a4234, overCol: 0x6d5a3a, hat: 0x4f4a3c, band: 0x2b2622, over: 'vest', hats: 'felt', beard: 'full', hairs: 'short' },
  'Lise Thibodeau': { ...W, hips: 0.25, broad: 0.88, skin: 0xd29a74, hair: 0x4a2f20, shirt: 0xb4553a, plaid: 0x3a3038, pants: 0x41566e, sleeves: 'rolled', hairs: 'braid' },
  'Leon Kastelic': { broad: 0.96, deep: 0.94, skin: 0xc79070, hair: 0x7d766c, shirt: 0xd8d6cb, pants: 0x4b5560, overCol: 0x567a66, over: 'jacket', beard: 'moustache', hairs: 'fringe' },
  'Hal Vukelich': { broad: 1.05, belly: 0.5, skin: 0xc08a68, hair: 0xe0dcd2, shirt: 0x7f3a34, plaid: 0x35302e, pants: 0x3f434a, overCol: 0x6b5a3e, hat: 0x3f5a46, hatFront: 0xe6dcc6, band: 0xc8452e, over: 'coat', hats: 'seed', beard: 'full', hairs: 'short' },
  'Joanne Kauppi': { ...W, belly: 0.25, hips: 0.5, skin: 0xd6a486, hair: 0xb08a58, shirt: 0xe6dcc6, pants: 0x4c5a6a, overCol: 0xb98a3e, over: 'cardigan', hairs: 'bob' },
  'René Belanger': { broad: 1.1, deep: 1.06, belly: 0.4, arms: 1.1, skin: 0xb87e5c, hair: 0x3a2c22, shirt: 0x5b7a52, plaid: 0x26342c, pants: 0x4a4436, braces: 0x5a2f28, hat: 0x3a3f46, hats: 'ball', beard: 'full', sleeves: 'rolled', hairs: 'short' },
  'Myrna Sether': { ...W, broad: 0.88, hips: 0.35, skin: 0xd8aa8c, hair: 0xdcd8cf, shirt: 0xc9d0d0, pants: 0x3f4248, overCol: 0x54707a, over: 'cardigan', hairs: 'bun' },
  'Merle Ostrom': { broad: 0.97, deep: 0.95, skin: 0xbd8763, hair: 0x9a938a, shirt: 0xa99a70, pants: 0x4c5240, hat: 0x5d6a4a, band: 0x2f3a2a, hats: 'felt', beard: 'moustache', hairs: 'short' },
  'Inga Bratvold': { ...W, belly: 0.3, hips: 0.6, skin: 0xdcae90, hair: 0xd9cfae, shirt: 0x4f6f96, pants: 0x50505a, overCol: 0xd8ccb0, over: 'apron', sleeves: 'short', hairs: 'braid' },
  'Norm Kovach': { broad: 1.1, deep: 1.1, belly: 0.75, skin: 0xc48c6c, hair: 0x8a847a, shirt: 0x9a9f9c, pants: 0x3f434a, overCol: 0x59603f, hat: 0x8a3a2a, over: 'jacket', hats: 'ball', beard: 'moustache', hairs: 'short' },
  'Thea Lundeen': { ...W, hips: 0.25, broad: 0.88, skin: 0xd8a27e, hair: 0xc39a5c, shirt: 0xe0d6bc, pants: 0x5a6a4c, overCol: 0x3f7a78, over: 'vest', sleeves: 'short', hairs: 'tail' },
};
const CAST = { // the story's people (story-data/cast.js)
  josie: JOSIE, tauno: TAUNO, marlys: MARLYS, hap: HAP, tasha: TASHA, wade: WADE,
  len: { over: 'jacket', overCol: 0x4a5f7a, shirt: 0xb8ae96, hats: 'ball', beard: 'moustache', belly: 0.3 }, mary: { over: 'cardigan', overCol: 0x8a6a8a, shirt: 0xe6dcc6, hairs: 'bob', belly: 0.3 },
  brekke: { over: 'jacket', overCol: 0x455a70, shirt: 0xe6e2d6, hairs: 'fringe', hats: null, belly: 0.3 }, sheila: { over: null, sleeves: 'rolled', shirt: 0xa83a2a, hairs: 'tail' }, rick: { over: 'vest', hats: 'felt', beard: 'full' },
  nate: { sleeves: 'short', over: null, hats: 'ball', beard: null }, aili: { over: 'cardigan', overCol: 0x7a5a4a, shirt: 0xe0d6bc, hairs: 'bun' }, jon: { sleeves: 'rolled', hats: 'ball', braces: 0x3a3228, over: null, beard: 'full' },
  liisa: { sleeves: 'short', over: null, hairs: 'tail' }, gord: { plaid: 0x33302b, hats: 'ball', beard: 'full', over: null, belly: 0.6, broad: 1.1 }, danielle: { ...RANGER, hairs: 'braid' },
  carol: { over: 'apron', overCol: 0xcdbd96, sleeves: 'rolled', hairs: 'bob' }, bob: { over: 'vest', overCol: 0x7d7452, hats: 'seed', hatFront: 0xe6dcc6, beard: null }, frank: { over: null, sleeves: 'long', shirt: 0x8a8f90, beard: 'moustache', hats: null, hairs: 'fringe' },
  denny: { over: 'cardigan', overCol: 0x5a6f8a, shirt: 0xd8d2c2, hats: 'ball', beard: null }, tom: RANGER, dan: { over: 'jacket', overCol: 0x3f6a52, shirt: 0xc9c6ba, beard: null, hats: null }, maggie: { over: 'vest', overCol: 0x8a7a58, shirt: 0x9a5a4a, hairs: 'bob' },
};
const FIRST = { Josie: 'josie', Tauno: 'tauno', Marlys: 'marlys', Hap: 'hap', Tasha: 'tasha', Carl: 'brekke', Jon: 'jon' };

const COAT = [0x8a6440, 0x5f6448, 0x4a5560, 0x7a5a3a], JACKET = [0x2f4252, 0x4a5a3a, 0x7a3a30, 0x3f6a72, 0xb07a34, 0x55505e], CARD = [0x87506a, 0x54707a, 0xa8823e, 0x6a7a58, 0x8a5a4a], VEST = [0xb99a62, 0x6d6a4a, 0x7a6547, 0x4f6a72, 0x8a5a3a], APRON = [0xd0ae78, 0x5f7d93, 0x7d8a68, 0xc9bda0], CHECK = [0x2f2a30, 0x33402f, 0x2c3a4a, 0x4a2a28];
const PALE = [0xe6dcc6, 0xc9c6ba, 0xb8c0be, 0xd0c4a4], TEE = [0x5f8a56, 0xc8683c, 0x4a7a96, 0xd8c48a, 0xa84a4a, 0x7d8a98, 0xe0d8c4], BRIGHT = [0xa8402f, 0x4f7a58, 0x4a6f92, 0xb88a3e, 0x8a5a72, 0x6f8a92, 0x9a6a48];

export function folkFor(look, { key, name = '', role = 'party', manner = null, young = false } = {}) {
  if (!look || look.folk) return look;
  const r = draws(`folk:${key}`), pick = (l) => l[Math.floor(r() * l.length)], v = look.voice || {}, w = look.wear || {}, woman = !!v.female, old = v.age === 'old', kid = v.age === 'kid' || role === 'kid', bearded = look.beard !== look.skin && !woman && !kid;
  const f = { woman, skin: look.skin, hair: look.hair, shirt: look.shirt, pants: lift(look.pants, 1.4), boot: look.boot, hat: look.hat, band: look.band, pfd: look.pfd,
    broad: (woman ? 0.86 : 0.94) + r() * 0.16, deep: 0.92 + r() * 0.14, belly: old || r() < 0.3 ? r() * 0.7 : r() * 0.15, hips: woman ? 0.25 + r() * 0.4 : 0, arms: woman ? 0.82 + r() * 0.06 : 0.94 + r() * 0.12, head: 1,
    hairs: woman ? pick(old ? ['bun', 'bob', 'bob', 'braid'] : ['tail', 'braid', 'bob', 'bun', 'tail']) : old ? pick(['short', 'fringe', 'fringe']) : 'short', beard: bearded ? pick(['full', 'moustache', 'full']) : null, hats: w.hat ? pick(['ball', 'felt', old ? 'seed' : 'ball']) : null, over: null, sleeves: 'long', plaid: 0 };
  if (f.hats === 'ball' || f.hats === 'seed') { f.hat = pick([0x7a4238, 0x3a4a5a, 0x4f6a4a, 0xb08a3a, 0x5a5a5e, look.hat]); if (f.hats === 'seed' || r() < 0.4) f.hatFront = 0xe9dfc6; }
  // what they put on: a shirt of a brighter cloth than the paddler's shade of it, checks, a T-shirt, something over it
  const dress = (kinds) => {
    const k = pick(kinds); f.shirt = pick([...BRIGHT, look.shirt]);
    if (k === 'tee') { f.sleeves = 'short'; f.shirt = pick(TEE); } else if (k === 'rolled') f.sleeves = 'rolled'; else if (k === 'plaid') { f.plaid = pick(CHECK); f.sleeves = pick(['rolled', 'long']); }
    else if (k === 'braces') { f.plaid = pick(CHECK); f.sleeves = 'rolled'; f.braces = pick([0x2b3a3a, 0x5a2f28, 0x3a3228]); }
    else if (k !== 'shirt') { f.over = k; f.shirt = pick(k === 'vest' ? [...BRIGHT, ...PALE] : PALE); f.overCol = pick({ coat: COAT, jacket: JACKET, cardigan: CARD, vest: VEST, apron: APRON }[k]); if (k === 'apron') { f.sleeves = pick(['short', 'rolled']); f.shirt = pick(BRIGHT); } if (k === 'vest') f.sleeves = pick(['rolled', 'long']); }
  };
  if (kid) { Object.assign(f, { broad: 0.86, deep: 0.92, belly: 0.1, hips: 0, arms: 0.86, head: 1.2, hairs: woman ? pick(['tail', 'braid', 'bob']) : 'short', beard: null, hats: w.hat ? 'ball' : null }); dress(['tee', 'tee', 'plaid', 'jacket']); }
  else if (role === 'keeper') dress(woman ? ['cardigan', 'apron', 'vest', 'plaid'] : manner === 'keen' ? ['tee', 'plaid', 'vest'] : ['braces', 'coat', 'vest', 'plaid', 'cardigan', 'jacket']);
  else if (role === 'ranger') Object.assign(f, RANGER);
  else if (role === 'guide' || role === 'fishguide') { dress(['vest']); if (f.hats) f.hats = pick(['felt', 'ball']); }
  else if (role === 'photographer' || role === 'birder') { dress(['vest', 'jacket', 'vest']); if (f.hats) f.hats = 'felt'; }
  else if (role === 'oldtimer') dress(['braces', 'coat', 'braces', 'cardigan']);
  else if (role === 'crew') { f.sleeves = 'rolled'; f.shirt = 0x8a9468; f.hat = 0x55583a; if (f.hats) f.hats = 'ball'; f.hatFront = 0; }
  else if (role === 'cook') { dress(['apron']); f.shirt = 0xd8d4c8; f.overCol = pick([0xe6e2d6, 0x5f7d93, 0xc98a5a]); }
  else if (role === 'mail') { dress(['jacket']); f.overCol = 0x3a506c; f.shirt = 0x9fb0c0; f.hat = 0x2f3a4a; if (f.hats) f.hats = 'ball'; }
  else if (role === 'extra') dress(woman ? ['cardigan', 'rolled', 'plaid', 'vest'] : old ? ['coat', 'braces', 'jacket', 'vest'] : ['jacket', 'plaid', 'rolled', 'vest']);
  else dress(old ? ['plaid', 'vest', 'jacket', 'shirt'] : young ? ['tee', 'tee', 'rolled'] : ['tee', 'rolled', 'plaid', 'plaid', 'jacket', 'vest', 'shirt']);
  // the ones with a look of their own
  const id = (/(?:^|:)(?:cast|field):([a-z]+)/.exec(String(key)) || [])[1] || FIRST[String(name).split(' ')[0]], own = role === 'keeper' ? NAMED[name] : CAST[id];
  if (own) Object.assign(f, { hats: null, plaid: 0, braces: 0, hatFront: 0, over: null, sleeves: 'long', beard: null, belly: 0 }, role === 'keeper' ? {} : { shirt: look.shirt, hat: look.hat, hair: look.hair }, own);
  if (own && own.pants) f.pants = lift(own.pants, 1.15); // (this game's shade is deeper than that one's)
  if (f.hats && f.hairs === 'bun') f.hairs = woman ? 'braid' : 'short'; // (nothing stands up through a hat)
  for (const k of ['broad', 'deep', 'belly', 'hips', 'arms']) if (f[k] != null) f[k] = Math.round(f[k] * 100) / 100;
  look.folk = f; return look;
}
