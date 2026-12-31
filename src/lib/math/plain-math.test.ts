import katex from "katex";
import { describe, expect, it } from "vitest";
import { splitMath } from "@/components/math/split-math";
import { asTyped, withPlainMath } from "./plain-math";

const CONVERTED: [string, string][] = [
  ["x^2 + 3x = 10", "$x^2 + 3x = 10$"],
  ["Tentukan akar-akar x^2 - 5x + 6 = 0.", "Tentukan akar-akar $x^2 - 5x + 6 = 0$."],
  [
    "Hasil dari 3/4 + 1/2 adalah ...",
    "Hasil dari $\\frac{3}{4} + \\frac{1}{2}$ adalah ...",
  ],
  ["Hitung 2 1/2 - 3/4", "Hitung $2 \\frac{1}{2} - \\frac{3}{4}$"],
  ["Nilai dari sqrt(144) + √25 adalah", "Nilai dari $\\sqrt{144} + \\sqrt{25}$ adalah"],
  ["3/4 + 1/2 = ...", "$\\frac{3}{4} + \\frac{1}{2} =$ ..."],
  ["Berapakah 5^2 - 3^2 = ?", "Berapakah $5^2 - 3^2 =$ ?"],
  ["Luas lingkaran = pi*r^2", "Luas lingkaran $= \\pi \\times r^2$"],
  ["Selesaikan 2x + 3 <= 11", "Selesaikan $2x + 3 \\le 11$"],
  ["Tentukan x jika 3x - 2 >= 7!", "Tentukan x jika 3x - 2 >= 7!"],
  ["Tentukan x jika 3x - 2 >= 7.", "Tentukan x jika $3x - 2 \\ge 7$."],
  ["Untuk x != 0, sederhanakan.", "Untuk $x \\ne 0$, sederhanakan."],
  ["Hitung 12 * 15", "Hitung $12 \\times 15$"],
  ["Gunakan pi = 22/7.", "Gunakan $\\pi = \\frac{22}{7}$."],
  ["Sederhanakan (2^3 * 2^4) / 2^5", "Sederhanakan $\\frac{2^3 \\times 2^4}{2^5}$"],
  ["(x+1)/(x-2) = 3", "$\\frac{x+1}{x-2} = 3$"],
  [
    "Diketahui f(x) = x^2 - 4x + 3. Tentukan f(2).",
    "Diketahui $f(x) = x^2 - 4x + 3$. Tentukan f(2).",
  ],
  ["Nilai diskriminan b^2 - 4ac", "Nilai diskriminan $b^2 - 4ac$"],
  ["ax^2 + bx + c = 0", "$ax^2 + bx + c = 0$"],
  ["(a+b)^2 = a^2 + 2ab + b^2", "$(a+b)^2 = a^2 + 2ab + b^2$"],
  ["Berapa 2^10?", "Berapa $2^{10}$?"],
  ["x^(n+1) * x^2", "$x^{n+1} \\times x^2$"],
  ["Tulis 10^-3 sebagai desimal", "Tulis $10^{-3}$ sebagai desimal"],
  ["1/3 + 25% dari 60", "$\\frac{1}{3} + 25\\%$ dari 60"],
  // Arcs and sectors: the same unit above and below leaves one way to read it.
  [
    "Panjang busur = 90°/360° × 2 × 22/7 × 14",
    "Panjang busur $= \\frac{90^\\circ}{360^\\circ} \\times 2 \\times \\frac{22}{7} \\times 14$",
  ],
  ["(60°/360°) × 154", "$(\\frac{60^\\circ}{360^\\circ}) \\times 154$"],
  ["x/360° = 1/4", "$\\frac{x}{360^\\circ} = \\frac{1}{4}$"],
  ["25%/100% = 1/4", "$\\frac{25\\%}{100\\%} = \\frac{1}{4}$"],
  ["Hitung 1/2:1/4", "Hitung $\\frac{1}{2}:\\frac{1}{4}$"],
  ["Toni makan 2/8 bagian pizza.", "Toni makan $\\frac{2}{8}$ bagian pizza."],
  [
    "a. 1/2 + 1/3\nb. 3/5 - 1/5",
    "a. $\\frac{1}{2} + \\frac{1}{3}$\nb. $\\frac{3}{5} - \\frac{1}{5}$",
  ],
  ["1. x^2 = 49\n2. x^2 = 64", "1. $x^2 = 49$\n2. $x^2 = 64$"],
  ["- 3^2 + 4^2", "- $3^2 + 4^2$"],
  ["Hitung 12 : 3 * 2^2", "Hitung $12 : 3 \\times 2^2$"],
  ["√(x + 5) = 3", "$\\sqrt{x + 5} = 3$"],
  ["Jumlahkan 2√3 + 4√3", "Jumlahkan $2\\sqrt{3} + 4\\sqrt{3}$"],
  ["x/2 + 3 = 7", "$\\frac{x}{2} + 3 = 7$"],
  ["Panjang sisi miring √(6^2 + 8^2) cm", "Panjang sisi miring $\\sqrt{6^2 + 8^2}$ cm"],
  ["Keliling = 2 * pi * 7", "Keliling $= 2 \\times \\pi \\times 7$"],
  ["Jika 2^x = 32, maka x = ...", "Jika $2^x = 32$, maka x = ..."],
  ["Hasil (-3)^2 + 5 adalah", "Hasil $(-3)^2 + 5$ adalah"],
  ["Volume kubus 5^3 cm^3", "Volume kubus $5^3$ cm^3"],
  ["3/4 jam sama dengan berapa menit?", "$\\frac{3}{4}$ jam sama dengan berapa menit?"],
  ["x^2+3x-10=0, carilah x", "$x^2+3x-10=0$, carilah x"],
  ["Nilai x^2 jika x = -2,5", "Nilai $x^2$ jika x = -2,5"],
  ["Hitung 2,5^2 + 1.000/4", "Hitung $2,5^2 + \\frac{1.000}{4}$"],
  ["1/x^2 + x^2/4", "$\\frac{1}{x^2} + \\frac{x^2}{4}$"],
  ["Tentukan 3x/4 jika x = 8", "Tentukan $\\frac{3x}{4}$ jika x = 8"],
  ["V = 4/3 * pi * r^3", "$V = \\frac{4}{3} \\times \\pi \\times r^3$"],
  [
    "Hasil operasi hitung 3/4 + 5 * 2 adalah",
    "Hasil operasi hitung $\\frac{3}{4} + 5 \\times 2$ adalah",
  ],
  ["Luas = p * l dengan p = 5", "Luas $= p \\times l$ dengan p = 5"],
  ["Sederhanakan (2^2)x + √(2x)", "Sederhanakan $(2^2)x + \\sqrt{2x}$"],
  ["Sederhanakan x^2(x + 1)", "Sederhanakan $x^2(x + 1)$"],
  ["Hitung x² + 3/4 × 8", "Hitung $x^2 + \\frac{3}{4} \\times 8$"],
];

