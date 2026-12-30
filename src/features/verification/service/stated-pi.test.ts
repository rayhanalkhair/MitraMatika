// A question that says "gunakan π ≈ 3,14" is checked with that value.
import { describe, expect, it } from "vitest";
import type { Claim } from "./claims";
import { statedPi } from "./stated-pi";
import { verifyClaims } from "./verify";

describe("statedPi", () => {
  it.each<[string, "3.14" | "22/7" | null]>([
    ["Hitung luasnya. (Gunakan pi ≈ 3,14)", "3.14"],
    ["Gunakan $\\pi \\approx 3{,}14$.", "3.14"],
    ["Gunakan π = 3.14", "3.14"],
    ["Gunakan $\\pi = \\frac{22}{7}$.", "22/7"],
    ["(π ≈ 22/7)", "22/7"],
    ["Nyatakan jawaban dalam π.", null],
    ["Luas lingkaran adalah $\\pi r^2$; hitung 3,14 + 1.", null],
  ])("reads %s as %s", (text, expected) => {
    expect(statedPi(text)).toBe(expected);
  });
});

const numeric = (expression: string, expected: string): Claim => ({
  type: "numeric_eval",
  expression,
  expected,
});
const key = (value: number, decimals: number) => ({ value, decimals });

describe("claims under a stated value of pi", () => {
  it.each<[string, Claim, { value: number; decimals: number }, "3.14" | "22/7", string]>([
    // The sector: with 3,14 it is 78,50.
    [
      "a key from the full pi",
      numeric("90/360*pi*10^2", "78.53981633974483"),
      key(78.54, 2),
      "3.14",
      "fail",
    ],
    [
      "the same sector keyed with 3,14",
      numeric("90/360*pi*10^2", "78.53981633974483"),
      key(78.5, 1),
      "3.14",
      "pass",
    ],
    [
      "60 degrees of radius 15",
      numeric("1/6*pi*15^2", "117.80972450961724"),
      key(117.81, 2),
      "3.14",
      "fail",
    ],
    [
      "a claim that wrote 3.14 itself",
      numeric("1/6*3.14*225", "117.75"),
      key(117.81, 2),
      "3.14",
      "fail",
    ],
    [
      "a circumference of radius 2",
      numeric("2*pi*2", "12.566370614359172"),
      key(12.56, 2),
      "3.14",
      "pass",
    ],
    ["22/7 with r = 7", numeric("2*pi*7", "43.982297"), key(44, 0), "22/7", "pass"],
    [
      "22/7 keyed with the full pi",
      numeric("2*pi*7", "43.982297"),
      key(43.98, 2),
      "22/7",
      "fail",
    ],
  ])("judges %s", (_name, claim, written, pi, status) => {
    const [result] = verifyClaims([claim], { pi, key: written }).results;
    expect(result.status).toBe(status);
  });

  it("vouches for the machine answer when the key fits", () => {
    const [result] = verifyClaims([numeric("2*pi*2", "12.566370614359172")], {
      pi: "3.14",
      key: key(12.56, 2),
      machine: "12.56",
    }).results;
    expect(result.claim).toMatchObject({ expected: "12.56" });
  });

  it("leaves an answer in pi as it was", () => {
    const claim = numeric("5*pi", "15.707963267948966");
    expect(verifyClaims([claim], { pi: "3.14" }).status).toBe("terverifikasi");
    expect(verifyClaims([claim]).status).toBe("terverifikasi");
  });

  it("compares an option with an answer computed from the full pi", () => {
    const claim: Claim = {
      type: "choice_matches_answer",
      options: ["12,56", "25,12"],
      markedIndex: 0,
      answer: "12.566370614359172",
    };
    expect(verifyClaims([claim], { pi: "3.14", key: key(12.56, 2) }).status).toBe(
      "terverifikasi",
    );
    expect(verifyClaims([claim]).status).toBe("ketidaksesuaian");
  });

  it.each<[string, string]>([
    ["12.56", "terverifikasi"],
    ["12.57", "ketidaksesuaian"],
  ])("judges a statement that says %s", (value, status) => {
    const claim: Claim = {
      type: "statement_truth",
      index: 0,
      truth: true,
      expression: "2*pi*2",
      value,
    };
    expect(verifyClaims([claim], { pi: "3.14" }).status).toBe(status);
  });
});
