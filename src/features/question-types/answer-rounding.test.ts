import { describe, expect, it } from "vitest";
import type { AnswerRules } from "@/lib/answer-rules";
import { piContext } from "./pi-context";
import {
  fitAnswerRules,
  isRounding,
  keyWithinRules,
  roundValue,
  withinRules,
} from "./short-answer-value";

type Places = 0 | 1 | 2 | 3;

const rules = (
  exactness: AnswerRules["exactness"],
  unit: AnswerRules["unit"] = "required",
): AnswerRules => ({ exactness, unit });
const exact = rules({ kind: "exact" });
const round = (places: Places) => rules({ kind: "round", places });
const within = (amount: string) => rules({ kind: "tolerance", amount });

const machine = { b: "machine" } as const;

describe("rounding a value on its decimal text", () => {
  it.each<[string, Places, string]>([
    ["22/3", 0, "7"],
    ["22/3", 1, "7.3"],
    ["22/3", 2, "7.33"],
    ["22/3", 3, "7.333"],
    ["0.125", 2, "0.13"],
    ["1.005", 2, "1.01"],
    ["2.5", 0, "3"],
    ["-2.5", 0, "-3"],
    ["-0.125", 2, "-0.13"],
    ["-0.001", 2, "0"],
    ["1/8", 2, "0.13"],
    ["201/200", 2, "1.01"],
    // Binary floats put these below the half.
    ["1 + 0.005", 2, "1.01"],
    ["3 * 0.335", 2, "1.01"],
    ["(1/3 + 2/3) * 2.675", 2, "2.68"],
    ["sqrt(0.015625)", 2, "0.13"],
    ["pi", 2, "3.14"],
    ["12", 2, "12"],
    ["9.996", 2, "10"],
    ["1.5e-3", 3, "0.002"],
  ])("%s at %i is %s", (value, places, expected) => {
    expect(roundValue(value, places)).toBe(expected);
  });

  it("reads a written number the teacher's way", () => {
    expect(roundValue("1.234,565", 2, "written")).toBe("1234.57");
    expect(roundValue("$1\\frac{1}{8}$", 2, "written")).toBe("1.13");
  });

  it("has nothing to round in algebra, words or an oversized power", () => {
    expect(roundValue("2*x + 1", 2)).toBeNull();
    expect(roundValue("segitiga", 2)).toBeNull();
    expect(roundValue("9^999999999", 2)).toBeNull();
  });
});

describe("the written key under a rule", () => {
  it.each<[string, string, Places, string]>([
    ["7", "22/3", 0, "equal"],
    ["7,3", "22/3", 1, "equal"],
    ["7,33", "22/3", 2, "equal"],
    ["7,333", "22/3", 3, "equal"],
    ["7,30", "22/3", 2, "different"],
    ["7,333", "22/3", 2, "different"],
    ["7,333", "7.333", 2, "different"],
    ["0,13", "0.125", 2, "equal"],
    ["0,12", "0.125", 2, "different"],
    ["-3", "-2.5", 0, "equal"],
    ["-2", "-2.5", 0, "different"],
    ["1,01", "1.005", 2, "equal"],
    // The exact value written exactly names the same answer.
    ["22/3", "22/3", 2, "equal"],
    ["$\\frac{22}{3}$", "7.333333", 2, "equal"],
    ["7/2", "22/3", 2, "different"],
    ["33,33%", "1/3", 2, "equal"],
    ["33%", "33.3", 0, "equal"],
    ["0,5%", "0.5", 1, "equal"],
    ["133%", "1.3333", 0, "equal"],
    // 0.3 is 30%, not a third of a percent.
    ["0%", "0.3", 0, "different"],
    ["33%", "0.45", 0, "different"],
    ["1.235", "1234.6", 0, "equal"],
    ["7,33 cm", "22/3", 2, "equal"],
    ["2*x + 3", "3 + 2*x", 2, "equal"],
    ["2*x + 1", "3 + 2*x", 2, "different"],
    ["segitiga", "2", 2, "unknown"],
    ["7,33 m", "22/3", 2, "unknown"],
  ])("%s for %s at %i is %s", (written, value, places, expected) => {
    const options = { ...machine, unit: written.endsWith(" m") ? "cm" : "" };
    expect(keyWithinRules(written, value, round(places), options)).toBe(expected);
  });

  it("is compared as before without rounding", () => {
    for (const rule of [null, undefined, exact, within("1")]) {
      expect(keyWithinRules("7,33", "22/3", rule, machine)).toBe("equal");
      expect(keyWithinRules("7", "22/3", rule, machine)).toBe("different");
    }
  });
});

