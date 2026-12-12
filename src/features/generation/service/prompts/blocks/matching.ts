// Menjodohkan: pairs of premise and response, with one or two responses left over.
import { MATCHING_LIMITS } from "@/lib/question-types";
import { promptBlocks, TEXT_RULES, type GenerateMcParams } from "../generate-mc.id";
import { buildRegeneratePrompt, type RegenerationInput } from "../regenerate-mc.id";

export const GENERATE_MATCHING_PROMPT_VERSION = "generate-matching.id@1";
export const GENERATE_MATCHING_MATERIAL_PROMPT_VERSION = "generate-matching.id@2";
export const REGENERATE_MATCHING_PROMPT_VERSION = "regenerate-matching.id@1";

export const buildRegenerateMatchingPrompt = (input: RegenerationInput) =>
  buildRegeneratePrompt(buildGenerateMatchingPrompt, input);

export function matchingPromptVersion(
  params: Pick<GenerateMcParams, "passages">,
): string {
  return params.passages && params.passages.length > 0
    ? GENERATE_MATCHING_MATERIAL_PROMPT_VERSION
    : GENERATE_MATCHING_PROMPT_VERSION;
}

const RANGE = `${String(MATCHING_LIMITS.minPremises)} sampai ${String(MATCHING_LIMITS.maxPremises)}`;
const EXTRAS = `${String(MATCHING_LIMITS.minExtras)} atau ${String(MATCHING_LIMITS.maxExtras)}`;

const PAIR_RULES = `- Soal menjodohkan: perintah atau konteks di stem_md, lalu ${RANGE} pasangan di "pairs".
  Setiap pasangan berisi "premise_md" (pernyataan atau soal kecil) dan "response_md" (jawabannya).
- Setiap "premise_md" hanya cocok dengan satu "response_md" dan sebaliknya. Semua "premise_md"
  berbeda, dan semua "response_md" berbeda nilainya.
- Tulis juga ${EXTRAS} jawaban pengecoh di "extras": jawaban yang tidak berpasangan, berasal dari
  kesalahan yang lazim dilakukan siswa, dan berbeda nilainya dari semua "response_md".
- Buat teks tiap pernyataan dan jawaban pendek. Urutan akan diacak, jadi jangan menyebut huruf
  pilihan atau nomor pernyataan di teks mana pun.`;

const CHECK_RULE =
  '- Bila jawaban sebuah pasangan bisa dihitung, beri field "check" pada pasangan itu:\n' +
  '  { "expression": "...", "value": "..." }. "expression" adalah hitungan yang benar dari\n' +
  '  premise_md, "value" adalah nilai yang tertulis di response_md. Keduanya BUKAN LaTeX:\n' +
  "  gunakan +, -, *, /, ^, tanda kurung, dan fungsi seperti sqrt(...), dengan titik untuk\n" +
  '  desimal. Untuk bentuk aljabar tambahkan "variables": ["x"]. Bila tidak bisa dihitung,\n' +
  '  jangan beri "check".';

export function buildGenerateMatchingPrompt(params: GenerateMcParams): {
  system: string;
  prompt: string;
} {
  const blocks = promptBlocks(params);
  const system =
    "Kamu adalah asisten yang membuat soal menjodohkan matematika SMP dalam Bahasa " +
    "Indonesia, sesuai Kurikulum Merdeka. Kamu HANYA boleh menggunakan cakupan topik yang " +
    "diberikan sebagai sumber materi — jangan menambah materi di luar itu. Kembalikan HANYA satu " +
    "objek JSON yang sesuai skema yang diminta, tanpa blok kode markdown dan tanpa teks lain di " +
    "luar JSON." +
    blocks.materialSystem;

  const prompt = `Buat ${String(params.count)} soal menjodohkan matematika untuk kelas ${String(params.grade)} SMP.

Topik: ${params.topicTitle}
Cakupan topik: ${params.topicScopeNotes}${blocks.objectivesBlock}
Tingkat kesulitan: ${params.difficulty}${blocks.levelBlock}${blocks.correctionBlock}${blocks.regenerationBlock}${blocks.materialBlock}

Ketentuan wajib untuk setiap soal:
${PAIR_RULES}
${CHECK_RULE}
${blocks.styleRule}
${TEXT_RULES}- Sertakan explanation_md dan minimal 1 langkah penyelesaian (steps).${blocks.citationRule}
- Kembalikan objek JSON dengan bentuk PERSIS seperti contoh berikut (isi setiap nilai dengan
  konten soal yang sebenarnya — JANGAN menyalin contoh ini apa adanya, dan JANGAN gunakan nama
  field lain selain yang tercantum di sini):
  {
    "questions": [
      {
        "stem_md": "...",
        "pairs": [
          { "premise_md": "...", "response_md": "...", "check": { "expression": "...", "value": "..." } }
        ],
        "extras": ["..."],
        "explanation_md": "...",
        "steps": ["..."],
        "metadata": { "difficulty": "${params.difficulty}"${blocks.levelField} }${blocks.citationField}
      }
    ]
  }
  Tanpa teks lain di luar JSON, dan tanpa blok kode markdown.`;

  return { system, prompt };
}
