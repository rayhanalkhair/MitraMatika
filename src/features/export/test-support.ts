// Test fixtures for the export tests: an approval snapshot with its version content, and a template.
import type { TemplateView } from "@/features/templates";
import type { ExportSnapshot, ExportVersion } from "./service/document-model";
import type { EssayExportVersion } from "./service/layouts/essay";
import type { TwoTierExportVersion } from "./service/layouts/two-tier";
import type { McExportVersion } from "./service/layouts/mc";
import type { MatchingExportVersion } from "./service/layouts/matching";
import type { ComplexChoiceExportVersion } from "./service/layouts/complex-choice";
import type { ShortAnswerExportVersion } from "./service/layouts/short-answer";

type Label = "A" | "B" | "C" | "D";

type Extras = Pick<ExportVersion, "figure" | "stimulus">;

export function version(
  stemMd: string,
  correct: Label = "B",
  overrides: Partial<McExportVersion> & Extras = {},
): McExportVersion & Extras {
  return {
    type: "multiple_choice",
    stemMd,
    options: (["A", "B", "C", "D"] as const).map((label) => ({
      label,
      textMd: `Pilihan ${label}`,
    })),
    correctLabel: correct,
    steps: ["Langkah satu.", "Langkah dua."],
    explanationMd: "",
    ...overrides,
  };
}

export function shortVersion(
  stemMd: string,
  overrides: Partial<ShortAnswerExportVersion> = {},
): ShortAnswerExportVersion {
  return {
    type: "short_answer",
    stemMd,
    hitungan: false,
    answerDisplayMd: "$\\frac{3}{4}$",
    unit: null,
    accepted: [],
    steps: ["Langkah satu."],
    explanationMd: "",
    ...overrides,
  };
}

export function complexVersion(
  stemMd: string,
  variant: ComplexChoiceExportVersion["variant"],
  statements: [string, boolean][],
): ComplexChoiceExportVersion {
  return {
    type: "complex_choice",
    stemMd,
    variant,
    statements: statements.map(([textMd, correct]) => ({ textMd, correct })),
    steps: ["Langkah satu."],
    explanationMd: "",
  };
}

export function matchingVersion(
  stemMd: string,
  premises: [string, string][],
  responses: string[],
): MatchingExportVersion {
  return {
    type: "matching",
    stemMd,
    premises: premises.map(([textMd, response]) => ({ textMd, response })),
    responses,
    steps: ["Langkah satu."],
    explanationMd: "",
  };
}

export function essayVersion(
  stemMd: string,
  overrides: Partial<EssayExportVersion> = {},
): EssayExportVersion {
  return {
    type: "essay",
    stemMd,
    answerDisplayMd: "Jawaban model.",
    keyPoints: ["Poin satu.", "Poin dua."],
    steps: ["Langkah satu."],
    explanationMd: "",
    ...overrides,
  };
}

export function twoTierVersion(
  stemMd: string,
  correct: Label,
  reason: Label,
): TwoTierExportVersion {
  const options = (word: string) =>
    (["A", "B", "C", "D"] as const).map((label, i) => ({
      label,
      textMd: `${word} ${String(i + 1)}`,
    }));
  return {
    type: "two_tier",
    stemMd,
    options: options("Jawab"),
    correctLabel: correct,
    reason: { options: options("Sebab"), correctLabel: reason },
    steps: ["Langkah satu."],
    explanationMd: "",
  };
}

