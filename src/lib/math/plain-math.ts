// Turns the maths a teacher types plainly (x^2 + 3x = 10, 3/4, sqrt(2)) into `$...$` formulas.
// It must never change what a problem means, so it leaves anything it is unsure of as typed: a
// run of maths is rewritten only when all of it reads as one well-formed expression.

type Kind = "num" | "letter" | "pi" | "sqrt" | "root" | "sym";

interface Token {
  kind: Kind;
  text: string;
  start: number;
  end: number;
  /** The whitespace typed before it. */
  space: string;
}

interface Chunk {
  /** The chunk without its closing punctuation. */
  word: string;
  start: number;
  punctuation: string;
  tokens: Token[] | null;
}

const UNITS = new Set(
  "mm cm dm m dam hm km mg cg dg g gr kg ons kw ton ml cl dl l kl s dt cc ha rb jt".split(
    " ",
  ),
);

// Words after which a number is a label or a function's argument, not arithmetic to typeset.
const LEAVE_AFTER = new Set(
  "tanggal tgl nomor no kelas halaman hal bab ruang tahun ajaran rp sin cos tan log ln lim".split(
    " ",
  ),
);

const RELATIONS: Record<string, string> = {
  "=": "=",
  "<": "<",
  ">": ">",
  "<=": "\\le",
  ">=": "\\ge",
  "!=": "\\ne",
  "≤": "\\le",
  "≥": "\\ge",
  "≠": "\\ne",
};
const ADDITIVE: Record<string, string> = { "+": "+", "-": "-", "−": "-", "±": "\\pm" };
const TIMES: Record<string, string> = {
  "*": "\\times",
  "×": "\\times",
  "÷": "\\div",
  ":": ":",
};
const SUPERSCRIPTS: Record<string, string> = { "²": "2", "³": "3" };
const SUFFIXES = new Set(["^", "%", "°", "²", "³"]);

/** The longest text any field or problem may hold. Longer ones are not to be read for maths. */
export const PLAIN_MATH_MAX = 4_000;
// Brackets, roots and signs inside one another beyond this are not a school expression.
const MAX_DEPTH = 100;
const CLOSING_PUNCTUATION = "….,;:?";

const TOKEN = /(\d+(?:[.,]\d+)*)|([A-Za-z]+)|(<=|>=|!=|[≤≥≠<>=+\-−±*×÷/^(){}√π°%²³,:])/y;

// Letters written together that are algebra: a single letter, pairs such as `ax` or `xy`, and any
// two or three letters right after a coefficient (`4ac`) that are not a unit.
function isAlgebra(word: string, afterCoefficient: boolean): boolean {
  if (word.length === 1) return true;
  if (/^(?:[abcmnpkq][xy]|[xy]{2}|xyz)$/.test(word)) return true;
  return afterCoefficient && /^[a-z]{2,3}$/.test(word);
}

// The chunk as maths, or null when any part of it is something else.
function tokenize(
  word: string,
  offset: number,
  space: string,
  afterNumber: boolean,
): Token[] | null {
  const tokens: Token[] = [];
  let at = 0;
  while (at < word.length) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(word);
    if (!match) return null;
    const [text] = match;
    const number = match.at(1);
    const letters = match.at(2);
    const push = (kind: Kind, value: string, from: number) => {
      tokens.push({
        kind,
        text: value,
        start: offset + from,
        end: offset + from + value.length,
        space: from === 0 ? space : "",
      });
    };
    if (number !== undefined) push("num", text, at);
    else if (letters !== undefined) {
      const previous = tokens.at(-1);
      const counted = previous ? previous.kind === "num" : afterNumber;
      if (text === "sqrt") push("sqrt", text, at);
      else if (text === "pi") push("pi", text, at);
      else if (counted && UNITS.has(text)) return null;
      else if (isAlgebra(text, previous?.kind === "num")) {
        for (let i = 0; i < text.length; i++) push("letter", text.charAt(i), at + i);
      } else return null;
    } else if (text === "π") push("pi", text, at);
    else if (text === "√") push("root", text, at);
    else push("sym", text, at);
    at += text.length;
  }
  return tokens;
}

