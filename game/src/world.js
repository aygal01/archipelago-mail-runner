// world.js — the archipelago: islands, airstrips, towns, landmarks, the
// 30 named mail missions, the six unlockable aircraft, weather presets,
// achievements and difficulty levels. Pure data plus small lookups; the
// flight model and renderer read this and never mutate it.

// Deterministic hash noise so every pilot sees the same coastline.
export function hashNoise(n) {
  let x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function seededRandom(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Twelve islands on a chart roughly 24 km across. x = metres east,
// z = metres north. Each island carries one airstrip (heading in degrees),
// a town, a peak height and a palette so no two landfalls look alike.
export const ISLANDS = [
  { id: 'brine',    name: 'Brine Cay',      x: 0,      z: 0,      r: 1500, peak: 180, hue: 96,  strip: { heading: 90,  length: 620, name: 'Brine Cay Strip' },    town: 'Saltmarket',   landmark: 'lighthouse' },
  { id: 'tumbrel',  name: 'Tumbrel Isle',   x: 5200,   z: 2600,   r: 1900, peak: 420, hue: 110, strip: { heading: 40,  length: 700, name: 'Tumbrel Field' },      town: 'Copperwick',   landmark: 'volcano' },
  { id: 'saffron',  name: 'Saffron Shoal',  x: -4800,  z: 3400,   r: 1300, peak: 120, hue: 78,  strip: { heading: 130, length: 540, name: 'Saffron Shoal Strip' }, town: 'Marigold Bay', landmark: 'windmill' },
  { id: 'gannet',   name: 'Gannet Rock',    x: 2600,   z: 7200,   r: 1100, peak: 520, hue: 130, strip: { heading: 175, length: 480, name: 'Gannet Rock Perch' },   town: 'Cliffhaven',   landmark: 'lighthouse' },
  { id: 'vesper',   name: 'Vesper Atoll',   x: -2600,  z: 8200,   r: 2100, peak: 90,  hue: 88,  strip: { heading: 85,  length: 760, name: 'Vesper Atoll Airfield' }, town: 'Lantern Town', landmark: 'pagoda' },
  { id: 'kestrel',  name: 'Kestrel Island', x: 8600,   z: 6800,   r: 1700, peak: 610, hue: 118, strip: { heading: 320, length: 640, name: 'Kestrel Ridge Strip' },  town: 'Hawkspur',     landmark: 'castle' },
  { id: 'marrow',   name: 'Marrow Fen',     x: -8200,  z: -1800,  r: 1800, peak: 140, hue: 70,  strip: { heading: 60,  length: 580, name: 'Marrow Fen Strip' },     town: 'Reedwater',    landmark: 'windmill' },
  { id: 'orchard',  name: 'Orchard Isle',   x: 4200,   z: -4600,  r: 2000, peak: 300, hue: 100, strip: { heading: 10,  length: 720, name: 'Orchard Isle Field' },   town: 'Pommelo',      landmark: 'pagoda' },
  { id: 'sable',    name: 'Sable Cay',      x: -3600,  z: -5600,  r: 1200, peak: 240, hue: 140, strip: { heading: 210, length: 500, name: 'Sable Cay Strip' },      town: 'Inkport',      landmark: 'lighthouse' },
  { id: 'harpoon',  name: 'Harpoon Reef',   x: 9800,   z: -1200,  r: 1400, peak: 200, hue: 92,  strip: { heading: 95,  length: 600, name: 'Harpoon Reef Strip' },   town: 'Whalebone',    landmark: 'castle' },
  { id: 'cinder',   name: 'Cinder Peak',    x: 1200,   z: 11800,  r: 2300, peak: 940, hue: 24,  strip: { heading: 150, length: 680, name: 'Cinder Peak Field' },    town: 'Ashfall',      landmark: 'volcano' },
  { id: 'pearl',    name: 'Pearl Lagoon',   x: -7600,  z: 6400,   r: 1600, peak: 160, hue: 84,  strip: { heading: 265, length: 660, name: 'Pearl Lagoon Strip' },   town: 'Oyster Row',   landmark: 'pagoda' },
];

export function islandById(id) {
  return ISLANDS.find((i) => i.id === id) || ISLANDS[0];
}

// Coastline ring for an island: 28 points, radius wobbled by hash noise so
// bays and headlands are stable between visits and between screenshots.
export function coastline(island) {
  const pts = [];
  const seed = island.x * 0.013 + island.z * 0.017;
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    const wobble = 0.72 + 0.45 * hashNoise(seed + k * 3.7) + 0.14 * Math.sin(a * 3 + seed);
    pts.push({ x: island.x + Math.cos(a) * island.r * wobble, z: island.z + Math.sin(a) * island.r * wobble });
  }
  return pts;
}

// Terrain height in metres at a chart position: a smooth cone per island
// with a flattened shelf where the airstrip and town sit.
export function terrainHeight(x, z) {
  let h = 0;
  for (const isl of ISLANDS) {
    const dx = x - isl.x, dz = z - isl.z;
    const d = Math.hypot(dx, dz);
    if (d < isl.r * 1.25) {
      const t = Math.max(0, 1 - d / (isl.r * 1.05));
      let cone = isl.peak * t * t * (3 - 2 * t);
      const shelf = Math.max(0, 1 - d / (isl.r * 0.42));
      cone = cone * (1 - shelf * 0.92) + 14 * shelf;
      if (cone > h) h = cone;
    }
  }
  return h;
}

export function nearestIsland(x, z) {
  let best = ISLANDS[0], bestD = Infinity;
  for (const isl of ISLANDS) {
    const d = Math.hypot(x - isl.x, z - isl.z);
    if (d < bestD) { bestD = d; best = isl; }
  }
  return { island: best, distance: bestD };
}

// Six aircraft, unlocked with mail stamps. Faster hulls carry more cargo
// and burn more fuel; the little Petrel forgives almost any landing.
export const AIRCRAFT = [
  { id: 'petrel',  name: 'Petrel P-1',      kind: 'trainer biplane',  topSpeed: 62,  stall: 17, climb: 7.5,  turn: 0.85, fuelTank: 90,  cargoKg: 60,  stamps: 0,  paint: '#e4572e', accent: '#f7d154' },
  { id: 'kittiwake', name: 'Kittiwake K-2', kind: 'mail monoplane',   topSpeed: 78,  stall: 20, climb: 9.0,  turn: 0.95, fuelTank: 130, cargoKg: 140, stamps: 4,  paint: '#1d7a8c', accent: '#f4f1de' },
  { id: 'albatross', name: 'Albatross A-7', kind: 'long-range hauler', topSpeed: 94, stall: 23, climb: 10.5, turn: 0.8,  fuelTank: 220, cargoKg: 320, stamps: 10, paint: '#31517d', accent: '#e4572e' },
  { id: 'swiftlet', name: 'Swiftlet S-3',   kind: 'racing courier',   topSpeed: 118, stall: 26, climb: 13.0, turn: 1.2,  fuelTank: 110, cargoKg: 80,  stamps: 16, paint: '#7a1f3d', accent: '#f7d154' },
  { id: 'pelican', name: 'Pelican PL-9',    kind: 'cargo seaplane',   topSpeed: 86,  stall: 19, climb: 8.0,  turn: 0.7,  fuelTank: 260, cargoKg: 520, stamps: 24, paint: '#2e6b34', accent: '#f4f1de' },
  { id: 'comet',   name: 'Comet C-12',      kind: 'night express',    topSpeed: 136, stall: 29, climb: 15.5, turn: 1.05, fuelTank: 180, cargoKg: 160, stamps: 34, paint: '#232946', accent: '#7fe7dc' },
];

// Weather presets: wind vector, turbulence, visibility, precipitation and
// the time-of-day the sortie starts at. Missions pick one; free flight can
// cycle them with the weather key.
export const WEATHER = {
  dawn:   { name: 'Dawn calm',     windDir: 80,  windSpeed: 3,  turbulence: 0.1, fog: 0.12, rain: 0,    hour: 6.4 },
  noon:   { name: 'Trade-wind noon', windDir: 110, windSpeed: 6, turbulence: 0.25, fog: 0.05, rain: 0,   hour: 12.2 },
  golden: { name: 'Golden hour',   windDir: 250, windSpeed: 4,  turbulence: 0.15, fog: 0.18, rain: 0,    hour: 18.1 },
  squall: { name: 'Squall line',   windDir: 300, windSpeed: 13, turbulence: 0.9, fog: 0.45, rain: 0.7,  hour: 15.6 },
  storm:  { name: 'Cinder storm',  windDir: 330, windSpeed: 19, turbulence: 1.5, fog: 0.62, rain: 1,    hour: 17.3 },
  night:  { name: 'Moonlit night', windDir: 60,  windSpeed: 4,  turbulence: 0.12, fog: 0.22, rain: 0,    hour: 22.4 },
  fogbank:{ name: 'Fog bank',      windDir: 140, windSpeed: 5,  turbulence: 0.2, fog: 0.85, rain: 0.15, hour: 8.0 },
};

// Thirty named missions. kind: deliver (land at destination), rings (thread
// every gate then land), drop (release cargo over the marked zone), photo
// (fly low over the landmark), rescue (land on the short strip, gently),
// timed (beat the clock). par is seconds for a gold stamp.
export const MISSIONS = [
  { id: 'm01', name: 'First Post to Tumbrel',     kind: 'deliver', from: 'brine',   to: 'tumbrel',  cargo: 'a sack of love letters', kg: 25,  weather: 'dawn',   par: 240, reward: 120 },
  { id: 'm02', name: 'Marigolds for Saffron',     kind: 'deliver', from: 'brine',   to: 'saffron',  cargo: 'seed packets',           kg: 18,  weather: 'noon',   par: 230, reward: 120 },
  { id: 'm03', name: 'Brine Cay Ring School',     kind: 'rings',   from: 'brine',   to: 'brine',    cargo: 'practice ballast',       kg: 10,  weather: 'dawn',   par: 180, reward: 150, rings: 6 },
  { id: 'm04', name: 'Copperwick Tool Drop',      kind: 'drop',    from: 'tumbrel', to: 'gannet',   cargo: 'a crate of wrenches',    kg: 70,  weather: 'noon',   par: 260, reward: 170 },
  { id: 'm05', name: 'Lantern Festival Lights',   kind: 'deliver', from: 'vesper',  to: 'pearl',    cargo: 'paper lanterns',         kg: 30,  weather: 'golden', par: 300, reward: 180 },
  { id: 'm06', name: 'Photo Run: Gannet Light',   kind: 'photo',   from: 'brine',   to: 'gannet',   cargo: 'a plate camera',         kg: 12,  weather: 'noon',   par: 300, reward: 180 },
  { id: 'm07', name: 'Hawkspur Medicine Run',     kind: 'deliver', from: 'tumbrel', to: 'kestrel',  cargo: 'quinine and bandages',   kg: 40,  weather: 'noon',   par: 280, reward: 200 },
  { id: 'm08', name: 'Reedwater Rescue',          kind: 'rescue',  from: 'brine',   to: 'marrow',   cargo: 'a doctor and her bag',   kg: 85,  weather: 'fogbank', par: 320, reward: 240 },
  { id: 'm09', name: 'Pommelo Harvest Express',   kind: 'timed',   from: 'orchard', to: 'brine',    cargo: 'ripe pomelos',           kg: 90,  weather: 'noon',   par: 210, reward: 220 },
  { id: 'm10', name: 'Inkport Night Mail',        kind: 'deliver', from: 'brine',   to: 'sable',    cargo: 'the evening edition',    kg: 35,  weather: 'night',  par: 280, reward: 240 },
  { id: 'm11', name: 'Whalebone Ring Circuit',    kind: 'rings',   from: 'harpoon', to: 'harpoon',  cargo: 'ballast sand',           kg: 15,  weather: 'golden', par: 200, reward: 230, rings: 8 },
  { id: 'm12', name: 'Ashfall Ash Samples',       kind: 'deliver', from: 'cinder',  to: 'vesper',   cargo: 'sealed ash jars',        kg: 45,  weather: 'squall', par: 340, reward: 280 },
  { id: 'm13', name: 'Oyster Row Pearls',         kind: 'timed',   from: 'pearl',   to: 'vesper',   cargo: 'a strongbox of pearls',  kg: 20,  weather: 'golden', par: 220, reward: 260 },
  { id: 'm14', name: 'Cliffhaven Supply Drop',    kind: 'drop',    from: 'gannet',  to: 'gannet',   cargo: 'lamp oil barrels',       kg: 110, weather: 'squall', par: 240, reward: 280 },
  { id: 'm15', name: 'The Long Way to Kestrel',   kind: 'deliver', from: 'brine',   to: 'kestrel',  cargo: 'a wedding dress',        kg: 22,  weather: 'noon',   par: 420, reward: 320 },
  { id: 'm16', name: 'Photo Run: Cinder Crater',  kind: 'photo',   from: 'vesper',  to: 'cinder',   cargo: 'a plate camera',         kg: 12,  weather: 'dawn',   par: 340, reward: 300 },
  { id: 'm17', name: 'Sable Cay Storm Post',      kind: 'deliver', from: 'sable',   to: 'brine',    cargo: 'storm warnings',         kg: 16,  weather: 'storm',  par: 320, reward: 340 },
  { id: 'm18', name: 'Marrow Fen Frog Census',    kind: 'photo',   from: 'marrow',  to: 'marrow',   cargo: 'a census notebook',      kg: 8,   weather: 'fogbank', par: 200, reward: 240 },
  { id: 'm19', name: 'Grand Archipelago Circuit', kind: 'rings',   from: 'brine',   to: 'vesper',   cargo: 'the golden post horn',   kg: 14,  weather: 'golden', par: 480, reward: 450, rings: 10 },
  { id: 'm20', name: 'Harpoon Heavy Freight',     kind: 'deliver', from: 'harpoon', to: 'orchard',  cargo: 'iron anchor chain',      kg: 240, weather: 'noon',   par: 360, reward: 380 },
  { id: 'm21', name: 'Midnight Comet Trial',      kind: 'timed',   from: 'vesper',  to: 'kestrel',  cargo: 'urgent dispatches',      kg: 28,  weather: 'night',  par: 300, reward: 420 },
  { id: 'm22', name: 'Gannet Rock Rescue',        kind: 'rescue',  from: 'tumbrel', to: 'gannet',   cargo: 'a splint kit',           kg: 60,  weather: 'squall', par: 300, reward: 400 },
  { id: 'm23', name: 'Saffron Spice Caravan',     kind: 'deliver', from: 'saffron', to: 'pearl',    cargo: 'saffron and vanilla',    kg: 55,  weather: 'noon',   par: 330, reward: 360 },
  { id: 'm24', name: 'Cinder Peak Ring of Fire',  kind: 'rings',   from: 'cinder',  to: 'cinder',   cargo: 'heat-proof ballast',     kg: 20,  weather: 'golden', par: 260, reward: 440, rings: 9 },
  { id: 'm25', name: 'Fog Bank Blind Landing',    kind: 'deliver', from: 'pearl',   to: 'brine',    cargo: 'blind-landing charts',   kg: 18,  weather: 'fogbank', par: 400, reward: 460 },
  { id: 'm26', name: 'Pelican Bulk Run',          kind: 'deliver', from: 'orchard', to: 'harpoon',  cargo: 'a whole orchard press',  kg: 420, weather: 'dawn',   par: 420, reward: 520 },
  { id: 'm27', name: 'Storm Chaser Dispatch',     kind: 'timed',   from: 'brine',   to: 'cinder',   cargo: 'barometer readings',     kg: 15,  weather: 'storm',  par: 380, reward: 560 },
  { id: 'm28', name: 'Lantern Town Grand Tour',   kind: 'photo',   from: 'vesper',  to: 'vesper',   cargo: 'tourist postcards',      kg: 10,  weather: 'golden', par: 280, reward: 420 },
  { id: 'm29', name: 'The Hundred-Mile Post',     kind: 'deliver', from: 'sable',   to: 'cinder',   cargo: 'the royal mail',         kg: 65,  weather: 'dawn',   par: 640, reward: 700 },
  { id: 'm30', name: 'Archipelago Postmaster',    kind: 'rings',   from: 'brine',   to: 'brine',    cargo: 'the postmaster seal',    kg: 12,  weather: 'night',  par: 360, reward: 800, rings: 12 },
];

export const ACHIEVEMENTS = [
  { id: 'first-flight', name: 'First Post',        hint: 'Complete any mission' },
  { id: 'greased',      name: 'Greased It',        hint: 'Land with an S grade' },
  { id: 'ring-master',  name: 'Ring Master',       hint: 'Thread 25 rings in total' },
  { id: 'night-owl',    name: 'Night Owl',         hint: 'Finish a night mission' },
  { id: 'storm-rider',  name: 'Storm Rider',       hint: 'Finish a storm mission' },
  { id: 'heavy-hauler', name: 'Heavy Hauler',      hint: 'Deliver 300 kg or more' },
  { id: 'century',      name: 'Century Club',      hint: 'Reach 100 m/s ground speed' },
  { id: 'low-and-slow', name: 'Low and Slow',      hint: 'Fly 30 s below 60 m over land' },
  { id: 'island-hopper', name: 'Island Hopper',    hint: 'Land on 6 different islands' },
  { id: 'full-chart',   name: 'Full Chart',        hint: 'Land on all 12 islands' },
  { id: 'fuel-miser',   name: 'Fuel Miser',        hint: 'Land with 60% fuel left on a timed run' },
  { id: 'dead-stick',   name: 'Dead Stick',        hint: 'Land safely with an empty tank' },
  { id: 'photo-finish', name: 'Photo Finish',      hint: 'Take 5 landmark photos' },
  { id: 'drop-zone',    name: 'Dead Centre',       hint: 'Drop cargo within 25 m of the mark' },
  { id: 'postmaster',   name: 'Postmaster',        hint: 'Complete all 30 missions' },
  { id: 'untouchable',  name: 'Untouchable',       hint: '10 missions without damage' },
];

export const DIFFICULTIES = [
  { id: 'breeze', name: 'Breeze',  blurb: 'gentle stalls, forgiving landings', damageScale: 0.5, windScale: 0.6, scoreScale: 1 },
  { id: 'trade',  name: 'Trade Wind', blurb: 'the honest archipelago',         damageScale: 1,   windScale: 1,   scoreScale: 1.5 },
  { id: 'gale',   name: 'Gale',    blurb: 'hard stalls, harder ground',       damageScale: 1.6, windScale: 1.4, scoreScale: 2.2 },
];

export const KIND_LABEL = {
  deliver: 'DELIVERY', rings: 'RING COURSE', drop: 'CARGO DROP',
  photo: 'PHOTO RUN', rescue: 'RESCUE', timed: 'TIMED EXPRESS',
};