/** Two sections: s1 has i1..i3, s2 has i4..i5. Stem of item N is "Soal iN". */
export function snapshot(
  overrides: Partial<ExportSnapshot> = {},
  versions: Record<string, ExportVersion> = {},
): ExportSnapshot {
  const ids = [
    ["s1", ["i1", "i2", "i3"]],
    ["s2", ["i4", "i5"]],
  ] as const;
  const answers: Label[] = ["A", "B", "C", "D", "A"];
  const map = new Map<string, ExportVersion>();
  const sections = ids.map(([sectionId, items]) => ({
    id: sectionId,
    title: sectionId === "s1" ? "A. Pilihan ganda" : "B. Lanjutan",
    instructionsMd: sectionId === "s2" ? "Pilih satu jawaban." : null,
    items: items.map((itemId) => {
      const n = Number(itemId.slice(1));
      map.set(
        `v-${itemId}`,
        versions[itemId] ?? version(`Soal ${itemId}`, answers[n - 1]),
      );
      return {
        itemId,
        questionId: `q-${itemId}`,
        versionId: `v-${itemId}`,
        storedPoints: 0,
        questionApproved: true,
        pinnedIsApproved: true,
        trashed: false,
        mismatch: false,
        overridden: false,
      };
    }),
  }));
  return {
    assessmentId: "a1",
    title: "Ulangan Bab 1",
    kind: "ulangan_harian",
    grade: 7,
    examDate: "2026-11-17",
    durationMinutes: 90,
    instructionsMd: "Berdoalah dahulu.",
    scoringMode: "equal",
    shuffleSeed: null,
    template: {
      id: "t1",
      trashed: false,
      printed: {
        schoolName: "SMP Negeri 1 Contoh",
        headerLines: [],
        logo: null,
        subject: "Matematika",
        studentFields: [],
        defaultInstructionsMd: null,
        paperSize: "A4",
        font: "times",
      },
    },
    sections,
    versions: map,
    ...overrides,
  };
}

/**
 * Every kind of rule on a mixed paper: a pilihan ganda without one, isian singkat rounded,
 * within a tolerance and exact, and an uraian.
 */
export function ruledSnapshot(): ExportSnapshot {
  return snapshot(
    {},
    {
      i1: version("Soal pilihan", "B"),
      i2: shortVersion("Berapa panjang diagonalnya?", {
        answerDisplayMd: "7,07",
        unit: "cm",
        answerRules: { exactness: { kind: "round", places: 2 }, unit: "required" },
      }),
      i3: shortVersion("Hitung kelilingnya.", {
        hitungan: true,
        answerDisplayMd: "31,4",
        unit: "m",
        answerRules: {
          exactness: { kind: "tolerance", amount: "0.5" },
          unit: "optional",
        },
      }),
      i4: shortVersion("Berapa hasilnya?", {
        answerRules: { exactness: { kind: "exact" }, unit: "required" },
      }),
      i5: essayVersion("Hitung luas lingkaran itu.", {
        unit: "cm^2",
        answerRules: { exactness: { kind: "round", places: 0 }, unit: "required" },
      }),
    },
  );
}

/** `count` long items in one section: each stem starts AWAL-nn and ends AKHIR-nn. */
export function longSnapshot(count: number) {
  const base = snapshot();
  const versions = new Map(base.versions);
  const filler =
    "Sebuah toko menjual buku tulis dengan harga yang berbeda setiap minggu sehingga pembeli " +
    "perlu menghitung total belanja dengan cermat sebelum membayar di kasir. ";
  const items = Array.from({ length: count }, (_, index) => {
    const n = String(index + 1).padStart(2, "0");
    versions.set(
      `v-long-${n}`,
      version(`AWAL-${n} ${filler.repeat(3)}Berapakah hasilnya? AKHIR-${n}`, "A"),
    );
    return {
      ...base.sections[0].items[0],
      itemId: `long-${n}`,
      questionId: `q-long-${n}`,
      versionId: `v-long-${n}`,
    };
  });
  return snapshot({
    sections: [{ ...base.sections[0], items }],
    versions,
  });
}

export const template: TemplateView = {
  id: "t1",
  rowVersion: 1,
  name: "Standar",
  schoolName: "SMP Negeri 1 Contoh",
  headerLines: ["PEMERINTAH KOTA CONTOH", "DINAS PENDIDIKAN", "Jl. Merdeka No. 1"],
  subject: "Matematika",
  studentFields: ["name", "class"],
  defaultInstructions: "Kerjakan dengan jujur.",
  paperSize: "A4",
  font: "times",
  answerLines: 6,
  isDefault: true,
  hasLogo: false,
};
