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
  "bunga",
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

const LISTED = new Set<string>(SCENE_WORDS);
const MAX_WORDS = 3;

const listedOnce = (words: string[]) =>
  [...new Set(words.filter((word) => LISTED.has(word)))].slice(0, MAX_WORDS);

/** The listed words of an untrusted value (the model's answer, or a stored column). */
export function keepSceneWords(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return listedOnce(
    value.flatMap((word) =>
      typeof word === "string" ? [word.trim().toLowerCase()] : [],
    ),
  );
}

/**
 * The words a question's picture is drawn from: the model's, else the listed words that stand
 * whole in its story (a question written before, or a story the teacher rewrote).
 */
export function sceneWordsFor(version: {
  sceneWords: unknown;
  stemMd: string;
}): string[] {
  const chosen = keepSceneWords(version.sceneWords);
  if (chosen.length > 0) return chosen;
  return listedOnce(version.stemMd.toLowerCase().split(/[^a-z]+/));
}