function chunksOf(line: string, from: number): Chunk[] {
  const chunks: Chunk[] = [];
  const pattern = /\S+/g;
  pattern.lastIndex = from;
  let previousEnd = from;
  for (const match of line.matchAll(pattern)) {
    const raw = match[0];
    const start = match.index;
    // A lone ":" divides; other closing punctuation belongs to the sentence.
    // Counted from the end: a pattern anchored there takes quadratic time on a long run.
    let cut = raw.length;
    while (raw !== ":" && cut > 0 && CLOSING_PUNCTUATION.includes(raw.charAt(cut - 1))) {
      cut -= 1;
    }
    const punctuation = raw.slice(cut);
    const word = raw.slice(0, cut);
    const before = chunks.at(-1);
    const afterNumber =
      before?.punctuation === "" &&
      (before.tokens?.at(-1)?.kind === "num" || /^(?:satuan|dalam)$/i.test(before.word));
    // "A." or "D)" starts an answer option, not a factor.
    const marker = /^[A-E][.)]$/.test(raw);
    chunks.push({
      word,
      start,
      punctuation,
      tokens:
        word === "" || marker
          ? null
          : tokenize(word, start, line.slice(previousEnd, start), afterNumber),
    });
    previousEnd = start + raw.length;
  }
  return chunks;
}

class Unsure extends Error {}

interface Value {
  latex: string;
  /** Factors written side by side, such as `2x`. */
  factors: number;
  /** The text of a bare number or letter. */
  bare?: { kind: "num" | "letter"; text: string };
  /** What is inside a bracketed value, so a fraction can drop the brackets. */
  inside?: string;
  hasDigit: boolean;
  /** A whole number with a fraction, such as `2 1/2`. */
  mixed?: boolean;
}

// Reads one run of tokens as LaTeX; throws Unsure when it is not one plain expression.
class Reader {
  private at = 0;
  private depth = 0;
  triggered = false;

  constructor(private readonly tokens: Token[]) {}

  private peek(ahead = 0): Token | undefined {
    return this.tokens[this.at + ahead];
  }

  private take(): Token {
    const token = this.tokens.at(this.at++);
    if (!token) throw new Unsure();
    return token;
  }

  private is(text: string): boolean {
    return this.peek()?.text === text;
  }

  private expect(text: string): void {
    if (this.take().text !== text) throw new Unsure();
  }

  run(mayEndOpen: boolean): string {
    let latex = "";
    // "Luas = pi*r^2": the sign follows a word, and reads the same inside the formula.
    if (RELATIONS[this.peek()?.text ?? ""]) latex = `${this.relation()} `;
    const start = this.expression();
    latex += latex ? start.trimStart() : start;
    while (this.peek()) {
      const token = this.peek();
      if (!token || !RELATIONS[token.text]) throw new Unsure();
      // "3!=6" is a factorial that equals 6, "x != 3" is not equal.
      if (token.text === "!=" && token.space === "") throw new Unsure();
      const sign = token.space + this.relation();
      if (!this.peek()) {
        if (token.text !== "=" || !mayEndOpen) throw new Unsure();
        return latex + sign;
      }
      latex += sign + spaced(RELATIONS[token.text], this.expression());
    }
    return latex;
  }

  private relation(): string {
    const { text } = this.take();
    if (text === "<=" || text === ">=" || text === "!=") this.triggered = true;
    return RELATIONS[text];
  }

  private expression(): string {
    let latex = this.product();
    for (let token = this.peek(); token && ADDITIVE[token.text]; token = this.peek()) {
      this.take();
      latex +=
        token.space + ADDITIVE[token.text] + spaced(ADDITIVE[token.text], this.product());
    }
    return latex;
  }

