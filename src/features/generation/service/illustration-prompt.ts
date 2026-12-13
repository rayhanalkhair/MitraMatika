// What a decorative picture is drawn from: the question's context sentence with everything that
// could carry data taken out (numbers in figures or words, units, money, formulas, tables and
// names), plus one fixed style line. Nothing from the teacher's profile is read here.

const MAX_SCENE = 240;
const MIN_WORDS = 3;

const FORMULAS =
  /\$\$[\s\S]*?\$\$|\$[^$\n]*\$|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|`[^`]*`/g;
const ADDRESSES = /\S*(?:@|:\/\/|www\.)\S*/g;
const NUMBER_WORDS =
  "nol|satu|dua|tiga|empat|lima|enam|tujuh|delapan|sembilan|sepuluh|sebelas|belas|puluh|seratus|ratus|seribu|ribu|juta|miliar|setengah|separuh|seperempat|sepertiga|selusin|lusin|kodi|gros";
const UNIT_WORDS =
  "mm|cm|dm|m|km|mg|g|gr|kg|ton|ml|l|liter|ha|are|rupiah|rp|persen|detik|menit|jam|derajat";
const DROPPED = new RegExp(`^(?:${NUMBER_WORDS}|${UNIT_WORDS})$`, "i");
// A sentence that asks or orders is not a scene.
const NOT_CONTEXT =
  /\?\s*$|^(?:berapa|hitung|tentukan|manakah|mana|apakah|apa|bagaimana|pilih|jelaskan|buktikan|gambarlah|gambar|carilah|cari|sederhanakan|selesaikan|nyatakan|urutkan|tuliskan|perhatikan|jika|diketahui|diberikan|nilai)/i;

/** The sentence a picture can show, or null when the question tells no story. */
export function illustrationScene(stemMd: string): string | null {
  const plain = stemMd
    .split("\n")
    .filter((line) => !line.trimStart().startsWith("|"))
    .join("\n")
    .replace(FORMULAS, " ")
    .replace(ADDRESSES, " ")
    .replace(/[*_#>~\[\]()]/g, " ")
    // Figures with their separators, so that "150.000" does not end a sentence.
    .replace(/\d+(?:[.,:/]\d+)*/g, " ");
  const sentences = plain.match(/[^.!?\n]+[.!?]?/g) ?? [];
  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (NOT_CONTEXT.test(trimmed)) continue;
    const words = trimmed
      .replace(/[.!?]+$/, "")
      .split(/\s+/)
      .filter((word, index) => {
        const bare = word.replace(/[^\p{L}]/gu, "");
        // Punctuation and symbols alone (%, +, Rp,00 leftovers).
        if (bare === "") return false;
        if (DROPPED.test(bare)) return false;
        // A capitalised word inside a sentence is a name, save an honorific.
        return index === 0 || !/^\p{Lu}/u.test(bare) || /^(?:Pak|Bu|Ibu)$/.test(bare);
      });
    if (words.length < MIN_WORDS) continue;
    let scene = words.join(" ").replace(/[,;:]+$/, "");
    if (scene.length > MAX_SCENE)
      scene = scene.slice(0, scene.lastIndexOf(" ", MAX_SCENE));
    return scene;
  }
  return null;
}

export function illustrationPrompt(scene: string): string {
  return `Simple flat illustration for a school worksheet, soft colours, plain background. Scene described in Indonesian: ${scene}. Absolutely no text, no letters, no numbers, no labels, no diagrams.`;
}
