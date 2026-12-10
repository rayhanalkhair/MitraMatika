// Isian singkat (and hitungan, the variant where the student writes the working).
import {
  CLAIM_SYNTAX_RULES,
  promptBlocks,
  TEXT_RULES,
  type GenerateMcParams,
} from "../generate-mc.id";
import { buildRegeneratePrompt, type RegenerationInput } from "../regenerate-mc.id";
import { HITUNGAN_VARIANT } from "@/lib/question-types";

export const GENERATE_SHORT_ANSWER_PROMPT_VERSION = "generate-short-answer.id@1";
export const GENERATE_SHORT_ANSWER_MATERIAL_PROMPT_VERSION = "generate-short-answer.id@2";

export const REGENERATE_SHORT_ANSWER_PROMPT_VERSION = "regenerate-short-answer.id@1";

export const buildRegenerateShortAnswerPrompt = (input: RegenerationInput) =>
  buildRegeneratePrompt(buildGenerateShortAnswerPrompt, input);

/** The composition row's variant that asks for the working. */
export { HITUNGAN_VARIANT };

export function shortAnswerPromptVersion(
  params: Pick<GenerateMcParams, "passages">,
): string {
  return params.passages && params.passages.length > 0
    ? GENERATE_SHORT_ANSWER_MATERIAL_PROMPT_VERSION
    : GENERATE_SHORT_ANSWER_PROMPT_VERSION;
}

export function buildGenerateShortAnswerPrompt(params: GenerateMcParams): {
  system: string;
  prompt: string;
} {
  const blocks = promptBlocks(params);
  const hitungan = params.variant === HITUNGAN_VARIANT;
  const kind = hitungan ? "hitungan" : "isian singkat";
  const system =
    "Kamu adalah asisten yang membuat soal isian singkat matematika SMP dalam Bahasa Indonesia, " +
    "sesuai Kurikulum Merdeka. Kamu HANYA boleh menggunakan cakupan topik yang diberikan sebagai " +
    "sumber materi — jangan menambah materi di luar itu. Kembalikan HANYA satu objek JSON yang " +
    "sesuai skema yang diminta, tanpa blok kode markdown dan tanpa teks lain di luar JSON." +
    blocks.materialSystem;
  const steps = hitungan
    ? "- Soal hitungan: siswa menuliskan cara pengerjaannya. Pilih soal yang memerlukan " +
      "minimal dua langkah, dan tulis minimal 2 langkah penyelesaian (steps) yang menunjukkan caranya."
    : "- Soal isian singkat: jawabannya cukup ditulis saja. Sertakan minimal 1 langkah " +
      "penyelesaian (steps).";

  const prompt = `Buat ${String(params.count)} soal ${kind} matematika untuk kelas ${String(params.grade)} SMP.

Topik: ${params.topicTitle}
Cakupan topik: ${params.topicScopeNotes}${blocks.objectivesBlock}
Tingkat kesulitan: ${params.difficulty}${blocks.levelBlock}${blocks.correctionBlock}${blocks.regenerationBlock}${blocks.materialBlock}

Ketentuan wajib untuk setiap soal:
- Tanpa pilihan jawaban. Jawabannya tepat SATU nilai: sebuah bilangan atau bentuk aljabar
  sederhana. Jangan membuat soal yang meminta penjelasan, gambar, atau lebih dari satu nilai.
- Kalimat soal harus jelas tentang bentuk jawaban yang diminta (satuan, dan pembulatan bila perlu).
- Field "answer.display_md": jawaban lengkap untuk guru, termasuk satuannya.
- Field "answer.unit": satuan jawaban saja, misalnya "cm"; "" bila tidak ada satuan.
- Field "answer.machine": nilainya saja, tanpa satuan dan tanpa "x =", misalnya "12.5" atau
  "2*x+3".
- Field "accepted": cara lain menulis nilai yang SAMA yang patut diterima guru, sebagai teks
  biasa tanpa LaTeX, misalnya ["1/2", "0,5", "50%"]; [] bila tidak ada.
${steps}
${blocks.styleRule}
${TEXT_RULES}- Sertakan explanation_md.${blocks.citationRule}
${CLAIM_SYNTAX_RULES}- Sertakan verification_claims yang menghitung jawaban akhir, HANYA memakai salah satu dari tiga
  jenis berikut, dengan field PERSIS seperti contoh (jangan gunakan nama field lain):
  { "type": "numeric_eval", "expression": "...", "expected": "..." }
  { "type": "expression_equivalent", "a": "...", "b": "...", "variables": ["..."] }
  { "type": "equation_solution", "equation": "...", "variable": "...", "solutions": ["..."] }
  Jangan membuat jenis klaim lain atau field lain di luar yang tercantum.
- Kembalikan objek JSON dengan bentuk PERSIS seperti contoh berikut (isi setiap nilai dengan
  konten soal yang sebenarnya — JANGAN menyalin contoh ini apa adanya, dan JANGAN gunakan nama
  field lain selain yang tercantum di sini):
  {
    "questions": [
      {
        "stem_md": "...",
        "answer": { "display_md": "...", "machine": "...", "unit": "..." },
        "accepted": ["..."],
        "explanation_md": "...",
        "steps": ["...", "..."],
        "verification_claims": [ { "type": "numeric_eval", "expression": "...", "expected": "..." } ],
        "metadata": { "difficulty": "${params.difficulty}"${blocks.levelField} }${blocks.citationField}
      }
    ]
  }
  Tanpa teks lain di luar JSON, dan tanpa blok kode markdown.`;

  return { system, prompt };
}
