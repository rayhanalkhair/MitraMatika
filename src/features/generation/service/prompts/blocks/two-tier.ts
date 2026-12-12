// Pilihan ganda beralasan: a pilihan ganda question and four reasons for its answer.
import {
  CLAIM_SYNTAX_RULES,
  promptBlocks,
  TEXT_RULES,
  type GenerateMcParams,
} from "../generate-mc.id";
import { buildRegeneratePrompt, type RegenerationInput } from "../regenerate-mc.id";

export const GENERATE_TWO_TIER_PROMPT_VERSION = "generate-two-tier.id@1";
export const GENERATE_TWO_TIER_MATERIAL_PROMPT_VERSION = "generate-two-tier.id@2";
export const REGENERATE_TWO_TIER_PROMPT_VERSION = "regenerate-two-tier.id@1";

export const buildRegenerateTwoTierPrompt = (input: RegenerationInput) =>
  buildRegeneratePrompt(buildGenerateTwoTierPrompt, input);

export function twoTierPromptVersion(params: Pick<GenerateMcParams, "passages">): string {
  return params.passages && params.passages.length > 0
    ? GENERATE_TWO_TIER_MATERIAL_PROMPT_VERSION
    : GENERATE_TWO_TIER_PROMPT_VERSION;
}

export function buildGenerateTwoTierPrompt(params: GenerateMcParams): {
  system: string;
  prompt: string;
} {
  const blocks = promptBlocks(params);
  const system =
    "Kamu adalah asisten yang membuat soal pilihan ganda beralasan matematika SMP dalam Bahasa " +
    "Indonesia, sesuai Kurikulum Merdeka. Kamu HANYA boleh menggunakan cakupan topik yang " +
    "diberikan sebagai sumber materi — jangan menambah materi di luar itu. Kembalikan HANYA satu " +
    "objek JSON yang sesuai skema yang diminta, tanpa blok kode markdown dan tanpa teks lain di " +
    "luar JSON." +
    blocks.materialSystem;

  const prompt = `Buat ${String(params.count)} soal pilihan ganda beralasan matematika untuk kelas ${String(params.grade)} SMP.

Topik: ${params.topicTitle}
Cakupan topik: ${params.topicScopeNotes}${blocks.objectivesBlock}
Tingkat kesulitan: ${params.difficulty}${blocks.levelBlock}${blocks.correctionBlock}${blocks.regenerationBlock}${blocks.materialBlock}

Ketentuan wajib untuk setiap soal:
- Tingkat pertama (jawaban): tepat 4 pilihan "options" berlabel A, B, C, D, dan hanya satu yang
  benar (correctLabel).
- Tingkat kedua (alasan): "reason" berisi tepat 4 alasan "options" berlabel A, B, C, D, dan hanya
  satu yang benar ("correctLabel"). Alasan yang benar menjelaskan mengapa jawaban itu benar. Alasan
  yang salah berasal dari miskonsepsi yang lazim. Setiap alasan satu kalimat pendek.
- Setiap pilihan jawaban dan alasan yang salah diberi field "mistake_md": satu kalimat pendek yang
  menjelaskan kesalahannya. Yang benar tidak mempunyai field "mistake_md". Keempat isi di setiap
  tingkat harus berbeda.
- Jangan menyebut huruf pilihan di teks mana pun.
${blocks.styleRule}
${TEXT_RULES}- Sertakan explanation_md dan minimal 2 langkah penyelesaian (steps).${blocks.citationRule}
${CLAIM_SYNTAX_RULES}- Sertakan verification_claims tentang tingkat jawaban, HANYA menggunakan salah satu dari empat
  jenis berikut, dengan field PERSIS seperti contoh (jangan gunakan nama field lain):
  { "type": "numeric_eval", "expression": "...", "expected": "..." }
  { "type": "expression_equivalent", "a": "...", "b": "...", "variables": ["..."] }
  { "type": "equation_solution", "equation": "...", "variable": "...", "solutions": ["..."] }
  { "type": "choice_matches_answer", "options": ["..."], "markedIndex": 0, "answer": "..." }
  Jangan membuat jenis klaim lain atau field lain di luar yang tercantum.
- Kembalikan objek JSON dengan bentuk PERSIS seperti contoh berikut (isi setiap nilai dengan
  konten soal yang sebenarnya — JANGAN menyalin contoh ini apa adanya, dan JANGAN gunakan nama
  field lain selain yang tercantum di sini):
  {
    "questions": [
      {
        "stem_md": "...",
        "options": [
          { "label": "A", "text_md": "..." },
          { "label": "B", "text_md": "...", "mistake_md": "..." },
          { "label": "C", "text_md": "...", "mistake_md": "..." },
          { "label": "D", "text_md": "...", "mistake_md": "..." }
        ],
        "correctLabel": "A",
        "reason": {
          "options": [
            { "label": "A", "text_md": "..." },
            { "label": "B", "text_md": "...", "mistake_md": "..." },
            { "label": "C", "text_md": "...", "mistake_md": "..." },
            { "label": "D", "text_md": "...", "mistake_md": "..." }
          ],
          "correctLabel": "A"
        },
        "answer": { "display_md": "...", "machine": "..." },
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