const LEFT_ALONE = [
  "",
  "Berapa banyak kelereng Ani setelah diberi 5 kelereng?",
  "Upacara dilaksanakan pada 12/08/2026.",
  "Rapat tanggal 17/8 di aula.",
  "Pada 08/12 ada ulangan.",
  "Harga buku Rp25.000 dan pensil Rp3.500.",
  "Iuran Rp 150.000/5 orang.",
  "Harga beras Rp12.000/kg.",
  "Kerjakan soal nomor 10-12.",
  "Suhu berkisar 25 - 30 derajat.",
  "Kecepatan mobil 60 km/jam.",
  "Massa jenis 2 g/cm^3 dan percepatan 10 m/s^2.",
  "Luas persegi 24 cm^2.",
  "Lantai seluas 3m^2 dicat.",
  "Satuannya m/s atau km/s.",
  "Diketahui titik A(2, 3) dan B(-1, 5). Tentukan panjang AB.",
  "Jawab dengan benar/salah dan/atau beri alasan.",
  "Latihan hari Senin s/d Jumat.",
  "Urutkan:\n1. bola\n2. balok\n3. kubus",
  "Hitung $x^2$ + 3/4",
  "Harganya $5 dan 1/2",
  "Sederhanakan \\frac{1}{2} + x^2",
  "Tahun ajaran 2025/2026.",
  "Kelas 7/8 digabung.",
  "Toko buka 24/7.",
  "Skor 3/4/5 dicatat.",
  "Nilai sin^2 x + cos^2 x = 1",
  "Hitung log 8/2",
  "Berapa 1/2x + 3 jika x = 4?",
  "Nilai 2x + 5 = 15, berapa x?",
  "Jika 3 x 4 = 12, berapa 12 : 4?",
  "Hitung 2^3 x 2^4",
  "Gunakan x**2 di Python.",
  "Hitung √x^2",
  "Ibu membeli 1 1/2kg telur.",
  "Tentukan nilai a_1 + 2^n",
  "Hitung 5! + 3",
  "Sebuah deret 1/2 + 1/4 + ...",
  "Panjang AB/CD = perbandingan sisi.",
  "Kode soal TP-3.1/A",
  "Lihat Bab 3/4.",
  "Hitung 3/4 x 8",
  "Nilai - 3^2 belum jelas",
  // An operation the problem defines itself: its sign is not a multiplication.
  "Jika a * b = 2a + b, tentukan nilai 3 * 4.",
  "Jika a*b berarti 2a + b, maka 3*4 = ...",
  "Pada suatu operasi, 5 * 2 menghasilkan 27.",
  "Didefinisikan p ^ q = p + 2q. Hitung 3 ^ 4.",
  "Jika 2 * 3 = 7 dan 4 * 5 = 13, maka 6 * 7 = ...",
  // "3!" is a factorial before "=".
  "Buktikan bahwa 3!=6",
  "Hitung n jika n!=120",
  "Nilai 5!= 120, benar atau salah?",
  // The power or the root may take in the letter too.
  "Tentukan x jika 2^2x = 16",
  "Selesaikan 3^2x-1 = 27",
  "Sederhanakan √2x",
  "Sederhanakan √25x^2",
  "Sederhanakan √2(x+1)",
  "Hitung 2^3^2",
  "Hitung 2^2 x",
];

