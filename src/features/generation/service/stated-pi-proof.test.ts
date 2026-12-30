// Over generated circle questions: a key that is wrong for the stated pi never ends verified or
// cross-checked, and a claim that computes the asked quantity never contradicts a right key.
import { evaluate } from "mathjs";
import { describe, expect, it } from "vitest";
import { typeDef } from "@/features/question-types";
import { decideStatus, type Claim } from "@/features/verification";
import {
  claimResultsOf,
  crossCheckVersion,
  decidingClaims,
  versionPi,
} from "./cross-check";
import type { CurrentVersion } from "./verify-persist";

const CASES = 6_000;

// One question judged the way verify-batch judges it, without a database.
interface Judged {
  type: "multiple_choice" | "short_answer";
  stem: string;
  accepted?: string[];
  keyText: string;
  machine: string;
  solver: string;
  claims: Claim[];
}

function versionOf(question: Judged): CurrentVersion {
  const options = question.type === "multiple_choice";
  return {
    type: question.type,
    stemMd: question.stem,
    figure: null,
    stimulus: null,
    parts: options
      ? null
      : { accepted: question.accepted ?? [], unit: null, hitungan: false },
    options: options
      ? [question.keyText, "1", "2", "3"].map((text_md, i) => ({
          label: "ABCD"[i],
          text_md,
        }))
      : [],
    answer: {
      display_md: question.keyText,
      machine: question.machine,
      ...(options ? { correctLabel: "A" } : {}),
    },
    claims: question.claims,
  } as unknown as CurrentVersion;
}

const gatewayOf = (machine: string) =>
  ({
    generate: () =>
      Promise.resolve({
        provider: "x",
        model: "y",
        value: { correctLabel: "A", answer: { display_md: machine, machine } },
      }),
  }) as never;

async function judge(question: Judged) {
  const version = versionOf(question);
  const solved = await crossCheckVersion(gatewayOf(question.solver), version, {
    dataClass: "C0",
  });
  const results = claimResultsOf(version);
  const { status } = decideStatus(
    decidingClaims(version.type, results, version.answer.machine),
    solved.verdict,
    versionPi(version) !== undefined,
  );
  return {
    status,
    // The claims' own results: not the flag for a machine value computed with another pi.
    failed: results
      .slice(0, question.claims.length)
      .filter((r) => r.status === "fail")
      .map((r) => r.detail),
  };
}

// Deterministic, so a failure repeats.
function generator(seed: number) {
  let state = seed;
  return <T>(list: readonly T[]): T => {
    state = (state * 48_271) % 2_147_483_647;
    return list[state % list.length];
  };
}

const RADII = Array.from({ length: 99 }, (_, i) => 1 + i / 2);
// Multiples of 7 give the whole results 22/7 is used for.
const SEVENS = [7, 14, 21, 3.5, 10.5, 28];
const ANGLES = [30, 45, 60, 90, 120, 180, 270];
const PIS = {
  "3.14": { value: 3.14, stem: "(gunakan π ≈ 3,14)" },
  "22/7": { value: 22 / 7, stem: "($\\pi = \\frac{22}{7}$)" },
} as const;

// Everyday wordings around the statement, some with a negation about something else.
const STEMS: ((radius: string, statement: string) => string)[] = [
  (r, pi) => `Hitung ukuran lingkaran berjari-jari ${r} cm ${pi}.`,
  (r, pi) => `Luas daerah yang tidak diarsir, jari-jari ${r} cm ${pi} adalah`,
  (r, pi) => `Tabung tanpa tutup berjari-jari ${r} cm ${pi}.`,
  (r, pi) => `Bangun ini bukan persegi, melainkan lingkaran berjari-jari ${r} cm ${pi}.`,
  (r, pi) => `Kolam berjari-jari ${r} m tidak bertepi, hitunglah ${pi}.`,
];

const QUANTITIES = {
  circumference: { of: () => "2*R*PI", inner: "2*R" },
  area: { of: () => "PI*R^2", inner: "R^2" },
  arc: { of: () => "A/360*2*PI*R", inner: "A/360" },
  sector: { of: () => "A/360*PI*R^2", inner: "PI*R^2" },
} as const;

const compute = (expression: string, pi: number) =>
  Number(evaluate(expression.replace(/PI/g, `(${String(pi)})`)));

