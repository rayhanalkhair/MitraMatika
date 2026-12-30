import { describe, expect, it } from "vitest";
import { statedResults } from "./stated-results";

describe("statedResults", () => {
  it.each([
    [
      String.raw`Jarak $36\text{ m}$; kawat kedua $39\text{ m}$`,
      [
        { value: 36, decimals: 0 },
        { value: 39, decimals: 0 },
      ],
    ],
    [
      String.raw`$L=24{,}87\,\text{m},\;W=2{,}57\,\text{m}$`,
      [
        { value: 24.87, decimals: 2 },
        { value: 2.57, decimals: 2 },
      ],
    ],
    [
      "20 anak tangga; jejak minimum 0,21 m",
      [
        { value: 20, decimals: 0 },
        { value: 0.21, decimals: 2 },
      ],
    ],
    [
      "$x = -3$ atau $x = 3$",
      [
        { value: -3, decimals: 0 },
        { value: 3, decimals: 0 },
      ],
    ],
    [
      "5 cm dan 6 cm",
      [
        { value: 5, decimals: 0 },
        { value: 6, decimals: 0 },
      ],
    ],
    // A percentage is held as a fraction, so its written decimals sit two places further on.
    [
      "50,5% dan 25%",
      [
        { value: 0.505, decimals: 3 },
        { value: 0.25, decimals: 2 },
      ],
    ],
    [
      "Rp12.000 dan Rp7.500",
      [
        { value: 12000, decimals: 0 },
        { value: 7500, decimals: 0 },
      ],
    ],
  ])("reads the results of %s", (text, expected) => {
    expect(statedResults(text)).toEqual(expected);
  });

  // One result, or a part that is not plainly one number: never guessed.
  it.each([
    "36 m",
    "24,87",
    String.raw`$\frac{3}{4}$`,
    String.raw`$3\sqrt{2}$`,
    "$(2, 3)$",
    "2 + 3; 5",
    "3x; 4x",
    "x dan y",
    "36 m, karena sudutnya siku-siku",
    "",
    `${"a ".repeat(200)}1; 2`,
  ])("has none for %s", (text) => {
    expect(statedResults(text)).toEqual([]);
  });
});
