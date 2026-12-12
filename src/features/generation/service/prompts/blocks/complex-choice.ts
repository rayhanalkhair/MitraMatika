// PG kompleks: several statements or options, each right or wrong, in three variants.
import { COMPLEX_VARIANTS, type ComplexVariant } from "@/lib/question-types";
import { promptBlocks, TEXT_RULES, type GenerateMcParams } from "../generate-mc.id";
import { buildRegeneratePrompt, type RegenerationInput } from "../regenerate-mc.id";

export const GENERATE_COMPLEX_CHOICE_PROMPT_VERSION = "generate-complex-choice.id@1";
export const GENERATE_COMPLEX_CHOICE_MATERIAL_PROMPT_VERSION =
  "generate-complex-choice.id@2";
export const REGENERATE_COMPLEX_CHOICE_PROMPT_VERSION = "regenerate-complex-choice.id@1";

export const buildRegenerateComplexChoicePrompt = (input: RegenerationInput) =>
  buildRegeneratePrompt(buildGenerateComplexChoicePrompt, input);

export function complexChoicePromptVersion(
  params: Pick<GenerateMcParams, "passages">,
): string {
  return params.passages && params.passages.length > 0
    ? GENERATE_COMPLEX_CHOICE_MATERIAL_PROMPT_VERSION
    : GENERATE_COMPLEX_CHOICE_PROMPT_VERSION;
}

/** The variant a composition row asks for; benar/salah when it names none. */
export const complexVariantOf = (variant: string | undefined): ComplexVariant =>
  COMPLEX_VARIANTS.find((known) => known === variant) ?? "true_false";

const CHECK_SYNTAX_RULE =
  '- PENTING ("check"): "expression" dan "value" BUKAN notasi LaTeX; gunakan sintaks matematika\n' +
  "  polos yang bisa dihitung mesin: +, -, *, /, ^, tanda kurung, dan fungsi seperti sqrt(...).\n" +
  '  "value" ditulis sama dengan angka yang disebut pernyataan itu, dengan titik untuk desimal\n' +
  '  dan tanpa pemisah ribuan. Bila pernyataan menyebut nilai yang dibulatkan, jangan beri "check".';

const KIND: Record<ComplexVariant, string> = {
  multi_select: "pilih semua",
  true_false: "benar-salah",
  agree: "sesuai-tidak sesuai",
};

const RULES: Record<ComplexVariant, string> = {
  multi_select:
    '- Soal dengan jawaban benar lebih dari satu. Tulis 4 atau 5 pilihan di "statements".\n' +
    "  Minimal 2 pilihan benar dan minimal 1 pilihan salah. Semua pilihan harus berbeda nilainya.\n" +
    '  "correct": true bila pilihan itu harus dipilih siswa. Jangan membuat pilihan seperti\n' +
    '  "semua benar", dan jangan menyebut huruf pilihan di teks mana pun.',
  true_false:
    "- Soal Benar/Salah: satu stimulus di stem_md, lalu 3 sampai 5 pernyataan di\n" +
    '  "statements" yang masing-masing bisa dinilai sendiri sebagai Benar atau Salah.\n' +
    '  "correct": true bila pernyataan itu Benar. Campurkan pernyataan benar dan salah.',
  agree:
    "- Soal Sesuai/Tidak sesuai: satu situasi di stem_md, lalu 3 sampai 5 pernyataan di\n" +
    '  "statements" yang masing-masing sesuai atau tidak sesuai dengan situasi itu.\n' +
    '  "correct": true bila pernyataan itu sesuai. Campurkan yang sesuai dan tidak sesuai.',
};

export function buildGenerateComplexChoicePrompt(params: GenerateMcParams): {
  system: string;
  prompt: string;
} {
  const blocks = promptBlocks(params);
  const variant = complexVariantOf(params.variant);
  const system =
    "Kamu adalah asisten yang membuat soal pilihan ganda kompleks matematika SMP dalam Bahasa " +
    "Indonesia, sesuai Kurikulum Merdeka. Kamu HANYA boleh menggunakan cakupan topik yang " +
    "diberikan sebagai sumber materi — jangan menambah materi di luar itu. Kembalikan HANYA satu " +
    "objek JSON yang sesuai skema yang diminta, tanpa blok kode markdown dan tanpa teks lain di " +
    "luar JSON." +
    blocks.materialSystem;

  const prompt = `Buat ${String(params.count)} soal PG kompleks (${KIND[variant]}) matematika untuk kelas ${String(params.grade)} SMP.

Topik: ${params.topicTitle}
Cakupan topik: ${params.topicScopeNotes}${blocks.objectivesBlock}
Tingkat kesulitan: ${params.difficulty}${blocks.levelBlock}${blocks.correctionBlock}${blocks.regenerationBlock}${blocks.materialBlock}

Ketentuan wajib untuk setiap soal:
${RULES[variant]}
- Setiap pernyataan atau pilihan yang tidak benar ("correct": false) harus berasal dari satu
  kesalahan yang lazim dilakukan siswa, dan diberi field "mistake_md": satu kalimat pendek yang
  menjelaskan kesalahan itu. Yang benar tidak mempunyai field "mistake_md".
- Bila isi sebuah pernyataan bisa dihitung, beri field "check" berisi perhitungannya:
  { "expression": "...", "value": "...", "relation": "=" }. "expression" adalah hitungan yang
  benar dari soal, "value" adalah nilai yang DIKLAIM oleh pernyataan itu (juga bila pernyataan
  salah), dan "relation" salah satu dari "=", "!=", "<", ">", "<=", ">=" sesuai klaimnya. Untuk
  bentuk aljabar tambahkan "variables": ["x"]. Bila tidak bisa dihitung, jangan beri "check".
${blocks.styleRule}
${TEXT_RULES}- Sertakan explanation_md dan minimal 1 langkah penyelesaian (steps).${blocks.citationRule}
${CHECK_SYNTAX_RULE}
- Kembalikan objek JSON dengan bentuk PERSIS seperti contoh berikut (isi setiap nilai dengan
  konten soal yang sebenarnya — JANGAN menyalin contoh ini apa adanya, dan JANGAN gunakan nama
  field lain selain yang tercantum di sini):
  {
    "questions": [
      {
        "stem_md": "...",
        "statements": [
          { "text_md": "...", "correct": true, "check": { "expression": "...", "value": "...", "relation": "=" } },
          { "text_md": "...", "correct": false, "mistake_md": "..." }
        ],
        "explanation_md": "...",
        "steps": ["..."],
        "metadata": { "difficulty": "${params.difficulty}"${blocks.levelField} }${blocks.citationField}
      }
    ]
  }
  Tanpa teks lain di luar JSON, dan tanpa blok kode markdown.`;

  return { system, prompt };
}