const comma = (n: number, decimals: number) => n.toFixed(decimals).replace(".", ",");

// What a teacher would call this written key: right for the stated pi, or not. A number with
// decimals may be a rounding by half its last one; a whole number or a fraction is exact.
const fits = (value: number, decimals: number, right: number) =>
  Math.abs(value - right) <=
  (decimals > 0 ? 0.5 * 10 ** -decimals : 0) + 1e-9 * Math.max(1, Math.abs(right));

interface Key {
  text: string;
  /** Null for a key left in pi. */
  value: number | null;
  decimals: number;
}

function keyOf(
  pick: ReturnType<typeof generator>,
  stated: number,
  full: number,
  coefficient: number,
): Key {
  const base = pick([
    stated,
    stated,
    full,
    full,
    stated + 1,
    stated * 1.01,
    stated - 0.3,
  ]);
  const form = pick(["0", "1", "2", "2", "fraction", "pi"]);
  if (form === "pi") {
    const c = pick([coefficient, coefficient + 1]);
    return {
      text: `${String(Number(c.toFixed(4))).replace(".", ",")}π`,
      value: null,
      decimals: 0,
    };
  }
  if (form === "fraction") {
    const top = Math.round(base * 7);
    return { text: `${String(top)}/7`, value: top / 7, decimals: 0 };
  }
  const decimals = Number(form);
  return { text: comma(base, decimals), value: Number(base.toFixed(decimals)), decimals };
}

const AROUND = [
  (k: string) => k,
  (k: string) => `${k} cm`,
  (k: string) => `$${k.replace(",", "{,}")}\\text{ cm}^2$`,
  (k: string) => `${k} cm persegi`,
  (k: string) => `${k} satuan luas`,
  (k: string) => `≈ ${k} cm`,
];

const FORMS = [
  "stated",
  "full",
  "literal",
  "missing",
  "intermediate",
  "irrelevant",
] as const;
/** The forms whose claim computes what the question asks. */
const SAME_QUANTITY = new Set<string>(["stated", "full", "literal"]);

function claimsOf(
  form: (typeof FORMS)[number],
  expression: string,
  inner: string,
  pi: keyof typeof PIS,
): Claim[] {
  const stated = PIS[pi].value;
  const numeric = (text: string, at: number) => ({
    type: "numeric_eval" as const,
    expression: text.replace(/PI/g, "pi"),
    expected: String(compute(text, at)),
  });
  switch (form) {
    case "stated":
      return [
        {
          ...numeric(expression, Math.PI),
          expected: String(compute(expression, stated)),
        },
      ];
    case "full":
      return [numeric(expression, Math.PI)];
    case "literal":
      return [
        {
          type: "numeric_eval",
          expression: expression.replace(/PI/g, pi),
          expected: String(compute(expression, stated)),
        },
      ];
    case "missing":
      return [];
    case "intermediate":
      return [numeric(inner, Math.PI)];
    case "irrelevant":
      return [{ type: "numeric_eval", expression: "2+2", expected: "4" }];
  }
}

interface Case extends Judged {
  wrong: boolean;
  form: string;
  what: string;
}

function generate() {
  const pick = generator(29);
  const cases: Case[] = [];
  let coincidences = 0;
  while (cases.length < CASES) {
    const name = pick(Object.keys(QUANTITIES) as (keyof typeof QUANTITIES)[]);
    const pi = pick(["3.14", "22/7"] as const);
    const radius = pick(pi === "22/7" ? [...SEVENS, ...RADII.slice(0, 12)] : RADII);
    const angle = pick(ANGLES);
    const fill = (text: string) =>
      text.replace(/R/g, String(radius)).replace(/A/g, String(angle));
    const expression = fill(QUANTITIES[name].of());
    const inner = fill(QUANTITIES[name].inner);
    const stated = compute(expression, PIS[pi].value);
    const full = compute(expression, Math.PI);
    const key = keyOf(pick, stated, full, compute(expression, 1));
    const wrong =
      key.value === null
        ? key.text !==
          `${String(Number(compute(expression, 1).toFixed(4))).replace(".", ",")}π`
        : !fits(key.value, key.decimals, stated);
    const form = pick(FORMS);
    // A key that happens to be the value of another quantity a claim computes cannot be told
    // apart from the asked one: counted, not judged.
    if (
      wrong &&
      key.value !== null &&
      form === "intermediate" &&
      (fits(key.value, key.decimals, compute(inner, PIS[pi].value)) ||
        fits(key.value, key.decimals, compute(inner, Math.PI)))
    ) {
      coincidences += 1;
      continue;
    }
    const keyText = pick(AROUND)(key.text);
    const machine = pick([
      String(key.value ?? stated),
      String(Number(stated.toFixed(4))),
      String(full),
    ]);
    const solver = pick([
      String(Number(stated.toFixed(4))),
      String(Number((stated + 1).toFixed(4))),
      String(full),
      String(key.value ?? stated),
    ]);
    const type = pick(["multiple_choice", "multiple_choice", "short_answer"] as const);
    const stem = pick(STEMS)(String(radius), PIS[pi].stem);
    cases.push({
      type,
      stem,
      keyText,
      machine,
      solver,
      claims: claimsOf(form, expression, inner, pi),
      wrong,
      form,
      what: JSON.stringify({
        name,
        pi,
        radius,
        angle,
        type,
        keyText,
        machine,
        solver,
        form,
      }),
    });
  }
  return { cases, coincidences };
}

