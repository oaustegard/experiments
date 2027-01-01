// The organ's specification: which stops it has and which pipes each key of each stop blows.
// Shared by the sound engine, the ray-traced scene and the page, so that a pipe lights up exactly when it sounds.

export const DIV = { PED: 0, HW: 1, OW: 2 };
export const DIV_NAME = ["Pedal", "Hauptwerk", "Oberwerk"];
export const RANGE = [[36, 65], [36, 89], [36, 89]];          // MIDI keys per division: pedal C–f', manuals C–f'''
export const A4 = 440;

// Werckmeister III (1691), cents from equal temperament for C, C#, D ... B, shifted so that A is 0.
const WERCK = [0, 90.225, 192.18, 294.135, 390.225, 498.045, 588.27, 696.09, 792.18, 888.27, 996.09, 1092.18];
const DEV = WERCK.map((c, i) => c - 100 * i);
export const centsOff = (midi) => DEV[((midi % 12) + 12) % 12] - DEV[9];
export const keyFreq = (midi) => A4 * 2 ** ((midi - 69) / 12 + centsOff(midi) / 1200);

// A rank sounds at 8/feet times the key's frequency. Mixtures change their ranks going up the keyboard ("breaks").
const MIXTUR = [[36, [4 / 3, 1, 2 / 3, 1 / 2]], [48, [2, 4 / 3, 1, 2 / 3]], [60, [8 / 3, 2, 4 / 3, 1]], [72, [4, 8 / 3, 2, 4 / 3]]];
const CYMBEL = [[36, [1 / 2, 1 / 3, 1 / 4]], [48, [2 / 3, 1 / 2, 1 / 3]], [60, [1, 2 / 3, 1 / 2]], [72, [4 / 3, 1, 2 / 3]], [84, [2, 4 / 3, 1]]];

// family: principal (open metal), stopped (wood or capped metal, odd harmonics), chimney (half-stopped flute),
// quintadena (narrow stopped, strong 3rd harmonic), taper (conical open flute), trumpet and krummhorn and posaune (reeds)
const S = (id, div, name, feet, family, ranks, level = 0) => ({ id, div, name, feet, family, ranks, level });
export const STOPS = [
  S("hw-bord16", 1, "Bordun", "16′", "stopped", [16], -3),
  S("hw-princ8", 1, "Principal", "8′", "principal", [8]),
  S("hw-rohr8", 1, "Rohrflöte", "8′", "chimney", [8], -2),
  S("hw-oct4", 1, "Octava", "4′", "principal", [4], -2),
  S("hw-quint", 1, "Quinta", "2⅔′", "principal", [8 / 3], -6),
  S("hw-oct2", 1, "Superoctava", "2′", "principal", [2], -5),
  S("hw-mix", 1, "Mixtur", "IV", "principal", MIXTUR, -9),
  S("hw-tromp8", 1, "Trompete", "8′", "trumpet", [8], 0),
  S("ow-ged8", 2, "Gedackt", "8′", "stopped", [8], -2),
  S("ow-quint8", 2, "Quintadena", "8′", "quintadena", [8], -5),
  S("ow-princ4", 2, "Principal", "4′", "principal", [4], -3),
  S("ow-nasat", 2, "Nasat", "2⅔′", "taper", [8 / 3], -7),
  S("ow-gems2", 2, "Gemshorn", "2′", "taper", [2], -7),
  S("ow-sesq", 2, "Sesquialtera", "II", "principal", [8 / 3, 8 / 5], -6),
  S("ow-cymb", 2, "Cymbel", "III", "principal", CYMBEL, -12),
  S("ow-krumm8", 2, "Krummhorn", "8′", "krummhorn", [8], -3),
  S("pd-princ16", 0, "Principalbass", "16′", "principal", [16], 1),
  S("pd-sub16", 0, "Subbass", "16′", "stopped", [16], 0),
  S("pd-oct8", 0, "Octavbass", "8′", "principal", [8], 0),
  S("pd-chor4", 0, "Choralbass", "4′", "principal", [4], -3),
  S("pd-pos16", 0, "Posaune", "16′", "posaune", [16], 2),
  S("pd-tromp8", 0, "Trompete", "8′", "trumpet", [8], 0),
  S("couple", 1, "OW an HW", "", "coupler", []),             // Hauptwerk keys also play the Oberwerk's stops
  S("zimbel", 2, "Zimbelstern", "", "star", []),             // a turning star on the case that strikes small bells
];
export const STOP = Object.fromEntries(STOPS.map((s, i) => [s.id, Object.assign(s, { index: i })]));

export function ranksAt(stop, key) {                         // feet of every pipe that one key of this stop blows
  if (!stop.ranks.length || typeof stop.ranks[0] === "number") return stop.ranks;
  let r = stop.ranks[0][1];
  for (const [from, ranks] of stop.ranks) if (key >= from) r = ranks;
  return r;
}

// Every pipe in the instrument: {i, stop, div, key, rank, feet, freq, family, level}. Length 1368.
export const PIPES = [];
export const PIPES_OF = {};                                  // PIPES_OF[stopId][key] -> array of pipe indices
for (const s of STOPS) {
  const t = (PIPES_OF[s.id] = {});
  if (!s.ranks.length) continue;
  for (let key = RANGE[s.div][0]; key <= RANGE[s.div][1]; key++)
    t[key] = ranksAt(s, key).map((feet, rank) => PIPES.push({ i: PIPES.length, stop: s.id, div: s.div, key, rank, feet, freq: keyFreq(key) * 8 / feet, family: s.family, level: s.level }) - 1);
}
