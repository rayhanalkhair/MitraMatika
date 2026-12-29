// A stimulus set (D-051): the type's own prompt, then what turns its questions into one set.
export const STIMULUS_SET_PROMPT_VERSION = "stimulus-set.id@2";

export function withStimulusSetRules(
  base: { system: string; prompt: string },
  figures: boolean,
): { system: string; prompt: string } {
  const figureRule = figures
    ? '- Bila data lebih jelas sebagai tabel atau gambar, letakkan di "stimulus.figure" dengan aturan\n' +
      "  gambar di atas, dan sebut di body_md. Jangan menulis tabel Markdown di body_md."
    : "- Stimulus berupa teks saja. Bila datanya berupa tabel, tulis sebagai satu tabel Markdown\n" +
      "  sederhana (paling banyak 6 kolom dan 10 baris).";
  return {
    system: base.system,
    prompt: `${base.prompt}

Soal berstimulus: semua soal di atas memakai SATU stimulus bersama.
- Buat satu stimulus di "stimulus.body_md": bacaan, data, atau situasi nyata yang ringkas (paling
  banyak 1.000 karakter), dengan notasi matematika seperti ketentuan di atas.
- Setiap soal HARUS memerlukan stimulus itu untuk dijawab dan bertanya hal yang berbeda. Jangan
  menyalin isi stimulus ke stem_md, dan jangan membuat soal yang memakai jawaban soal lain.
- Jangan memberi field "figure" pada soal.
${figureRule}
- Bentuk akhir jawaban: {"stimulus": {"body_md": "..."}, "questions": [ ... seperti contoh di atas ]}`,
  };
}