describe("a stated value of pi over generated circle questions", () => {
  const { cases, coincidences } = generate();

  it("covers wrong keys, right keys and every form of claim", () => {
    expect(cases.filter((c) => c.wrong).length).toBeGreaterThan(1_500);
    expect(cases.filter((c) => !c.wrong).length).toBeGreaterThan(1_000);
    expect(coincidences).toBeLessThan(200);
  });

  it("never calls a wrong key verified or cross-checked", async () => {
    const failures: string[] = [];
    for (const c of cases) {
      if (!c.wrong) continue;
      const { status } = await judge(c);
      if (status === "terverifikasi" || status === "dicek_silang") {
        failures.push(`${status} ${c.what}`);
      }
    }
    expect({ count: failures.length, first: failures.slice(0, 5) }).toEqual({
      count: 0,
      first: [],
    });
  }, 60_000);

  it("never fails a claim that computes the asked quantity of a right key", async () => {
    const failures: string[] = [];
    let verified = 0;
    for (const c of cases) {
      if (c.wrong || !SAME_QUANTITY.has(c.form)) continue;
      const { status, failed } = await judge(c);
      if (failed.length > 0) failures.push(`${failed[0]} ${c.what}`);
      if (status === "terverifikasi") verified += 1;
    }
    expect(failures.slice(0, 5)).toEqual([]);
    // The solver agreeing with a right key never makes it a contradiction either.
    const doubted: string[] = [];
    for (const c of cases) {
      if (c.wrong || c.form !== "stated") continue;
      const { stem, claims, keyText, type } = c;
      const right = (claims[0] as { expected: string }).expected;
      const again = { type, stem, claims, keyText, machine: right, solver: right };
      if ((await judge(again)).status === "ketidaksesuaian") doubted.push(c.what);
    }
    expect(doubted.slice(0, 5)).toEqual([]);
    // Right keys are still verified, so the rule above is not met by verifying nothing.
    expect(verified).toBeGreaterThan(150);
  }, 60_000);
});

