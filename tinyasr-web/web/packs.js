// Which weight pack recognizes which language. The codes here are the ones pages use (ISO 639-1, as Whisper);
// CODE has the name the pack itself uses when that differs. Packs are named after their languages upstream.
const PACKS = {
  "en-ru-uk": "en ru uk", "en-es-it-pt": "es it pt", "fr-de": "fr de", "nl-sv-no-da-is-af": "nl sv no nn da is af",
  "pl-cs-sk": "pl cs sk", "bg-sr-hr-bs-sl-mk": "bg sr hr bs sl mk", "hu-fi-et": "hu fi et", "ro-sq": "ro sq",
  "lt-lv": "lt lv", "el": "el", "be": "be", "tr-az": "tr az", "uz": "uz", "kk-ky": "kk ky", "tt-ba": "tt ba",
  "mn": "mn", "tg": "tg", "tk": "tk", "ka-hy": "ka hy", "ar": "ar", "fa": "fa", "he": "he", "ku": "ku", "am": "am",
  "hi-mr-ur": "hi mr ur", "bn": "bn", "gu-bn-pa-si-or-as": "gu pa si or as", "ta-te-kn-ml": "ta te kn ml",
  "zh": "zh", "yue": "yue", "ja": "ja", "ko": "ko", "vi": "vi", "th-lo": "th lo", "my": "my", "en-km": "km", "id-ms": "id ms",
};
const CODE = { no: "no-Bokmål", nn: "no-Nynorsk", zh: "zh-Hans", uz: "uz-Latn", ku: "ku-Kurmanji" };
// other names for the same language, from pages or from the language identifier
const ALIAS = { nb: "no", kmr: "ku" };
const SORANI = ["ckb", "ku-sorani"];

const PACK_OF = {};
for (const [pack, langs] of Object.entries(PACKS)) for (const l of langs.split(" ")) PACK_OF[l] = pack;

export const LANGUAGES = Object.keys(PACK_OF);
export const PACK_NAMES = Object.keys(PACKS);

/** { pack, code, lang } for a language code, or null when no pack has it. */
export function packFor(language) {
  const raw = String(language || "").toLowerCase();
  if (SORANI.includes(raw)) return { pack: "ku", code: "ku-Sorani", lang: "ku" };
  const base = raw.split("-")[0], lang = ALIAS[base] || base;
  if (!Object.hasOwn(PACK_OF, lang)) return null;
  return { pack: PACK_OF[lang], code: CODE[lang] || lang, lang };
}
