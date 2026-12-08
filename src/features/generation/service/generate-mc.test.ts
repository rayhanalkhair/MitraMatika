import { describe, expect, it } from "vitest";
import { TokenBudget, createFakeProvider, createGateway, defaultRouting } from "@/lib/ai";
import { generateMultipleChoiceBatch } from "./generate-mc";

function validBatchJson() {
  return JSON.stringify({
    questions: [
      {
        stem_md: "Berapakah hasil dari $3^2 + 4^2$?",
        options: [
          { label: "A", text_md: "24" },
          { label: "B", text_md: "25" },
          { label: "C", text_md: "26" },
          { label: "D", text_md: "27" },
        ],
        correctLabel: "B",
        answer: { display_md: "25", machine: "25" },
        explanation_md: "Gunakan penjumlahan kuadrat.",
        steps: ["Hitung $3^2 = 9$.", "Hitung $4^2 = 16$.", "Jumlahkan: $9 + 16 = 25$."],
        verification_claims: [
          { type: "numeric_eval", expression: "3^2 + 4^2", expected: "25" },
        ],
        metadata: { difficulty: "sedang" },
      },
    ],
  });
}

function setup(responses: string[]) {
  const groq = createFakeProvider("groq", responses);
  const budget = new TokenBudget({ perMinute: 8000, perDay: 200000 });
  const gateway = createGateway({ routing: defaultRouting, providers: { groq }, budget });
  return { groq, gateway };
}

const baseParams = {
  grade: 8 as const,
  topicTitle: "Teorema Pythagoras",
  topicScopeNotes: "Menghitung sisi segitiga siku-siku.",
  difficulty: "sedang" as const,
  count: 1,
  dataClass: "C0" as const,
};

describe("generateMultipleChoiceBatch", () => {
  it("returns a validated batch on a well-formed response", async () => {
    const { gateway } = setup([validBatchJson()]);
    const result = await generateMultipleChoiceBatch(gateway, baseParams);
    expect(result.value.questions).toHaveLength(1);
    expect(result.value.questions[0].correctLabel).toBe("B");
  });

  it("repairs a schema violation using the gateway's existing retry", async () => {
    const badBatch = JSON.parse(validBatchJson()) as {
      questions: { options: unknown[]; stem_md: string }[];
    };
    badBatch.questions[0].options = badBatch.questions[0].options.slice(0, 3);
    const { gateway, groq } = setup([JSON.stringify(badBatch), validBatchJson()]);
    const result = await generateMultipleChoiceBatch(gateway, baseParams);
    expect(result.value.questions).toHaveLength(1);
    expect(groq.calls).toHaveLength(2);
  });

  it("repairs an invalid KaTeX span using the gateway's existing retry", async () => {
    const badBatch = JSON.parse(validBatchJson()) as {
      questions: { options: unknown[]; stem_md: string }[];
    };
    badBatch.questions[0].stem_md = "Nilai dari $\\notarealcommand$?";
    const { gateway, groq } = setup([JSON.stringify(badBatch), validBatchJson()]);
    const result = await generateMultipleChoiceBatch(gateway, baseParams);
    expect(result.value.questions).toHaveLength(1);
    expect(groq.calls).toHaveLength(2);
  });

  // A note is not worth the batch: the question then fails its own mistake-note check.
  it("drops a mistake note whose math does not parse instead of repairing the batch", async () => {
    const batch = JSON.parse(validBatchJson()) as {
      questions: { options: { mistake_md?: string }[] }[];
    };
    batch.questions[0].options[0].mistake_md = "Menulis $\\notarealcommand$.";
    batch.questions[0].options[2].mistake_md = "Menulis $x^2$.";
    const { gateway, groq } = setup([JSON.stringify(batch)]);
    const result = await generateMultipleChoiceBatch(gateway, baseParams);
    expect(groq.calls).toHaveLength(1);
    expect(result.value.questions[0].options.map((o) => o.mistake_md)).toEqual([
      undefined,
      undefined,
      "Menulis $x^2$.",
      undefined,
    ]);
  });

  it("includes the grade, topic and difficulty in the prompt", async () => {
    const { gateway, groq } = setup([validBatchJson()]);
    await generateMultipleChoiceBatch(gateway, baseParams);
    expect(groq.calls[0].prompt).toContain("Teorema Pythagoras");
    expect(groq.calls[0].prompt).toMatch(/kelas 8|grade 8/i);
    expect(groq.calls[0].prompt).toMatch(/sedang/i);
  });

  it("spells out every literal JSON field name the schema expects, not just a placeholder", async () => {
    const { gateway, groq } = setup([validBatchJson()]);
    await generateMultipleChoiceBatch(gateway, baseParams);
    const prompt = groq.calls[0].prompt;
    // Regression guard for a real bug: a real Groq call once returned
    // question_md/choices/no-answer-object because the prompt only said
    // "{ ... }" instead of spelling out the actual field names below.
    for (const field of [
      "stem_md",
      "text_md",
      "correctLabel",
      "display_md",
      "machine",
      "explanation_md",
      "verification_claims",
      "expected",
      "metadata",
      "difficulty",
    ]) {
      expect(prompt).toContain(field);
    }
  });

  describe("data class follows the payload (AI-1)", () => {
    // A gateway that only records the class it was asked to route and then stops.
    function recordingGateway() {
      const seen: string[] = [];
      const gateway = {
        generate: (request: { dataClass: string }) => {
          seen.push(request.dataClass);
          return Promise.reject(new Error("stop"));
        },
      } as unknown as ReturnType<typeof createGateway>;
      return { gateway, seen };
    }
    const passages = [{ id: "P1", text: "Contoh teks materi guru." }];

    it("raises a class below C2 to C2 when the prompt carries the teacher's material", async () => {
      for (const declared of ["C0", "C1"] as const) {
        const { gateway, seen } = recordingGateway();
        await generateMultipleChoiceBatch(gateway, {
          ...baseParams,
          dataClass: declared,
          passages,
        }).catch(() => undefined);
        expect(seen, declared).toEqual(["C2"]);
      }
    });

    it("never lowers a class and leaves topic-only requests as declared", async () => {
      const a = recordingGateway();
      await generateMultipleChoiceBatch(a.gateway, {
        ...baseParams,
        dataClass: "C3",
        passages,
      }).catch(() => undefined);
      expect(a.seen).toEqual(["C3"]);
      const b = recordingGateway();
      await generateMultipleChoiceBatch(b.gateway, baseParams).catch(() => undefined);
      expect(b.seen).toEqual(["C0"]);
      const c = recordingGateway();
      await generateMultipleChoiceBatch(c.gateway, {
        ...baseParams,
        dataClass: "C2",
        passages: [],
      }).catch(() => undefined);
      expect(c.seen).toEqual(["C2"]);
    });
  });

  it("passes maxOutputTokens and reports usage through the options", async () => {
    const { gateway } = setup([validBatchJson()]);
    const seen: unknown[] = [];
    await generateMultipleChoiceBatch(gateway, baseParams, {
      maxOutputTokens: 700,
      onUsage: (usage) => seen.push(usage),
    });
    expect(seen).toEqual([{ inputTokens: 100, outputTokens: 50 }]);
  });
});
