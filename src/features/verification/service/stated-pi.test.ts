// A question that says "gunakan π ≈ 3,14" is checked with that value.
import { describe, expect, it } from "vitest";
import type { Claim } from "./claims";
import {
  evaluateUnderPi,
  piStatement,
  solverUnderPi,
  statedPi,
  type PiContext,
} from "./stated-pi";

describe("statedPi", () => {
  it.each<[string, "3.14" | "22/7" | null]>([
    ["Hitung luasnya. (Gunakan pi ≈ 3,14)", "3.14"],
    ["Gunakan $\\pi \\approx 3{,}14$.", "3.14"],
    ["Gunakan π = 3.14", "3.14"],
    ["Gunakan $\\pi = \\frac{22}{7}$.", "22/7"],
    ["(π ≈ 22/7)", "22/7"],
    ["Gunakan nilai π sebesar 3,14.", "3.14"],
    ["Ambil π, yaitu 22/7.", "22/7"],
    ["Gunakan pendekatan π dengan 3,14.", "3.14"],
    ["$\\pi{=}3{,}14$", "3.14"],
    ["π = \\text{3,14}", "3.14"],
    ["$\\pi = {22 \\over 7}$", "22/7"],
    ["Gunakan 22/7 sebagai nilai π.", "22/7"],
    ["Nilai π yang dipakai adalah 3,14.", "3.14"],
    ["π dibulatkan menjadi 3,14.", "3.14"],
    // A negation about something else says nothing about pi.
    ["Luas daerah yang tidak diarsir pada lingkaran (π = 3,14) adalah", "3.14"],
    ["Bagian yang tidak ditanami rumput, dengan π = 3,14 luasnya adalah", "3.14"],
    ["Luas permukaan tabung tanpa tutup berjari-jari 10 cm (π = 3,14).", "3.14"],
    ["Bangun yang bukan persegi, yaitu lingkaran berjari-jari 7 (π = 22/7)", "22/7"],
    ["Jangan gunakan π = 3,14.", null],
    ["Hitung tanpa menggunakan nilai π = 3,14.", null],
    ["Jawab tidak perlu memakai $\\pi = 3{,}14$.", null],
    ["Jangan gunakan 3,14.", null],
    ["Panjang tali 3,14 m.", null],
    ["Gunakan π = 22/7 atau 3,14.", null],
    ["Soal a memakai π = 3,14; soal b memakai π = 22/7.", null],
    ["Nyatakan jawaban dalam π.", null],
    ["Luas lingkaran adalah $\\pi r^2$; hitung 3,14 + 1.", null],
  ])("reads %s as %s", (text, expected) => {
    expect(statedPi(text)).toBe(expected);
  });
});

describe("piStatement", () => {
  it.each<[string, string | null]>([
    ["Gunakan π ≈ 3,14.", "3.14"],
    ["Gunakan π ≈ 3,1416.", "unclear"],
    ["Gunakan π = 22/7 atau 3,14.", "unclear"],
    ["Untuk π pakailah angka pecahan 22/7.", "unclear"],
    ["Jangan gunakan π = 3,14.", null],
    ["Nyatakan jawaban dalam π.", null],
    ["Panjang tali 3,14 m.", null],
  ])("reads %s as %s", (text, expected) => {
    expect(piStatement(text)).toBe(expected);
  });
});

const numeric = (expression: string, expected: string): Claim => ({
  type: "numeric_eval",
  expression,
  expected,
});
const key = (value: number, decimals: number) => ({ value, decimals });
const judged = (claim: Claim, context?: PiContext) => evaluateUnderPi(claim, context);

