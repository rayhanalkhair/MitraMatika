import { describe, expect, it } from "vitest";
import { unmarkExtraInfo } from "./extra-info";

describe("unmarkExtraInfo", () => {
  it("moves a labelled aside before the question, without its label", () => {
    expect(
      unmarkExtraInfo(
        "Ali mengukur sisi siku-siku segitiga pada sebuah papan kayu di rumah. Sisi pertama 3 cm, " +
          "sisi kedua 4 cm. Hitung panjang sisi miringnya. (Informasi tambahan: Papan kayu terbuat dari jati.)",
      ),
    ).toBe(
      "Ali mengukur sisi siku-siku segitiga pada sebuah papan kayu di rumah. Sisi pertama 3 cm, " +
        "sisi kedua 4 cm. Papan kayu terbuat dari jati. Hitung panjang sisi miringnya.",
    );
  });

  it("keeps math intact while finding the question", () => {
    expect(
      unmarkExtraInfo(
        "Titik $P(1, 2)$ dan $Q(1, 8)$ ada pada denah. Hitung $PQ$. (Informasi tambahan: Lapangan berumput hijau)",
      ),
    ).toBe(
      "Titik $P(1, 2)$ dan $Q(1, 8)$ ada pada denah. Lapangan berumput hijau. Hitung $PQ$.",
    );
  });

  it("puts the aside first in a one-sentence question", () => {
    expect(unmarkExtraInfo("Hitung $3^2 + 4^2$. (Info tambahan: Hari ini hujan.)")).toBe(
      "Hari ini hujan. Hitung $3^2 + 4^2$.",
    );
  });

  it("drops a bare label and keeps its sentence where it is", () => {
    expect(
      unmarkExtraInfo("Informasi tambahan: kebun itu ditanami jeruk. Hitung luas kebun."),
    ).toBe("Kebun itu ditanami jeruk. Hitung luas kebun.");
  });

  it("drops a clause saying the information is not needed", () => {
    expect(
      unmarkExtraInfo(
        "Selain itu, diketahui bahwa 6 siswa laki-laki dan 6 siswi perempuan, namun informasi ini " +
          "tidak diperlukan untuk menjawab soal.",
      ),
    ).toBe("Selain itu, diketahui bahwa 6 siswa laki-laki dan 6 siswi perempuan.");
  });

  it("drops a clause saying the aside is not needed", () => {
    expect(
      unmarkExtraInfo(
        "Titik pertama berada pada koordinat $A(3, 2)$. Hitung jarak $AB$. (Informasi tambahan: " +
          "luas ladang adalah $80\\ \\text{m}^2$, yang tidak diperlukan untuk menghitung jarak.)",
      ),
    ).toBe(
      "Titik pertama berada pada koordinat $A(3, 2)$. Luas ladang adalah $80\\ \\text{m}^2$. " +
        "Hitung jarak $AB$.",
    );
  });

  it("drops a bare clause saying the aside is not needed", () => {
    expect(
      unmarkExtraInfo(
        "Berapa jarak lurus antara kedua titik tersebut? (Informasi tambahan: suhu hari itu " +
          "$30^\\circ C$, tidak diperlukan untuk menghitung.)",
      ),
    ).toBe(
      "Suhu hari itu $30^\\circ C$. Berapa jarak lurus antara kedua titik tersebut?",
    );
  });

  it("treats a bracketed aside that calls itself irrelevant as extra information", () => {
    expect(
      unmarkExtraInfo(
        "Sebuah segitiga siku-siku memiliki sisi siku-siku $9$ cm dan $12$ cm. Hitung panjang sisi " +
          "miringnya. (Warna segitiga biru, tidak relevan.)",
      ),
    ).toBe(
      "Sebuah segitiga siku-siku memiliki sisi siku-siku $9$ cm dan $12$ cm. Warna segitiga biru. " +
        "Hitung panjang sisi miringnya.",
    );
    expect(
      unmarkExtraInfo(
        "Titik $A$ di $(1, 2)$ dan $B$ di $(4, 6)$. Berapakah jarak $A$ dan $B$? (Suhu udara saat " +
          "pengukuran $30^\\circ$C, tidak berpengaruh pada hasil.)",
      ),
    ).toBe(
      "Titik $A$ di $(1, 2)$ dan $B$ di $(4, 6)$. Suhu udara saat pengukuran $30^\\circ$C. " +
        "Berapakah jarak $A$ dan $B$?",
    );
  });

  it("leaves other brackets alone", () => {
    const text =
      "Titik $A(1, 2)$ ada di kebun (sebelah barat). Hitung jaraknya ke $(0, 0)$.";
    expect(unmarkExtraInfo(text)).toBe(text);
  });

  it("leaves a question about what is not needed alone", () => {
    const text =
      "Pak Ali membeli 20 ubin. Berapa ubin yang tidak diperlukan untuk lantai itu?";
    expect(unmarkExtraInfo(text)).toBe(text);
  });

  it("leaves a text without markers as it is", () => {
    const text =
      "Pak Budi menemukan tiga batang kayu. Apakah membentuk segitiga siku-siku?";
    expect(unmarkExtraInfo(text)).toBe(text);
  });
});