describe("withPlainMath", () => {
  it.each(CONVERTED)("reads %j", (typed, expected) => {
    expect(withPlainMath(typed)).toBe(expected);
  });

  it.each(LEFT_ALONE)("leaves %j as typed", (typed) => {
    expect(withPlainMath(typed)).toBe(typed);
  });

  it.each(CONVERTED)("writes formulas KaTeX accepts for %j", (typed) => {
    for (const segment of splitMath(withPlainMath(typed))) {
      if (segment.kind === "text") continue;
      expect(() =>
        katex.renderToString(segment.value, { throwOnError: true, strict: "ignore" }),
      ).not.toThrow();
    }
  });

  it.each(CONVERTED)("keeps every number of %j", (typed) => {
    const numbers = (text: string) =>
      (text.replaceAll("²", "^2").match(/\d+/g) ?? []).sort();
    expect(numbers(withPlainMath(typed))).toEqual(numbers(typed));
  });

  it("gives the same text when run twice", () => {
    for (const [typed] of CONVERTED) {
      const once = withPlainMath(typed);
      expect(withPlainMath(once)).toBe(once);
    }
  });
});

const ALSO_TYPED = [
  "Hitung 1/(2x) + 3",
  "Nilai (2x)/3 jika x = 6",
  "Sederhanakan (x^2 - 4)/(x - 2)",
  "Hitung (3/4)/(1/2)",
  "Hasil (1/2 + 1/3) * 6",
  "Hitung 2(1/2 + 1/4)",
  "x <= 3",
  "x<=3 atau x>=7",
  "Jika y != 2x, gambarkan.",
  "Akar dari x^2 = 16 adalah x = ±4",
  "Hitung 5 ± 2^2",
  "Luas = 2pi*r",
  "Keliling = pi * d",
  "V = pi r^2 t",
  "Sudut 90° + 45°/3",
  "Diskon 12,5% * 80000",
  "sqrt(1/4) + sqrt(9/16)",
  "sqrt(sqrt(16)) = 2",
  "x sqrt(2) + sqrt(x^2 + 1)",
  "Hitung 2sqrt(3) * sqrt(3)",
  "3^(2x) = 81",
  "2^(-2) + 2^-3",
  "x^(1/2) * x^(3/2)",
  "Hitung 10^-2 * 10^5",
  "Hitung 4 ÷ 2^2",
  "-3/4 + 1/4",
  "Hitung (-2)^3 - (-1/2)",
  "Bandingkan 2/3 < 3/4",
  "Hitung 1 3/4 + 2 1/8",
  "f(x) = 3x^2 - 2x + 1, f(-1) = ...",
  "Titik (1/2, 3/4) pada bidang",
  "Persamaan x/3 - (x - 1)/2 = 5/6",
  "Hitung 3/4 dan $x^2$ juga",
  "Jawab: a) 1/2 b) 3/4",
];