describe("claims under a stated value of pi", () => {
  it("keeps the failure of a claim that wrote 3.14 and gave the full-pi result", () => {
    const claim = numeric("1/6*3.14*225", "117.80972450961724");
    expect(judged(claim, { pi: "3.14", key: key(117.75, 2) }).status).toBe("fail");
  });

  it("takes no proof from a statement that computes nothing with pi", () => {
    const claim: Claim = {
      type: "statement_truth",
      index: 0,
      truth: true,
      expression: "12.57",
      value: "12.57",
    };
    expect(judged(claim, { pi: "3.14" }).status).toBe("unsupported");
    expect(judged({ ...claim, truth: false }, { pi: "3.14" }).status).toBe("fail");
  });

  it("keeps the failure of a statement the stated value cannot settle", () => {
    const claim: Claim = {
      type: "statement_truth",
      index: 0,
      truth: false,
      expression: "2*pi*2",
      value: "12.566370614359172",
    };
    expect(judged(claim).status).toBe("fail");
    expect(judged({ ...claim, relation: "<=" }, { pi: "3.14" }).status).not.toBe("pass");
  });

  it.each<[string, Claim, PiContext["key"], "3.14" | "22/7", string]>([
    // The sector: with 3,14 it is 78,50.
    [
      "a key from the full pi",
      numeric("90/360*pi*10^2", "78.53981633974483"),
      key(78.54, 2),
      "3.14",
      "fail",
    ],
    [
      "the same keyed with 3,14",
      numeric("90/360*pi*10^2", "78.53981633974483"),
      key(78.5, 1),
      "3.14",
      "pass",
    ],
    [
      "a claim with the stated result",
      numeric("1/6*pi*225", "117.75"),
      key(117.75, 2),
      "3.14",
      "pass",
    ],
    [
      "a claim that wrote 3.14 itself",
      numeric("1/6*3.14*225", "117.75"),
      key(117.81, 2),
      "3.14",
      "fail",
    ],
    [
      "a fraction beside the right one",
      numeric("2*pi*2", "12.566370614359172"),
      key(90 / 7, 0),
      "22/7",
      "unsupported",
    ],
    [
      "a whole key half a unit off",
      numeric("2*pi*2", "12.566370614359172"),
      key(13, 0),
      "3.14",
      "unsupported",
    ],
    [
      "a whole key with 22/7",
      numeric("2*pi*7", "43.982297150257104"),
      key(44, 0),
      "22/7",
      "pass",
    ],
    [
      "an unreadable key",
      numeric("2*pi*2", "12.566370614359172"),
      undefined,
      "3.14",
      "unsupported",
    ],
    [
      "an intermediate claim",
      numeric("pi*15^2", "706.8583470577034"),
      key(117.81, 2),
      "3.14",
      "unsupported",
    ],
    ["an unrelated claim", numeric("2+2", "4"), key(117.81, 2), "3.14", "unsupported"],
    ["a claim that was wrong", numeric("2*pi*2", "99"), key(12.56, 2), "3.14", "fail"],
  ])("judges %s", (_name, claim, written, pi, status) => {
    const context = { pi, key: written };
    expect(judged(claim, context).status).toBe(status);
    expect(judged(claim, context).claim).toEqual(claim);
  });

  it("is what it was without a stated value", () => {
    expect(judged(numeric("5*pi", "15.707963267948966")).status).toBe("pass");
    expect(judged(numeric("2+2", "4")).status).toBe("pass");
  });

  it("takes no proof from a choice claim, and keeps its failure", () => {
    const claim: Claim = {
      type: "choice_matches_answer",
      options: ["12,56", "25,12"],
      markedIndex: 0,
      answer: "12.56",
    };
    const context = { pi: "3.14" as const, key: key(12.56, 2) };
    expect(judged(claim, context).status).toBe("unsupported");
    expect(judged({ ...claim, answer: "12.566370614359172" }, context).status).toBe(
      "fail",
    );
  });

  it.each<[string, boolean, string]>([
    ["12.56", true, "pass"],
    ["12.57", true, "fail"],
    // Right with 3,14, but not by the stated result itself: what failed before still fails.
    ["12.566370614359172", false, "fail"],
    ["12.57", false, "unsupported"],
  ])("judges a statement that says %s, marked %s", (value, truth, status) => {
    const claim: Claim = {
      type: "statement_truth",
      index: 0,
      truth,
      expression: "2*pi*2",
      value,
    };
    expect(judged(claim, { pi: "3.14" }).status).toBe(status);
  });
});

describe("the second solver under a stated value of pi", () => {
  const context = { pi: "3.14" as const, key: key(12.56, 2) };
  const claims = [numeric("2*pi*2", "12.56")];
  const verdict = (
    before: "agree" | "disagree",
    machine: string,
    sameOption = true,
    used = claims,
  ) => solverUnderPi(before, { machine, sameOption }, used, context);

  it("never turns a value that is not the key into agreement", () => {
    expect(verdict("agree", "13.4")).toBe("disagree");
    expect(verdict("agree", "12.57")).toBe("disagree");
  });

  it("leaves a disagreement of one that fits the key", () => {
    expect(verdict("disagree", "12.56")).toBe("disagree");
  });

  it("agrees with exactly the full-pi value of a proven key, on the same option", () => {
    expect(verdict("disagree", "12.566370614359172")).toBe("agree");
    expect(verdict("disagree", "12.566370614359172", false)).toBe("disagree");
    expect(verdict("disagree", "12.566370614359172", true, [])).toBe("disagree");
  });
});