describe("a unit named like a member of every object", () => {
  it.each(["constructor", "toString", "valueOf", "__proto__"])("%s is a unit", (unit) => {
    const options = { ...machine, unit };
    expect(keyWithinRules(`7,3 ${unit}`, "22/3", round(1), options)).toBe("equal");
  });
});

describe("another accepted form under a rule", () => {
  it.each<[string, string, AnswerRules | null, string]>([
    ["7,33", "22/3", round(2), "equal"],
    ["22/3", "22/3", round(2), "equal"],
    ["7,333", "7.333", round(2), "equal"],
    ["7,333", "22/3", round(2), "different"],
    ["7", "22/3", within("0.5"), "equal"],
    ["7,83", "7.33", within("0.5"), "equal"],
    ["7,84", "7.33", within("0.5"), "different"],
    ["-7", "-22/3", within("0.5"), "equal"],
    ["30%", "1/3", within("5"), "equal"],
    ["2*x + 1", "3 + 2*x", within("5"), "different"],
    ["7", "22/3", exact, "different"],
    ["7,33", "22/3", null, "equal"],
  ])("%s for %s under %o is %s", (form, value, rule, expected) => {
    expect(withinRules(form, value, rule, machine)).toBe(expected);
  });
});

describe("fitting a default to an answer", () => {
  const fit = (
    defaults: AnswerRules,
    written: string | null,
    value: string | null,
    more: { texts?: string[]; typed?: boolean } = {},
  ) => fitAnswerRules(defaults, { written, value, ...more }).exactness;
  const EXACT = { kind: "exact" };
  const places = (n: Places) => ({ kind: "round", places: n });

  it("keeps algebra and what is no number exact", () => {
    for (const defaults of [round(2), within("1")]) {
      expect(fit(defaults, "2x + 3", "2*x + 3")).toEqual(EXACT);
      expect(fit(defaults, "segitiga", "2")).toEqual(EXACT);
      expect(fit(defaults, null, "x + 1")).toEqual(EXACT);
    }
  });

  it("leaves an answer that ends in time exact", () => {
    expect(fit(round(0), "12", "12")).toEqual(EXACT);
    expect(fit(round(1), "12,5", "12.5")).toEqual(EXACT);
    expect(fit(round(2), "12", "12")).toEqual(EXACT);
    expect(fit(round(2), "-0,25", "-0.25")).toEqual(EXACT);
    expect(fit(round(2), "1.000", "1000")).toEqual(EXACT);
    expect(fit(round(2), "25%", "0.25")).toEqual(EXACT);
  });

  it("leaves a key written as a fraction, a root or pi exact", () => {
    expect(fit(round(2), "22/3", "22/3")).toEqual(EXACT);
    expect(fit(round(2), "$\\frac{5}{6}$", "0.8333333333")).toEqual(EXACT);
    expect(fit(round(0), "22/7", "22/7")).toEqual(EXACT);
    expect(fit(round(2), "$5\\sqrt{2}$", "5*sqrt(2)")).toEqual(EXACT);
    expect(fit(round(2), "$25\\pi$", "25*pi")).toEqual(EXACT);
    expect(fit(exact, "22/3", "22/3")).toEqual(EXACT);
  });

  it("takes the rounding the question states over any default", () => {
    const texts = ["Hitung rata-ratanya. Bulatkan sampai satu desimal."];
    for (const defaults of [exact, round(2), within("1")]) {
      expect(fit(defaults, "7,3", "22/3", { texts })).toEqual(places(1));
      expect(fit(defaults, "7,3", "7.3", { texts })).toEqual(places(1));
      expect(fit(defaults, null, "22/3", { texts })).toEqual(places(1));
    }
    // Also over a key with other decimals, which the checks then refuse.
    expect(fit(exact, "7,33", "22/3", { texts })).toEqual(places(1));
    expect(fit(exact, "2x + 3", "2*x + 3", { texts })).toEqual(EXACT);
  });

  it("reads a typed answer with just the default's decimals as rounded", () => {
    const typed = true;
    expect(fit(round(2), "7,33", "7.33", { typed })).toEqual(places(2));
    expect(fit(round(1), "7,33", "7.33", { typed })).toEqual(EXACT);
    expect(fit(round(2), "7,33", "7.33")).toEqual(EXACT);
    // Nothing tells a whole number from a rounded one.
    expect(fit(round(0), "12", "12", { typed })).toEqual(EXACT);
    expect(fit(round(2), "22/3", "22/3", { typed })).toEqual(EXACT);
  });

  it("never makes a default contradict the key", () => {
    expect(fit(round(0), "12,5", "12.5")).toEqual(EXACT);
    expect(fit(round(2), "7,333", "7.333")).toEqual(EXACT);
    expect(fit(round(2), "8", "22/3")).toEqual(EXACT);
  });

  it("stores a tolerance for a number", () => {
    expect(fit(within("0.5"), "12", "12")).toEqual(within("0.5").exactness);
    expect(fit(within("0.5"), null, "22/3")).toEqual(within("0.5").exactness);
  });

  it.each<[string, string, Places]>([
    ["7", "22/3", 0],
    ["7,3", "22/3", 1],
    ["7,33", "22/3", 2],
    ["7,333", "22/3", 3],
    ["3,14", "pi", 2],
    ["-0,13", "-0.125", 2],
    ["33,33%", "1/3", 2],
    ["12", "11.6", 0],
  ])("reads the rounding of the key %s for %s", (written, value, k) => {
    for (const defaults of [exact, round(2), within("1")]) {
      expect(fit(defaults, written, value)).toEqual(places(k));
    }
  });

  it("does not read a zero as the rounding of a small value", () => {
    expect(fit(exact, "0", "0.3")).toEqual(EXACT);
    expect(isRounding("0", "0.3", machine)).toBe(false);
    expect(isRounding("7", "22/3", machine)).toBe(true);
    expect(isRounding("0", "0", machine)).toBe(true);
  });

  it("does not read more than three decimals as a rounding", () => {
    expect(fit(exact, "7,3333", "22/3")).toEqual(EXACT);
    expect(fit(round(2), "7,3333", "22/3")).toEqual(EXACT);
  });

  it("keeps the unit choice of the default", () => {
    const optional = rules({ kind: "round", places: 2 }, "optional");
    expect(
      fitAnswerRules(optional, { written: "12 cm", value: "12", unit: "cm" }),
    ).toEqual(rules({ kind: "exact" }, "optional"));
  });

  it("fits a worked answer by its value alone", () => {
    expect(fit(round(2), null, "22/3")).toEqual(places(2));
    expect(fit(round(2), null, "7.333333")).toEqual(places(2));
    expect(fit(round(2), null, "7.333")).toEqual(places(2));
    expect(fit(round(2), null, "7.5")).toEqual(EXACT);
  });

  it("keeps a worked answer exact when the question wants a fraction, a root or pi", () => {
    for (const stem of [
      "Nyatakan hasilnya sebagai pecahan paling sederhana.",
      "Tuliskan dalam bentuk akar.",
      "Nyatakan luasnya dalam $\\pi$.",
      "Nyatakan dalam bentuk π.",
    ]) {
      expect(fit(round(2), null, "22/3", { texts: [stem] })).toEqual(EXACT);
    }
    for (const stem of ["Tulis sebagai pecahan desimal.", "Hitung rata-ratanya."]) {
      expect(fit(round(2), null, "22/3", { texts: [stem] })).toEqual(places(2));
    }
  });

  it("keeps the default of a worked answer whose value nobody can read, but asks no rounding", () => {
    expect(fit(within("0.5"), null, null)).toEqual(within("0.5").exactness);
    expect(fit(exact, null, null)).toEqual(EXACT);
    expect(fit(round(2), null, null)).toEqual(EXACT);
    const texts = ["Bulatkan sampai satu desimal."];
    expect(fit(exact, null, null, { texts })).toEqual(places(1));
  });

  it("leaves a difference that only pi explains exact", () => {
    const question = {
      stem_md: "Keliling lingkaran berjari-jari 2 cm (gunakan π ≈ 3,14) adalah ...",
      answer: { display_md: "12,56", machine: "4*pi" },
    };
    for (const defaults of [round(2), within("0.5")]) {
      expect(
        fitAnswerRules(
          defaults,
          { written: "12,56", value: "12.566370614359172" },
          piContext(question),
        ).exactness,
      ).toEqual(EXACT);
    }
    expect(fit(round(2), "3,14", "22/7")).toEqual(places(2));
  });
});