describe("asTyped", () => {
  const typed = [...CONVERTED.map(([text]) => text), ...LEFT_ALONE, ...ALSO_TYPED];

  it.each(typed)("never changes what is saved for %j", (text) => {
    const stored = withPlainMath(text);
    expect(withPlainMath(asTyped(stored))).toBe(stored);
  });

  it.each([...CONVERTED.map(([text]) => text), ...ALSO_TYPED.slice(0, -2)])(
    "shows no LaTeX for %j",
    (text) => {
      expect(asTyped(withPlainMath(text))).not.toMatch(/[$\\{}]/);
    },
  );

  it.each([
    ["$x^2$", "x^2"],
    ["Hasil $\\frac{3}{4}$ adalah", "Hasil 3/4 adalah"],
    ["$\\frac{x+1}{x-2} = 3$", "(x+1)/(x-2) = 3"],
    ["$\\sqrt{144} + 2^{10}$", "sqrt(144) + 2^10"],
    ["$2 \\times \\pi \\times 7$", "2 * pi * 7"],
    ["$3x - 2 \\ge 7$", "3x - 2 >= 7"],
  ])("writes %j back as typed", (stored, expected) => {
    expect(asTyped(stored)).toBe(expected);
  });

  it.each([
    "$\\frac{1}{2}$ dan $\\alpha + 1$",
    "$x$ saja",
    "$$x^2$$",
    "Harga \\$5 dan $x^2$",
    "$\\dfrac{1}{2}$",
    "$a_{1} + a_{2}$",
    "$\\frac{1}{2$",
  ])("leaves %j as stored", (stored) => {
    expect(asTyped(stored)).toBe(stored);
  });
});

describe("hostile text", () => {
  const quickly = (text: string) => {
    const started = performance.now();
    const result = withPlainMath(text);
    expect(performance.now() - started).toBeLessThan(500);
    return result;
  };

  it("reads a long run of punctuation in linear time", () => {
    const text = `${".".repeat(80_000)}x`;
    expect(quickly(text)).toBe(text);
  });

  it.each([
    ["open brackets", `${"(".repeat(20_000)}x^2`],
    ["nested brackets", `${"(".repeat(20_000)}x^2${")".repeat(20_000)}`],
    ["roots", `${"sqrt(".repeat(5_000)}2${")".repeat(5_000)}`],
    ["signs", `${"-".repeat(20_000)}x^2`],
  ])("leaves too deep nesting of %s as typed", (_name, text) => {
    expect(quickly(text)).toBe(text);
  });
});