  private product(): string {
    // The last factor and what stands before it: a fraction takes only that factor.
    let head = "";
    let last: Value | null = this.signed();
    let latex = last.latex;
    // The ":" or "÷" before the last factor, and whether it was set apart by spaces.
    let divided: { apart: boolean } | null = null;
    let afterFraction = false;
    for (let token = this.peek(); token; token = this.peek()) {
      if (token.text === "/" && last) {
        this.take();
        // "12:3/4" may divide 12 by 3 first; "12 : 3/4" says it divides by the fraction, and so
        // does "1/2:1/4", which begins with one.
        const tight = token.space === "" && this.peek()?.space === "";
        if (divided && !((divided.apart || afterFraction) && tight)) throw new Unsure();
        // "x^1/2" is how x to the half gets typed.
        if (tight && /\^(?:1|\{-1\})$/.test(last.latex)) throw new Unsure();
        latex = head + this.fraction(last, this.signed());
        last = null;
        if (this.is("/")) throw new Unsure();
      } else if (TIMES[token.text]) {
        this.take();
        if (token.text === "*") this.triggered = true;
        const sign = TIMES[token.text];
        const command = sign.startsWith("\\");
        head = latex + (command ? ` ${sign} ` : token.space + sign);
        const apart = token.space !== "" && this.peek()?.space !== "";
        afterFraction = last === null;
        const next: Value = this.signed();
        divided = sign === ":" || sign === "\\div" ? { apart } : null;
        // "6 : 2x" and "6 : 2(3)" may divide by 2 alone.
        if (divided && next.factors > 1) throw new Unsure();
        last = command ? { ...next, latex: next.latex.trimStart() } : next;
        latex = head + last.latex;
      } else break;
    }
    return latex;
  }

  // Every nesting passes through here.
  private signed(): Value {
    if (++this.depth > MAX_DEPTH) throw new Unsure();
    const value = this.unsigned();
    this.depth -= 1;
    return value;
  }

  private unsigned(): Value {
    const sign = this.peek();
    if (!sign || !(sign.text === "-" || sign.text === "−" || sign.text === "+")) {
      return this.group();
    }
    this.take();
    const value = this.signed();
    return {
      latex: sign.space + ADDITIVE[sign.text] + value.latex,
      factors: value.factors,
      hasDigit: value.hasDigit,
      mixed: value.mixed,
    };
  }

  // Factors written together: "2x", "2(x+1)", "4ac", "2 pi r^2", and the mixed number "2 1/2".
  private group(): Value {
    let value = this.power();
    for (let token = this.peek(); token; token = this.peek()) {
      const previous = this.tokens[this.at - 1];
      const mixed = this.mixedNumber(value);
      if (mixed) return mixed;
      const starts =
        token.kind === "letter" ||
        token.kind === "pi" ||
        token.kind === "sqrt" ||
        token.kind === "root" ||
        token.text === "(";
      const together =
        token.space === "" || token.kind === "pi" || previous.kind === "pi";
      if (!starts || !together) break;
      const next = this.power();
      value = {
        latex: join(value.latex, next.latex),
        factors: value.factors + next.factors,
        hasDigit: value.hasDigit || next.hasDigit,
      };
    }
    return value;
  }

  private mixedNumber(whole: Value): Value | null {
    const [top, slash, bottom] = [this.peek(), this.peek(1), this.peek(2)];
    if (
      whole.bare?.kind !== "num" ||
      !top ||
      top.space === "" ||
      top.kind !== "num" ||
      slash?.text !== "/" ||
      slash.space !== "" ||
      bottom?.kind !== "num" ||
      bottom.space !== "" ||
      !(Number(top.text) < Number(bottom.text))
    ) {
      return null;
    }
    this.at += 3;
    const after = this.peek();
    if (after && (after.space === "" || after.text === "/")) throw new Unsure();
    this.triggered = true;
    return {
      latex: `${whole.latex}${top.space}\\frac{${top.text}}{${bottom.text}}`,
      factors: 1,
      hasDigit: true,
      mixed: true,
    };
  }

