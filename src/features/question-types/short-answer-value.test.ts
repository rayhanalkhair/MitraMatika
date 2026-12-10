import { describe, expect, it } from "vitest";
import { parseQuantity } from "./quantity";
import { compareValues, isEvaluable, machineValueOf } from "./short-answer-value";

const machine = { b: "machine" } as const;

describe("compareValues, what a review found", () => {
  it.each([
    // pi and variables are never a unit
    ["$5\\pi$", "5", "different"],
    ["5pi", "5", "different"],
    ["$10\\pi$ cm", "31.41592653589793", "equal"],
    ["2ab", "2", "unknown"],
    ["3xy", "3", "unknown"],
    // three decimals are not a thousand
    ["3,142", "3142", "different"],
    ["1,125", "1125", "different"],
    // speed and time units
    ["$20$ m/s", "20", "equal"],
    ["5 s", "5", "equal"],
    // correct rounding
    ["7,33", "7*pi/3", "equal"],
    ["0,67", "2/3", "equal"],
    ["33,33%", "1/3", "equal"],
    ["1.234,57", "1234.5678", "equal"],
    ["12,34%", "0.1278", "different"],
    // mixed numbers
    ["1 1/2", "1.5", "equal"],
    ["$1\\frac{1}{2}$", "1.5", "equal"],
    // a machine value keeps its dot as the decimal point
    ["3,142", "3.142", "equal"],
  ])("%s against the machine value %s is %s", (written, value, expected) => {
    expect(compareValues(written, value, machine)).toBe(expected);
  });

  it("ignores the unit the question asks for", () => {
    expect(compareValues("12 kelereng", "12", { b: "machine", unit: "kelereng" })).toBe(
      "equal",
    );
    expect(compareValues("12 kelereng", "12", machine)).toBe("unknown");
  });

  it.each([
    // the asked unit is a whole unit, not the end of another
    ["500 cm", "5", "m", "unknown"],
    ["5000 mm", "5", "m", "unknown"],
    ["5 cm", "5", "m", "unknown"],
    ["100m", "100", "m", "equal"],
    ["100m", "100", undefined, "unknown"],
    ["250g", "250", "g", "equal"],
    ["5 l", "5", "liter", "equal"],
    ["5 meter", "5", "m", "equal"],
    // scientific notation as a teacher writes it
    ["1,5 \u00d7 10^3", "1500", undefined, "equal"],
    ["1,5 x 10^3", "1500", undefined, "equal"],
    // a list or a point is not a decimal
    ["2, 3", "2.3", undefined, "unknown"],
    ["(2,3)", "2.3", undefined, "unknown"],
  ])("%s against %s in unit %s is %s", (written, value, unit, expected) => {
    expect(compareValues(written, value, { b: "machine", unit })).toBe(expected);
  });

  it("keeps a point as written when a teacher types it", () => {
    expect(machineValueOf("(2,3)")).toBe("(2,3)");
    expect(isEvaluable("(2,3)")).toBe(false);
  });

  it("stays quick on long input", () => {
    const long = `\\frac{${" ".repeat(20_000)}`;
    const started = performance.now();
    expect(parseQuantity(long)).toBeNull();
    expect(compareValues(long, "1", machine)).toBe("unknown");
    expect(isEvaluable(long)).toBe(false);
    expect(parseQuantity(`\\frac{${" ".repeat(250)}`)).toBeNull();
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});

describe("machineValueOf", () => {
  it.each([
    ["$5\\pi$ cm", "cm", "5 pi"],
    ["2ab", "", "2ab"],
    ["$1\\frac{1}{2}$", "", "1.5"],
    ["3,142", "", "3.142"],
    ["12 kelereng", "kelereng", "12"],
    ["$\\frac{x+1}{2}$", "", "(x+1)/(2)"],
  ])("%s (unit %s) is %s", (display, unit, expected) => {
    expect(machineValueOf(display, unit)).toBe(expected);
  });
});
