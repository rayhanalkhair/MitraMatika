// Uraian (D-010): a model answer, key points and steps, with one score.
import {
  CLAIM_SYNTAX_RULES,
  promptBlocks,
  TEXT_RULES,
  type GenerateMcParams,
} from "../generate-mc.id";
import { buildRegeneratePrompt, type RegenerationInput } from "../regenerate-mc.id";

export const GENERATE_ESSAY_PROMPT_VERSION = "generate-essay.id@1";
export const GENERATE_ESSAY_MATERIAL_PROMPT_VERSION = "generate-essay.id@2";
export const REGENERATE_ESSAY_PROMPT_VERSION = "regenerate-essay.id@1";

export const buildRegenerateEssayPrompt = (input: RegenerationInput) =>
  buildRegeneratePrompt(buildGenerateEssayPrompt, input);

export function essayPromptVersion(params: Pick<GenerateMcParams, "passages">): string {
  return params.passages && params.passages.length > 0
    ? GENERATE_ESSAY_MATERIAL_PROMPT_VERSION
    : GENERATE_ESSAY_PROMPT_VERSION;
}

export function buildGenerateEssayPrompt(params: GenerateMcParams): {
  system: string;
  prompt: string;
} {
  const blocks = promptBlocks(params);
  const system =
    "Kamu adalah asisten yang membuat soal uraian matematika SMP dalam Bahasa Indonesia, " +
    "sesuai Kurikulum Merdeka. Kamu HANYA boleh menggunakan cakupan topik yang diberikan sebagai " +
    "sumber materi — jangan menambah materi di luar itu. Kembalikan HANYA satu objek JSON yang " +
    "sesuai skema yang diminta, tanpa blok kode markdown dan tanpa teks lain di luar JSON." +
    blocks.materialSystem;

  const prompt = `Buat ${String(params.count)} soal uraian matematika untuk kelas ${String(params.grade)} SMP.

Topik: ${params.topicTitle}
Cakupan topik: ${params.topicScopeNotes}${blocks.objectivesBlock}
Tingkat kesulitan: ${params.difficulty}${blocks.levelBlock}${blocks.correctionBlock}${blocks.regenerationBlock}${blocks.materialBlock}

Ketentuan wajib untuk setiap soal:
- Tanpa pilihan jawaban. Siswa menuliskan penyelesaiannya, dan penyelesaian itu berakhir pada
  SATU hasil akhir: sebuah bilangan atau bentuk aljabar sederhana. Jangan membuat soal yang hanya
  meminta bukti, pendapat, atau gambar.
- Kalimat soal harus jelas tentang apa yang harus dituliskan dan bentuk hasil akhirnya.
- Field "answer.display_md": jawaban model yang ringkas, seperti yang ditulis siswa dengan benar,
  lengkap dengan satuannya (paling banyak sekitar 1.000 karakter).
- Field "answer.machine": hasil akhirnya saja, tanpa satuan dan tanpa "x =", misalnya "12.5" atau
  "2*x+3".
- Field "answer.unit": satuan hasil akhir saja, misalnya "cm"; "" bila tidak ada satuan.
- Field "key_points": 2 sampai 5 poin penilaian, masing-masing satu kalimat pendek tentang hal
  yang harus tampak pada jawaban siswa.
- Sertakan minimal 2 langkah penyelesaian (steps).
${blocks.styleRule}
${TEXT_RULES}- Sertakan explanation_md.${blocks.citationRule}
${CLAIM_SYNTAX_RULES}- Sertakan verification_claims yang menghitung hasil akhir, HANYA memakai salah satu dari tiga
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
        "key_points": ["...", "..."],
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