  private fraction(top: Value, bottom: Value): string {
    const leadingZero = (value: Value) =>
      value.bare?.kind === "num" && /^0\d/.test(value.bare.text);
    const year = (value: Value) =>
      value.bare?.kind === "num" && /^\d{4,}$/.test(value.bare.text);
    const unit = (value: Value) =>
      value.inside === undefined ? /(?:\\%|\^\\circ)$/.exec(value.latex)?.[0] : undefined;
    // "90°/360°" has it on both sides, and "x/360°" is a share of a full turn.
    const unitOnlyBelow =
      unit(bottom) !== undefined &&
      unit(bottom) !== unit(top) &&
      !(unit(bottom) === "^\\circ" && top.bare?.kind === "letter");
    if (
      // "1/2x" may mean a half of x or one over 2x.
      bottom.factors > 1 ||
      // "1/2%" may be a half of a percent or one over two percent, and "6/2 1/3" may be anything.
      unitOnlyBelow ||
      bottom.mixed ||
      // "m/s" and "s/d" are words, not divisions.
      (!top.hasDigit &&
        !bottom.hasDigit &&
        top.inside === undefined &&
        bottom.inside === undefined) ||
      leadingZero(top) ||
      leadingZero(bottom) ||
      (year(top) && year(bottom)) ||
      (top.bare?.text === "24" && bottom.bare?.text === "7")
    ) {
      throw new Unsure();
    }
    this.triggered = true;
    const space = /^\s*/.exec(top.latex)?.[0] ?? "";
    const part = (value: Value) => value.inside ?? value.latex.trim();
    return `${space}\\frac{${part(top)}}{${part(bottom)}}`;
  }

  private power(): Value {
    let value = this.primary();
    for (let token = this.peek(); token; token = this.peek()) {
      let suffix: string;
      if (token.text === "^") {
        this.take();
        this.triggered = true;
        suffix = `^${this.exponent()}`;
      } else if (SUPERSCRIPTS[token.text]) {
        this.take();
        suffix = `^${SUPERSCRIPTS[token.text]}`;
      } else if (token.text === "%") {
        this.take();
        suffix = "\\%";
      } else if (token.text === "°") {
        this.take();
        suffix = "^\\circ";
      } else break;
      // "2^3^2", "2^2%" and "x²^2" do not say which comes first.
      if (SUFFIXES.has(this.peek()?.text ?? "")) throw new Unsure();
      value = {
        latex: value.latex + suffix,
        factors: value.factors,
        hasDigit: value.hasDigit || /\d/.test(suffix),
      };
    }
    return value;
  }

  private exponent(): string {
    if (this.is("(") || this.is("{")) {
      const close = this.take().text === "(" ? ")" : "}";
      const inside = this.expression().trim();
      this.expect(close);
      return braced(inside);
    }
    const sign = this.is("-") || this.is("−") ? (this.take(), "-") : "";
    const token = this.take();
    if (token.kind !== "num" && token.kind !== "letter") throw new Unsure();
    // "2^2x" and "2^xy" may mean either power.
    if (this.touchesLetter()) throw new Unsure();
    return braced(sign + token.text);
  }

  private touchesLetter(): boolean {
    const next = this.peek();
    return next?.space === "" && (next.kind === "letter" || next.kind === "pi");
  }

  private primary(): Value {
    const token = this.take();
    const { space } = token;
    const hasDigit = token.kind === "num";
    if (token.kind === "num" || token.kind === "letter") {
      return {
        latex: space + token.text,
        factors: 1,
        hasDigit,
        bare: { kind: token.kind, text: token.text },
      };
    }
    if (token.kind === "pi") return { latex: `${space}\\pi`, factors: 1, hasDigit };
    if (token.text === "(") {
      const parts = [this.expression()];
      while (this.is(",")) {
        this.take();
        parts.push(this.expression());
      }
      this.expect(")");
      const inside = parts.join(",");
      return {
        latex: `${space}(${inside})`,
        factors: 1,
        hasDigit: /\d/.test(inside),
        inside: parts.length === 1 ? inside.trim() : undefined,
      };
    }
    if (token.kind === "sqrt" || token.kind === "root") {
      this.triggered = true;
      let inside: string;
      if (this.is("(")) {
        this.take();
        inside = this.expression().trim();
        this.expect(")");
      } else {
        const next = this.take();
        const plain = next.kind === "num" || next.kind === "letter";
        // "sqrt 2" is a word and a number; "√x^2" may be the root of the power or its square,
        // and "√4%" the root of a percent.
        const suffixed = SUFFIXES.has(this.peek()?.text ?? "");
        if (token.kind === "sqrt" || !plain || suffixed) throw new Unsure();
        // "√2x" may be the root of 2 or of 2x.
        if (this.touchesLetter() || (this.is("(") && this.peek()?.space === "")) {
          throw new Unsure();
        }
        inside = next.text;
      }
      return {
        latex: `${space}\\sqrt{${inside}}`,
        factors: 1,
        hasDigit: /\d/.test(inside),
      };
    }
    throw new Unsure();
  }
}

