import { zodResolver } from "@hookform/resolvers/zod";
import { describe, expect, it } from "vitest";
import {
  generationFormDefaults,
  generationFormSchema,
  generationFormValues,
  parseCountParam,
  parseGenerationInput,
} from "./request-input";

describe("parseCountParam", () => {
  it("takes a whole count from 1 to 20 and nothing else", () => {
    expect(parseCountParam("2")).toBe(2);
    expect(parseCountParam(["20", "3"])).toBe(20);
    for (const bad of [undefined, "", "0", "21", "2.5", "-1", "abc", "1e1", " 3"]) {
      expect(parseCountParam(bad)).toBeNull();
    }
  });

  it("feeds the form defaults, which keep 5 without one", () => {
    expect(generationFormDefaults("spldv", 3).count).toBe("3");
    expect(generationFormDefaults("spldv").count).toBe("5");
    expect(generationFormDefaults(null, null).count).toBe("5");
  });
});

const form = (fields: Record<string, string>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
};

const QUALITY = { level: "mix", style: "kontekstual" };

describe("parseGenerationInput", () => {
  it("asks for decorative pictures only when the teacher turns them on", () => {
    const parse = (extra: Record<string, string>) => {
      const parsed = parseGenerationInput(
        form({ grade: "8", topic: "spldv", ...QUALITY, ...extra }),
      );
      return parsed.ok ? parsed.value : null;
    };
    expect(parse({ pictures: "on" })).toMatchObject({ pictures: true });
    for (const extra of [{}, { pictures: "off" }, { pictures: "yes" }]) {
      expect(parse(extra as Record<string, string>)).not.toHaveProperty("pictures");
    }
  });

  it("asks for figures only when the teacher allows them", () => {
    const parse = (extra: Record<string, string>) => {
      const parsed = parseGenerationInput(
        form({ grade: "8", topic: "spldv", ...QUALITY, ...extra }),
      );
      return parsed.ok ? parsed.value : null;
    };
    expect(parse({ figures: "auto" })).toMatchObject({ figures: "auto" });
    for (const figures of [undefined, "off", "always", ""]) {
      expect(parse(figures === undefined ? {} : { figures })).not.toHaveProperty(
        "figures",
      );
    }
  });

  it("reads the thinking level and the style, and falls back on unknown values", () => {
    const base = { grade: "8", topic: "spldv" };
    expect(
      parseGenerationInput(form({ ...base, level: "hots", style: "langsung" })),
    ).toMatchObject({ value: { level: "hots", style: "langsung" } });
    expect(
      parseGenerationInput(form({ ...base, level: "c4", style: "bebas" })),
    ).toMatchObject({ value: QUALITY });
  });

  it("accepts a valid submission", () => {
    expect(
      parseGenerationInput(
        form({ grade: "8", topic: "spldv", count: "3", difficulty: "sulit" }),
      ),
    ).toEqual({
      ok: true,
      value: {
        grade: 8,
        topic: "spldv",
        count: 3,
        difficulty: "sulit",
        ...QUALITY,
      },
    });
  });

  it("defaults the quantity to 5 and the difficulty to sedang when absent", () => {
    expect(parseGenerationInput(form({ grade: "8", topic: "spldv" }))).toEqual({
      ok: true,
      value: {
        grade: 8,
        topic: "spldv",
        count: 5,
        difficulty: "sedang",
        ...QUALITY,
      },
    });
  });

  it("accepts a count of 20", () => {
    expect(
      parseGenerationInput(form({ grade: "8", topic: "spldv", count: "20" })),
    ).toMatchObject({ ok: true, value: { count: 20 } });
  });

  it("trims the topic key", () => {
    const result = parseGenerationInput(form({ grade: "8", topic: "  spldv  " }));
    expect(result).toMatchObject({ ok: true, value: { topic: "spldv" } });
  });

  it.each([
    ["a missing topic", { grade: "8" }, "topic"],
    ["a blank topic", { grade: "8", topic: "   " }, "topic"],
    ["an over-long topic", { grade: "8", topic: "x".repeat(101) }, "topic"],
    ["another grade", { grade: "6", topic: "a" }, "grade"],
    ["a missing grade", { topic: "a" }, "grade"],
    ["quantity 0", { grade: "8", topic: "a", count: "0" }, "count"],
    ["quantity 21", { grade: "8", topic: "a", count: "21" }, "count"],
    ["a fractional quantity", { grade: "8", topic: "a", count: "2.5" }, "count"],
    ["a non-numeric quantity", { grade: "8", topic: "a", count: "abc" }, "count"],
    [
      "an unknown difficulty",
      { grade: "8", topic: "a", difficulty: "gila" },
      "difficulty",
    ],
  ])("rejects %s with a message on %s", (_name, fields, field) => {
    const result = parseGenerationInput(form(fields));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[field as "topic"]).toEqual(expect.any(String));
  });

  it("reports several errors at once", () => {
    const result = parseGenerationInput(
      form({ grade: "8", count: "21", difficulty: "x" }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(["count", "difficulty", "topic"]);
    }
  });
});

