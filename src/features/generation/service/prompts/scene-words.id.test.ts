import { describe, expect, it } from "vitest";
import { SCENE_WORDS_RULE, SCENE_WORDS_VERSION } from "./scene-words.id";

describe("SCENE_WORDS_RULE", () => {
  it("asks for words the question itself names, and none for a question with no story", () => {
    expect(SCENE_WORDS_VERSION).toBe("scene-words.id@2");
    expect(SCENE_WORDS_RULE).toContain("Pilih hanya kata yang tertulis di stem_md.");
    expect(SCENE_WORDS_RULE).toMatch(/Soal tanpa cerita[\s\S]*tulis \[\]/);
  });
});