// A sign that became a command needs a space before what follows it.
const spaced = (sign: string, next: string) =>
  sign.startsWith("\\") ? ` ${next.trimStart()}` : next;

const braced = (value: string) => (value.length === 1 ? value : `{${value}}`);

// `\pi` followed by a letter would read as another command.
const join = (left: string, right: string) =>
  /\\[a-z]+$/.test(left) && /^[A-Za-z]/.test(right) ? `${left} ${right}` : left + right;

function asFormula(tokens: Token[], mayEndOpen: boolean): string | null {
  try {
    const reader = new Reader(tokens);
    const latex = reader.run(mayEndOpen);
    const lonePi = tokens.length === 1 && tokens[0].kind === "pi";
    const hasPi = tokens.some((token) => token.kind === "pi");
    return reader.triggered || (hasPi && !lonePi) ? latex.trim() : null;
  } catch (error) {
    if (error instanceof Unsure) return null;
    throw error;
  }
}

// The runs of maths in a line: neighbouring chunks, cut at sentence punctuation outside brackets.
function runsOf(chunks: Chunk[]): { first: number; last: number; tokens: Token[] }[] {
  const runs: { first: number; last: number; tokens: Token[] }[] = [];
  let open: { first: number; last: number; tokens: Token[] } | null = null;
  let depth = 0;
  chunks.forEach((chunk, index) => {
    if (!chunk.tokens) {
      open = null;
      depth = 0;
      return;
    }
    if (!open) {
      open = { first: index, last: index, tokens: [] };
      runs.push(open);
    }
    open.last = index;
    open.tokens.push(...chunk.tokens);
    for (const token of chunk.tokens) {
      if (token.text === "(") depth += 1;
      else if (token.text === ")") depth -= 1;
    }
    if (chunk.punctuation === "") return;
    if (chunk.punctuation === "," && depth > 0) {
      const start = chunk.start + chunk.word.length;
      open.tokens.push({ kind: "sym", text: ",", start, end: start + 1, space: "" });
      return;
    }
    open = null;
    depth = 0;
  });
  return runs;
}

// Whether the words around a run show it is part of something that is not being rewritten.
function isAttached(chunks: Chunk[], first: number, last: number): boolean {
  const sign = chunks[first].tokens?.[0];
  // A plus or a spaced minus at the start belongs to whatever stands before it.
  const carriesOn =
    /^[+\-−±]$/.test(sign?.text ?? "") && chunks[first].tokens?.at(1)?.space !== "";
  const before = chunks.at(first - 1);
  if (first > 0 && before) {
    if (carriesOn && before.punctuation === "") return true;
    const word = before.word.toLowerCase().replace(/^\(/, "");
    if (LEAVE_AFTER.has(word) || LEAVE_AFTER.has(word.replace(/\.$/, ""))) return true;
    if (before.punctuation === "" && /[-+*/^=<>×÷≤≥≠_]$/.test(before.word)) return true;
    // "sin^2" or "cos²" before an argument.
    if (/^(?:sin|cos|tan|log)/i.test(before.word)) return true;
  }
  const after = chunks.at(last + 1);
  return (
    chunks[last].punctuation === "" &&
    after !== undefined &&
    /^[-+*/^_×÷]/.test(after.word)
  );
}

function lineWithMath(line: string): string {
  // A list number or bullet is not part of the maths that follows it.
  const prefix = /^\s*(?:(?:\d{1,3}[.)]|[A-Za-z][.)]|[-*•])\s+)?/.exec(line)?.[0] ?? "";
  const chunks = chunksOf(line, prefix.length);
  let out = "";
  let copied = 0;
  for (const { first, last, tokens } of runsOf(chunks)) {
    if (isAttached(chunks, first, last)) continue;
    const start = tokens[0].start;
    const end = tokens[tokens.length - 1].end;
    const rest = line.slice(end).trim();
    const formula = asFormula(tokens, rest === "" || /^(?:\.{2,}|…|\?|_)/.test(rest));
    if (formula === null) continue;
    out += `${line.slice(copied, start)}$${formula}$`;
    copied = end;
  }
  return out + line.slice(copied);
}