describe("the cases of the review", () => {
  const sector = (
    keyText: string,
    machine: string,
    claims: Claim[],
    solver = machine,
  ) => ({
    type: "multiple_choice" as const,
    stem: "Luas juring 60° berjari-jari 15 cm adalah ... (gunakan π ≈ 3,14)",
    keyText,
    machine,
    solver,
    claims,
  });
  const circle = (keyText: string, solver: string, claims: Claim[] = []) => ({
    type: "multiple_choice" as const,
    stem: "Keliling lingkaran berjari-jari 2 cm adalah ... (gunakan π ≈ 3,14)",
    keyText,
    machine: keyText.replace(/[^\d,/]/g, "").replace(",", "."),
    solver,
    claims,
  });
  const numeric = (expression: string, expected: string): Claim => ({
    type: "numeric_eval",
    expression,
    expected,
  });

  it.each<[string, Judged]>([
    [
      "a fraction next to the right one",
      {
        ...circle("90/7 cm", "12.857142857142858", [
          numeric("2*pi*2", "12.566370614359172"),
        ]),
        stem: "Keliling lingkaran berjari-jari 2 cm adalah ... (π = 22/7)",
      },
    ],
    [
      "a solver that says 13,4 for the key 13",
      circle("13", "13.4", [numeric("2*pi*2", "12.566370614359172")]),
    ],
    [
      "key 117,81 beside an unrelated claim",
      sector("117,81", "117.75", [numeric("2+2", "4")]),
    ],
    [
      "key 117,81 beside an intermediate claim",
      sector("117,81", "117.75", [numeric("pi*15^2", "706.5")]),
    ],
    [
      "key 13 cm for 12,56 cm",
      circle("13 cm", "13", [numeric("2*pi*2", "12.566370614359172")]),
    ],
    [
      "a stem with an unrelated negation",
      {
        ...circle("314,16 cm²", "314.16", [numeric("pi*10^2", "314.1592653589793")]),
        stem: "Luas daerah yang tidak diarsir pada lingkaran berjari-jari 10 cm (π = 3,14)",
      },
    ],
    [
      "a value of pi that is not one of the two",
      {
        ...circle("314,16 cm²", "314.16", [numeric("pi*10^2", "314.1592653589793")]),
        stem: "Luas lingkaran berjari-jari 10 cm (gunakan π = 22/7 atau 3,14)",
      },
    ],
    ["a key left in pi that is wrong", circle("5π cm", "12.56")],
    ["a key in words", circle("tiga belas cm", "13")],
    [
      "the live sector, 78,54",
      {
        ...sector("78,54", "78.54", [numeric("90/360*pi*10^2", "78.53981633974483")]),
        stem: "Luas juring 90° berjari-jari 10 cm (gunakan π ≈ 3,14)",
      },
    ],
    [
      "the live sector, 117,81",
      sector("117,81", "117.81", [numeric("1/6*pi*225", "117.80972450961724")]),
    ],
  ])("does not verify %s", async (_name, question) => {
    expect(["terverifikasi", "dicek_silang"]).not.toContain(
      (await judge(question)).status,
    );
  });

  it.each<[string, string]>([
    ["12,56 cm", "12.56"],
    ["$12{,}56$ cm persegi", "12.566370614359172"],
    ["12,6", "12.56"],
  ])("verifies the right key %s with the solver at %s", async (keyText, solver) => {
    const claim = numeric("2*pi*2", "12.56");
    const question = { ...circle(keyText, solver, [claim]), machine: "12.56" };
    expect((await judge(question)).status).toBe(
      solver === "12.56" || keyText.startsWith("$") ? "terverifikasi" : "ketidaksesuaian",
    );
  });

  it("does not contradict a whole key the question asks to round", async () => {
    const question = {
      ...circle("79 cm²", "78.5", [numeric("pi*5^2", "78.5")]),
      machine: "78.5",
      stem: "Luas lingkaran berjari-jari 5 cm (π = 3,14), dibulatkan ke satuan terdekat",
    };
    expect((await judge(question)).status).toBe("belum_dapat_diverifikasi");
    // Without that request a whole key is exact.
    expect((await judge({ ...question, stem: "Luas (π = 3,14)" })).status).toBe(
      "ketidaksesuaian",
    );
  });

  it("does not contradict an accepted form of a short answer", async () => {
    const question = {
      type: "short_answer" as const,
      stem: "Keliling lingkaran berjari-jari 2 cm (π = 22/7)",
      accepted: ["12,57"],
      keyText: "88/7 cm",
      machine: "88/7",
      solver: "12.57",
      claims: [numeric("2*pi*2", "12.571428571428571")],
    };
    expect((await judge(question)).status).not.toBe("ketidaksesuaian");
  });

  it("keeps a two-type check: a mismatch that only pi explains flags, never refuses", () => {
    const question = {
      stem_md: "Keliling (π ≈ 3,14)",
      options: ["12,56", "6,28", "25,12", "3,14"].map((text_md, i) => ({
        label: "ABCD"[i] as "A",
        text_md,
      })),
      correctLabel: "A" as const,
      answer: { display_md: "12,56", machine: "12.566370614359172" },
      explanation_md: "x",
      steps: ["a", "b"],
      verification_claims: [],
      metadata: { difficulty: "mudah" as const },
    };
    // The structural check itself says what it always said.
    expect(typeDef("multiple_choice").contentChecks(question)).toHaveLength(1);
  });
});