describe("generationFormSchema: client and server agree", () => {
  const MATERIAL = "55555555-5555-4555-8555-555555555555";
  const formOf = (fields: [string, string][]) => {
    const data = new FormData();
    for (const [key, value] of fields) data.append(key, value);
    return data;
  };
  // The browser: React Hook Form's resolver over the raw values (first error per path).
  async function clientKeys(data: FormData) {
    const { errors } = await zodResolver(generationFormSchema)(
      generationFormValues(data),
      undefined,
      { fields: {}, shouldUseNativeValidation: false },
    );
    return Object.fromEntries(
      Object.entries(errors).map(([name, error]) => [name, String(error.message)]),
    );
  }
  function serverKeys(data: FormData) {
    const result = parseGenerationInput(data);
    return result.ok ? {} : result.errors;
  }

  it.each<[string, [string, string][], Record<string, string>]>([
    ["no topic", [["grade", "8"]], { topic: "topik" }],
    [
      "count 21",
      [
        ["grade", "8"],
        ["topic", "a"],
        ["count", "21"],
      ],
      { count: "jumlah" },
    ],
    [
      "difficulty x",
      [
        ["grade", "8"],
        ["topic", "a"],
        ["difficulty", "x"],
      ],
      { difficulty: "kesulitan" },
    ],
    [
      "a material with chapters and none checked",
      [
        ["grade", "8"],
        ["topic", "a"],
        ["source", "material"],
        ["materialId", MATERIAL],
        ["materialScope", "sections"],
      ],
      { material: "sectionsMissing" },
    ],
    [
      "pages 3-1",
      [
        ["grade", "8"],
        ["topic", "a"],
        ["source", "material"],
        ["materialId", MATERIAL],
        ["materialScope", "pages"],
        ["pages", "3-1"],
      ],
      { material: "pagesInvalid" },
    ],
    [
      "no topic and no material",
      [
        ["grade", "8"],
        ["source", "material"],
      ],
      { topic: "topik", material: "materialMissing" },
    ],
  ])("%s", async (_name, fields, expected) => {
    const data = formOf(fields);
    expect(await clientKeys(data)).toEqual(expected);
    expect(serverKeys(data)).toEqual(expected);
  });

  it("ignores the material fields when the source is the topic", () => {
    const values = {
      grade: "8",
      topic: "spldv",
      count: "2",
      difficulty: "mudah",
      level: "mix",
      style: "kontekstual",
      figures: "off",
      source: "topic" as const,
      materialId: "",
      materialScope: "pages" as const,
      sectionIds: [],
      pages: "3-1",
    };
    expect(generationFormSchema.safeParse(values)).toEqual({
      success: true,
      data: { grade: 8, topic: "spldv", count: 2, difficulty: "mudah", ...QUALITY },
    });
  });

  it("reads the posted values with the defaults the form starts from", () => {
    expect(generationFormValues(formOf([["topic", "spldv"]]))).toEqual({
      grade: "",
      topic: "spldv",
      count: "5",
      shortAnswer: "0",
      hitungan: "0",
      multiSelect: "0",
      trueFalse: "0",
      agree: "0",
      essay: "0",
      matching: "0",
      twoTier: "0",
      sets: [],
      difficulty: "sedang",
      level: "mix",
      style: "kontekstual",
      figures: "off",
      pictures: "off",
      source: "topic",
      materialId: "",
      materialScope: "all",
      sectionIds: [],
      pages: "",
    });
  });
});

