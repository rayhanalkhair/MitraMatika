import { describe, expect, it } from "vitest";
import { parseQuantity, parseSurd } from "./quantity";

describe("parseQuantity", () => {
  it.each([
    ["12", 12, ""],
    ["-3", -3, ""],
    ["−3", -3, ""],
    ["0,5", 0.5, ""],
    [String.raw`$9{,}4$`, 9.4, ""],
    ["1.250", 1250, ""],
    ["1/2", 0.5, ""],
    [String.raw`$\frac{1}{2}$`, 0.5, ""],
    [String.raw`$-\dfrac{3}{4}$`, -0.75, ""],
    ["50%", 0.5, "%"],
    [String.raw`$50\%$`, 0.5, "%"],
    ["12 cm", 12, "cm"],
    [String.raw`$24\text{ cm}^2$`, 24, "cm^2"],
    [String.raw`$24\,\mathrm{cm}^{2}$`, 24, "cm^2"],
    ["24 cm²", 24, "cm^2"],
    ["5 m", 5, "m"],
    ["60 km/jam", 60, "km/jam"],
    ["45°", 45, "°"],
    [String.raw`$45^\circ$`, 45, "°"],
    [String.raw`$7\pi$ cm`, 7, "πcm"],
    ["Rp12.000", 12000, "rp"],
    ["Rp 12.000,00", 12000, "rp"],
    ["Rp12.000,-", 12000, "rp"],
    ["7 orang", 7, "orang"],
  ])("reads %s", (text, value, unit) => {
    expect(parseQuantity(text)).toEqual({ value, unit });
  });

  it.each([
    "Persegi",
    "x = 2",
    "2x",
    "3a^2",
    String.raw`$\sqrt{2}$`,
    "1 1/2",
    String.raw`$1\frac{1}{2}$`,
    String.raw`$-2\dfrac{1}{3}$ m`,
    "2 + 3",
    "(2, 3)",
    "1/0",
    "5 cm dan 6 cm",
    "",
  ])("refuses %s", (text) => {
    expect(parseQuantity(text)).toBeNull();
  });
});

describe("parseSurd", () => {
  it.each([
    [String.raw`$\sqrt{89}$`, Math.sqrt(89), ""],
    ["3√2", 3 * Math.sqrt(2), ""],
    [String.raw`$2\sqrt{3}$ cm`, 2 * Math.sqrt(3), "cm"],
    [String.raw`$-\sqrt{5}$`, -Math.sqrt(5), ""],
    [String.raw`$4 \times \sqrt{2}$`, 4 * Math.sqrt(2), ""],
  ])("reads %s", (text, value, unit) => {
    expect(parseSurd(text)).toEqual({ value, unit });
  });

  it.each([String.raw`$1 + \sqrt{2}$`, "2√2 + 1", String.raw`$\sqrt{x}$`, "√2 x", "13"])(
    "does not read %s",
    (text) => {
      expect(parseSurd(text)).toBeNull();
    },
  );
});
