import { describe, expect, it } from "vitest";
import { keepSceneWords, SCENE_ENGLISH, SCENE_WORDS, sceneWordsFor } from "./scene-words";

describe("SCENE_WORDS", () => {
  it("is a short list of plain, distinct, lower-case words with no digits", () => {
    expect(SCENE_WORDS.length).toBeGreaterThanOrEqual(30);
    expect(SCENE_WORDS.length).toBeLessThanOrEqual(50);
    expect(new Set(SCENE_WORDS).size).toBe(SCENE_WORDS.length);
    for (const word of SCENE_WORDS) expect(word).toMatch(/^[a-z]+$/);
    for (const word of ["pasar", "kebun", "buah", "kelas", "toko", "lapangan"]) {
      expect(SCENE_WORDS).toContain(word);
    }
    for (const word of ["sawah", "dapur", "sekolah", "taman"]) {
      expect(SCENE_WORDS).toContain(word);
    }
  });
});

describe("SCENE_ENGLISH", () => {
  it("gives every listed word one fixed English word or short phrase", () => {
    expect(Object.keys(SCENE_ENGLISH).sort()).toEqual([...SCENE_WORDS].sort());
    for (const english of Object.values(SCENE_ENGLISH)) {
      expect(english).toMatch(/^[a-z]+( [a-z]+){0,2}$/);
    }
    expect(new Set(Object.values(SCENE_ENGLISH)).size).toBe(SCENE_WORDS.length);
    expect(SCENE_ENGLISH).toMatchObject({
      pasar: "traditional market",
      kebun: "garden",
      sawah: "rice field",
    });
  });
});

describe("SCENE_WORDS and names", () => {
  // A story that begins with a name must not send it, so no list word may be a usual given name.
  it.each(["bunga", "mawar", "melati", "intan", "sari", "putri", "bintang", "budi"])(
    "does not list %s",
    (name) => {
      expect(SCENE_WORDS).not.toContain(name);
    },
  );
});

describe("keepSceneWords", () => {
  it("drops every word that is not on the list", () => {
    expect(
      keepSceneWords([" Pasar ", "Budi", "125", "kebun Melati", "buah", "pasar"]),
    ).toEqual(["pasar", "buah"]);
  });

  it("keeps at most three", () => {
    expect(keepSceneWords(["pasar", "buah", "toko", "taman"])).toHaveLength(3);
  });

  it.each([null, undefined, "pasar", 4, {}, [1, null, {}], []])(
    "is empty for %j",
    (value) => {
      expect(keepSceneWords(value)).toEqual([]);
    },
  );
});

describe("sceneWordsFor", () => {
  it("takes the words the model chose that the story names", () => {
    expect(
      sceneWordsFor({ sceneWords: ["toko", "kebun"], stemMd: "Di pasar ada toko." }),
    ).toEqual(["toko"]);
    // A suffix still names the place.
    expect(
      sceneWordsFor({ sceneWords: ["kebun"], stemMd: "Pak Ali mengukur kebunnya." }),
    ).toEqual(["kebun"]);
  });

  it("draws nothing for a question with no story, whatever the model chose", () => {
    expect(
      sceneWordsFor({
        sceneWords: ["kelas", "buku"],
        stemMd: "Manakah nilai $c$ yang membuat $(5, 12, c)$ menjadi tripel Pythagoras?",
      }),
    ).toEqual([]);
  });

  it("does not read a grade as a classroom", () => {
    expect(
      sceneWordsFor({
        sceneWords: ["kelas"],
        stemMd: "Siswa kelas 8 diminta menentukan panjang sisi miring segitiga.",
      }),
    ).toEqual([]);
    expect(
      sceneWordsFor({
        sceneWords: null,
        stemMd: "Untuk kelas VIII: hitung $3^2 + 4^2$.",
      }),
    ).toEqual([]);
    expect(
      sceneWordsFor({ sceneWords: ["kelas"], stemMd: "Di dalam kelas ada 32 kursi." }),
    ).toEqual(["kelas"]);
  });

  it("else finds whole list words in the story, and nothing else from it", () => {
    expect(
      sceneWordsFor({
        sceneWords: null,
        stemMd: "Pak Budi berjalan 125 m ke Pasar, membeli buah di toko buahnya.",
      }),
    ).toEqual(["pasar", "buah", "toko"]);
    expect(sceneWordsFor({ sceneWords: ["zzz"], stemMd: "Hitung $1+1$." })).toEqual([]);
  });
});