describe("composition", () => {
  const posted = (entries: [string, string][]) => {
    const data = new FormData();
    for (const [key, value] of entries) data.append(key, value);
    return data;
  };
  const post = (extra: [string, string][]) =>
    parseGenerationInput(posted([["grade", "8"], ["topic", "spldv"], ...extra]));

  it("makes the rest of the count multiple choice", () => {
    expect(
      post([
        ["count", "10"],
        ["shortAnswer", "3"],
        ["hitungan", "2"],
      ]),
    ).toMatchObject({
      ok: true,
      value: {
        grade: 8,
        count: 10,
        composition: [
          { type: "multiple_choice", count: 5 },
          { type: "short_answer", count: 3 },
          { type: "short_answer", variant: "hitungan", count: 2 },
        ],
      },
    });
  });

  it("leaves out empty rows, and the composition when all are multiple choice", () => {
    expect(
      post([
        ["count", "2"],
        ["hitungan", "2"],
      ]),
    ).toMatchObject({
      value: { composition: [{ type: "short_answer", variant: "hitungan", count: 2 }] },
    });
    const plain = post([["count", "4"]]);
    expect(plain.ok && plain.value.composition).toBeUndefined();
  });

  it.each([["3"], ["x"], ["-1"]])("refuses %s answer lines in a count of 2", (rows) => {
    expect(
      post([
        ["count", "2"],
        ["shortAnswer", rows],
      ]),
    ).toEqual({
      ok: false,
      errors: { count: "jumlah" },
    });
  });
});

describe("stimulus sets of a request", () => {
  const post = (count: string, extra: [string, string][]) => {
    const data = new FormData();
    for (const [key, value] of [
      ["grade", "8"],
      ["topic", "spldv"],
      ["count", count],
      ...extra,
    ] as const) {
      data.append(key, value);
    }
    return parseGenerationInput(data);
  };

  it("writes each set as a row of its own, after the questions of their own", () => {
    expect(
      post("12", [
        ["essay", "2"],
        ["sets", "multiple_choice:4"],
        ["sets", "true_false:3"],
      ]),
    ).toMatchObject({
      ok: true,
      value: {
        grade: 8,
        count: 12,
        composition: [
          { type: "multiple_choice", count: 3 },
          { type: "essay", count: 2 },
          { type: "multiple_choice", count: 4, stimulusSet: true },
          {
            type: "complex_choice",
            variant: "true_false",
            count: 3,
            stimulusSet: true,
          },
        ],
      },
    });
  });

  it("may be the whole request", () => {
    expect(post("3", [["sets", "essay:3"]])).toMatchObject({
      value: { composition: [{ type: "essay", count: 3, stimulusSet: true }] },
    });
  });

  it.each([
    ["more than the count", "3", ["multiple_choice:4"]],
    ["too small", "5", ["multiple_choice:2"]],
    ["too large for its type", "5", ["essay:4"]],
    ["of an unknown kind", "5", ["poll:3"]],
    ["that is not readable", "5", ["essay"]],
  ])("refuses a set %s", (_name, count, sets) => {
    expect(
      post(
        count,
        sets.map((set): [string, string] => ["sets", set]),
      ),
    ).toEqual({ ok: false, errors: { count: "jumlah" } });
  });
});

describe("PG kompleks rows of a request", () => {
  const values = (patch: Record<string, string>) => ({
    ...generationFormDefaults("spldv", 5),
    ...patch,
  });

  it("writes one row per variant, after multiple choice and isian singkat", () => {
    const parsed = generationFormSchema.parse(
      values({ shortAnswer: "1", multiSelect: "1", trueFalse: "1", agree: "1" }),
    );
    expect(parsed.composition).toEqual([
      { type: "multiple_choice", count: 1 },
      { type: "short_answer", count: 1 },
      { type: "complex_choice", variant: "multi_select", count: 1 },
      { type: "complex_choice", variant: "true_false", count: 1 },
      { type: "complex_choice", variant: "agree", count: 1 },
    ]);
  });

  it("refuses rows over the total", () => {
    const parsed = generationFormSchema.safeParse(
      values({ multiSelect: "3", trueFalse: "3" }),
    );
    expect(parsed.error?.issues.map((issue) => issue.path.join("."))).toEqual(["count"]);
  });
});

describe("parseGenerationInput grade", () => {
  const post = (grade: string) => {
    const data = new FormData();
    data.append("grade", grade);
    data.append("topic", "spldv");
    return parseGenerationInput(data);
  };

  it.each([7, 8, 9])("carries grade %i in the parsed value", (grade) => {
    expect(post(String(grade))).toMatchObject({ ok: true, value: { grade } });
  });

  it.each(["", "6", "10", "8.0"])("refuses the grade %j", (grade) => {
    expect(post(grade)).toEqual({ ok: false, errors: { grade: "kelas" } });
  });

  it("starts the form at the given grade, grade 8 by default", () => {
    expect(generationFormDefaults(null).grade).toBe("8");
    expect(generationFormDefaults(null, null, {}, 7).grade).toBe("7");
  });
});
