// The only words a picture may be drawn from. The generation model chooses among them, and nothing
// else of a question ever reaches the picture service: a word that is not listed here is dropped.
// Plain places and things, so that none of them carries data needed to solve a question.

export const SCENE_WORDS = [
  "pasar",
  "toko",
  "warung",
  "koperasi",
  "kantin",
  "sekolah",
  "kelas",
  "perpustakaan",
  "laboratorium",
  "lapangan",
  "taman",
  "kebun",
  "sawah",
  "ladang",
  "peternakan",
  "kolam",
  "sungai",
  "danau",
  "pantai",
  "gunung",
  "hutan",
  "jalan",
  "jembatan",
  "stasiun",
  "terminal",
  "pelabuhan",
  "rumah",
  "dapur",
  "bengkel",
  "pabrik",
  "buah",
  "sayur",
  "kue",
  "roti",
  "ikan",
  "ayam",
  "sapi",
  "pohon",
  "buku",
  "tas",
  "bola",
  "sepeda",
  "motor",
  "mobil",
  "bus",
  "kereta",
  "kapal",
] as const;

export type SceneWord = (typeof SCENE_WORDS)[number];

/** What is sent for each word: the image model reads English far better than Indonesian. */
export const SCENE_ENGLISH: Readonly<Record<SceneWord, string>> = {
  pasar: "traditional market",
  toko: "shop",
  warung: "small food stall",
  koperasi: "cooperative store",
  kantin: "school canteen",
  sekolah: "school",
  kelas: "classroom",
  perpustakaan: "library",
  laboratorium: "laboratory",
  lapangan: "open field",
  taman: "park",
  kebun: "garden",
  sawah: "rice field",
  ladang: "farm field",
  peternakan: "livestock farm",
  kolam: "pond",
  sungai: "river",
  danau: "lake",
  pantai: "beach",
  gunung: "mountain",
  hutan: "forest",
  jalan: "street",
  jembatan: "bridge",
  stasiun: "train station",
  terminal: "bus terminal",
  pelabuhan: "harbour",
  rumah: "house",
  dapur: "kitchen",
  bengkel: "repair workshop",
  pabrik: "factory",
  buah: "fruit",
  sayur: "vegetables",
  kue: "cake",
  roti: "bread",
  ikan: "fish",
  ayam: "chicken",
  sapi: "cow",
  pohon: "tree",
  buku: "book",
  tas: "bag",
  bola: "ball",
  sepeda: "bicycle",
  motor: "motorcycle",
  mobil: "car",
  bus: "bus",
  kereta: "train",
  kapal: "ship",
};

const LISTED = new Set<string>(SCENE_WORDS);
const MAX_WORDS = 3;

const listedOnce = (words: string[]) =>
  [...new Set(words.filter((word) => LISTED.has(word)))].slice(0, MAX_WORDS);

const isListed = (word: string): word is SceneWord => LISTED.has(word);

/** The English of the listed words among these, for the picture service. */
export function sceneEnglish(words: unknown): string[] {
  return keepSceneWords(words)
    .filter(isListed)
    .map((word) => SCENE_ENGLISH[word]);
}

/** The listed words of an untrusted value (the model's answer, or a stored column). */
export function keepSceneWords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return listedOnce(
    value.flatMap((word) =>
      typeof word === "string" ? [word.trim().toLowerCase()] : [],
    ),
  );
}

// "kelas 8", "kelas VIII": a grade, not a classroom.
const GRADE = /\bkelas\s+(?:\d|[ivx]+\b)/gi;
// The possessive endings that keep a word the same place: "kebunnya", "rumahku".
const SUFFIX = /(?:nya|ku|mu)$/;

/** The listed words that stand in the story, whole or with a possessive ending. */
function namedIn(stemMd: string): Set<string> {
  const words = stemMd
    .toLowerCase()
    .replace(GRADE, " ")
    .split(/[^a-z]+/);
  return new Set(
    words.flatMap((word) => {
      const bare = word.replace(SUFFIX, "");
      return LISTED.has(word) ? [word] : LISTED.has(bare) ? [bare] : [];
    }),
  );
}

/**
 * The words a question's picture is drawn from: those the model chose that its story also names,
 * else the listed words that stand in its story (a question written before, or a story the
 * teacher rewrote). A question with no story, such as a bare calculation, gets none, whatever
 * the model chose.
 */
export function sceneWordsFor(version: {
  sceneWords: unknown;
  stemMd: string;
}): string[] {
  const named = namedIn(version.stemMd);
  const chosen = keepSceneWords(version.sceneWords);
  if (chosen.length > 0) return chosen.filter((word) => named.has(word));
  return listedOnce([...named]);
}