// A problem that gives a sign its own meaning ("a * b = 2a + b", or a pattern such as
// "2 * 3 = 7"): rewriting `*` as a multiplication would make it another problem.
const OWN_OPERATION =
  /\boperasi\b(?!\s+(?:hitung|aljabar|pecahan|bilangan))|didefinisikan|dilambangkan|\b[a-z]\s*\*\s*[a-z]\s*(?:=|(?:berarti|artinya|adalah|ialah|menyatakan|sebagai)\b)|\d\s*\*\s*\d+\s*=\s*\d/i;

export function withPlainMath(text: string): string {
  // Maths that already has its delimiters, or is written as LaTeX, is the teacher's own.
  if (/[$\\]/.test(text) || OWN_OPERATION.test(text)) return text;
  return text.split("\n").map(lineWithMath).join("\n");
}

const COMMANDS: Record<string, string> = {
  "\\times": "*",
  "\\div": "÷",
  "\\le": "<=",
  "\\ge": ">=",
  "\\ne": "!=",
  "\\pm": "±",
};

// The index of the brace that closes the one at `open`, or -1.
function closingBrace(latex: string, open: number): number {
  let depth = 0;
  for (let i = open; i < latex.length; i++) {
    if (latex[i] === "{") depth += 1;
    else if (latex[i] === "}" && --depth === 0) return i;
  }
  return -1;
}

const PIECE = /\\frac\{|\\sqrt\{|\^\{|\^\\circ|\\%|\\[a-z]+|[\s\S]/y;
const SINGLE = /^-?(?:\d+(?:[.,]\d+)*|[A-Za-z])$/;
const TOP = /^-?(?:[\w.,^²³]|sqrt\([^()]*\))+$/;
const BOTTOM = /^(?:\d+(?:[.,]\d+)*|[A-Za-z]|pi|π|(?:sqrt|√)\([^()]*\))(?:\^\w+)?$/;

// One formula of `withPlainMath` as the plain maths it was read from, or null when it holds
// something that function never writes.
function plainFormula(latex: string, root: string, pi: string): string | null {
  let out = "";
  let at = 0;
  // The text of the braced group that starts at `open`; moves past it.
  const group = (open: number) => {
    const close = closingBrace(latex, open);
    if (close < 0) return null;
    at = close + 1;
    return plainFormula(latex.slice(open + 1, close), root, pi);
  };
  while (at < latex.length) {
    PIECE.lastIndex = at;
    const piece = PIECE.exec(latex)?.[0] ?? "";
    at += piece.length;
    if (piece === "\\frac{") {
      const top = group(at - 1);
      if (top === null || latex[at] !== "{") return null;
      const bottom = group(at);
      if (bottom === null) return null;
      out += `${TOP.test(top) ? top : `(${top})`}/${BOTTOM.test(bottom) ? bottom : `(${bottom})`}`;
    } else if (piece === "\\sqrt{") {
      const inside = group(at - 1);
      if (inside === null) return null;
      out += `${root}(${inside})`;
    } else if (piece === "^{") {
      const exponent = group(at - 1);
      if (exponent === null) return null;
      out += SINGLE.test(exponent) ? `^${exponent}` : `^(${exponent})`;
    } else if (piece === "^\\circ") out += "°";
    else if (piece === "\\%") out += "%";
    else if (piece === "\\pi") out += pi;
    else if (piece in COMMANDS) {
      // The space a command needs after it was not typed when there was none before it.
      if (latex[at] === " " && !/(^|\s)$/.test(out)) at += 1;
      out += COMMANDS[piece];
    } else if (/^[\\{}]/.test(piece)) return null;
    else out += piece;
  }
  return out;
}

/**
 * A stored text as it was typed: the inverse of `withPlainMath`. It answers with the stored text
 * unless saving the answer would store exactly that text again.
 */
export function asTyped(stored: string): string {
  if (stored.length > PLAIN_MATH_MAX || !stored.includes("$")) return stored;
  for (const [root, pi] of [
    ["sqrt", "pi"],
    ["√", "π"],
  ]) {
    const typed = stored.replace(
      /\$([^$\n]+)\$/g,
      (whole, latex: string) => plainFormula(latex, root, pi) ?? whole,
    );
    if (withPlainMath(typed) === stored) return typed;
  }
  return stored;
}
