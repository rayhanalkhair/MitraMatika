// Pure fixture builders for AI answers. No test-only imports: the e2e fake provider uses
// them at runtime, and test-support.ts re-exports them for the unit tests.

export function questionJson(n: number, difficulty = "sedang") {
  const answer = 2 * n;
  return {
    stem_md: `Hitung $${String(n)} + ${String(n)}$.`,
    options: [
      { label: "A", text_md: String(answer - 1), mistake_md: "Kurang satu." },
      { label: "B", text_md: String(answer) },
      { label: "C", text_md: String(answer + 1), mistake_md: "Lebih satu." },
      { label: "D", text_md: String(answer + 2), mistake_md: "Lebih dua." },
    ],
    correctLabel: "B",
    answer: { display_md: String(answer), machine: String(answer) },
    explanation_md: "Jumlahkan kedua bilangan.",
    steps: ["Tulis soalnya.", "Jumlahkan kedua bilangan."],
    verification_claims: [
      {
        type: "numeric_eval",
        expression: `${String(n)}+${String(n)}`,
        expected: String(answer),
      },
    ],
    metadata: { difficulty },
  };
}

export function batchJson(count: number, difficulty = "sedang"): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) => questionJson(i + 1, difficulty)),
  });
}

// The isian singkat twin of questionJson. Numbered from 101 so a mixed request never repeats a
// multiple-choice stem; the stem has the same shape, which the fake solver reads.
export const SHORT_FIXTURE_BASE = 100;

export function shortQuestionJson(n: number, difficulty = "sedang") {
  const m = SHORT_FIXTURE_BASE + n;
  const answer = 2 * m;
  return {
    stem_md: `Hitung $${String(m)} + ${String(m)}$.`,
    answer: { display_md: String(answer), machine: String(answer) },
    accepted: [],
    explanation_md: "Jumlahkan kedua bilangan.",
    steps: ["Tulis soalnya.", "Jumlahkan kedua bilangan."],
    verification_claims: [
      {
        type: "numeric_eval",
        expression: `${String(m)}+${String(m)}`,
        expected: String(answer),
      },
    ],
    metadata: { difficulty },
  };
}

export function shortBatchJson(count: number, difficulty = "sedang"): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) =>
      shortQuestionJson(i + 1, difficulty),
    ),
  });
}

export const COMPLEX_FIXTURE_BASE = 200;

// A PG kompleks about "Hitung m + m": two statements right, two wrong, every one computable. It
// reads as any of the three variants.
export function complexQuestionJson(n: number, difficulty = "sedang") {
  const m = COMPLEX_FIXTURE_BASE + n;
  const expression = `${String(m)}+${String(m)}`;
  const says = (value: number, correct: boolean) => ({
    text_md: `Hasilnya ${String(value)}.`,
    correct,
    ...(correct ? {} : { mistake_md: "Salah menjumlahkan." }),
    check: { expression, value: String(value) },
  });
  return {
    stem_md: `Hitung $${String(m)} + ${String(m)}$.`,
    statements: [
      says(2 * m, true),
      says(2 * m + 1, false),
      {
        text_md: `Hasilnya lebih dari ${String(m)}.`,
        correct: true,
        check: { expression, value: String(m), relation: ">" },
      },
      says(2 * m + 2, false),
    ],
    explanation_md: "Jumlahkan kedua bilangan.",
    steps: ["Jumlahkan kedua bilangan."],
    metadata: { difficulty },
  };
}

export function complexBatchJson(count: number, difficulty = "sedang"): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) =>
      complexQuestionJson(i + 1, difficulty),
    ),
  });
}

export const ESSAY_FIXTURE_BASE = 300;

// The uraian twin of shortQuestionJson.
export function essayQuestionJson(n: number, difficulty = "sedang") {
  const m = ESSAY_FIXTURE_BASE + n;
  const answer = 2 * m;
  return {
    stem_md: `Hitung $${String(m)} + ${String(m)}$.`,
    answer: {
      display_md: `$${String(m)} + ${String(m)} = ${String(answer)}$`,
      machine: String(answer),
    },
    key_points: ["Menuliskan penjumlahan.", "Menghitung hasilnya."],
    explanation_md: "Jumlahkan kedua bilangan.",
    steps: ["Tulis soalnya.", "Jumlahkan kedua bilangan."],
    verification_claims: [
      {
        type: "numeric_eval",
        expression: `${String(m)}+${String(m)}`,
        expected: String(answer),
      },
    ],
    metadata: { difficulty },
  };
}

export function essayBatchJson(count: number, difficulty = "sedang"): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) =>
      essayQuestionJson(i + 1, difficulty),
    ),
  });
}

export const TWO_TIER_FIXTURE_BASE = 400;

export function twoTierQuestionJson(n: number, difficulty = "sedang") {
  return {
    ...questionJson(TWO_TIER_FIXTURE_BASE + n, difficulty),
    reason: {
      options: [
        { label: "A", text_md: "Karena dikurangi.", mistake_md: "Salah operasi." },
        // The fake solver (lib/ai/e2e) looks for this text.
        { label: "B", text_md: "Karena dijumlahkan." },
        { label: "C", text_md: "Karena dikalikan.", mistake_md: "Salah operasi." },
        { label: "D", text_md: "Karena dibagi.", mistake_md: "Salah operasi." },
      ],
      correctLabel: "B",
    },
  };
}

export function twoTierBatchJson(count: number, difficulty = "sedang"): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) =>
      twoTierQuestionJson(i + 1, difficulty),
    ),
  });
}

export const MATCHING_FIXTURE_BASE = 500;

// Three sums beside their values and one value left over. The fake solver works the sums out.
export function matchingQuestionJson(n: number, difficulty = "sedang") {
  const m = MATCHING_FIXTURE_BASE + n;
  const sum = `${String(m)} + ${String(m)}`;
  const pair = (more: number) => {
    const addend = more === 0 ? "" : ` + ${String(more)}`;
    return {
      premise_md: `$${sum}${addend}$`,
      response_md: String(2 * m + more),
      check: { expression: `${sum}${addend}`, value: String(2 * m + more) },
    };
  };
  return {
    stem_md: `Hitung $${sum}$ lalu jodohkan setiap operasi dengan hasilnya.`,
    pairs: [pair(0), pair(1), pair(2)],
    extras: [String(2 * m + 3)],
    explanation_md: "Jumlahkan bilangannya.",
    steps: ["Hitung setiap operasi."],
    metadata: { difficulty },
  };
}

export function matchingBatchJson(count: number, difficulty = "sedang"): string {
  return JSON.stringify({
    questions: Array.from({ length: count }, (_, i) =>
      matchingQuestionJson(i + 1, difficulty),
    ),
  });
}

// A scripted answer for the solve_independent task: the solver's own pick and working.
export function solverJson(label: "A" | "B" | "C" | "D", machine: string) {
  return {
    correctLabel: label,
    answer: { display_md: machine, machine },
    steps: ["Tulis soalnya.", "Hitung hasilnya."],
  };
}
