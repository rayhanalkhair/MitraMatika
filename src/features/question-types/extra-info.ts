// Extra information in a contextual question is there for the student to sort out, so the text
// must not point at it. The prompt says so, but the model still writes "(Informasi tambahan: ...)"
// or "informasi ini tidak diperlukan": this takes those markers out of a generated text.

// "(Informasi tambahan: Papan kayu terbuat dari jati.)": the aside, moved before the question.
const LABELLED =
  /\s*\(\s*(?:informasi|info|keterangan)\s+tambahan\s*:\s*([^()]*?)\s*\)/gi;
// "Informasi tambahan: ..." without brackets: only the label goes (the next letter capitalised).
const LABEL = /(?:informasi|info|keterangan)\s+tambahan\s*:\s*(\p{Ll})?/giu;
// ", namun informasi ini tidak diperlukan untuk menjawab soal": the clause goes.
const DISCLAIMER =
  /,?\s*(?:(?:namun|tetapi|akan tetapi)\s*,?\s*)?(?:informasi|data|keterangan)\s+(?:ini|itu|tersebut)\s+tidak\s+(?:diperlukan|dibutuhkan|digunakan|dipakai)[^.?!]*/gi;
// Inside a labelled aside only (a question may ask about what "tidak diperlukan"):
// ", yang tidak diperlukan untuk menghitung jarak" or ", tidak diperlukan untuk menghitung".
const ASIDE_DISCLAIMER =
  /,?\s*(?:(?:namun|tetapi)\s*,?\s*)?(?:yang\s+)?tidak\s+(?:diperlukan|dibutuhkan|digunakan|dipakai)[^.?!]*/gi;

const sentence = (text: string) => {
  const trimmed = text.trim();
  const capital = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  return /[.!?]$/.test(capital) ? capital : `${capital}.`;
};

/**
 * Where the last sentence of the text starts, outside math (`$...$`): after the last ". ", "! " or
 * "? " followed by a capital letter. -1 when the text is one sentence.
 */
function lastSentenceStart(text: string): number {
  let inMath = false;
  let found = -1;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    if (char === "$" && text[at - 1] !== "\\") inMath = !inMath;
    if (inMath || !".!?".includes(char)) continue;
    const rest = /^\s+(?=[A-Z])/.exec(text.slice(at + 1));
    if (rest && at + 1 + rest[0].length < text.length) found = at + 1 + rest[0].length;
  }
  return found;
}

/** The text without markers that point at its extra information. Unchanged when it has none. */
export function unmarkExtraInfo(md: string): string {
  const asides: string[] = [];
  let text = md.replace(LABELLED, (_match, aside: string) => {
    const kept = aside.replace(DISCLAIMER, "").replace(ASIDE_DISCLAIMER, "").trim();
    if (kept !== "") asides.push(sentence(kept));
    return "";
  });
  text = text
    .replace(LABEL, (_match, letter?: string) => letter?.toUpperCase() ?? "")
    .replace(DISCLAIMER, "");
  if (text === md) return md;
  text = text
    .replace(/[ \t]+([.,!?])/g, "$1")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
  if (asides.length === 0) return text;
  const at = lastSentenceStart(text);
  const extra = asides.join(" ");
  return at < 0 ? `${extra} ${text}` : `${text.slice(0, at)}${extra} ${text.slice(at)}`;
}
