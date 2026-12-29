import { describe, expect, it } from "vitest";
import {
  AiQuotaError,
  TokenBudget,
  createFakeProvider,
  createGateway,
  defaultRouting,
} from "@/lib/ai";

describe("defaultRouting", () => {
  it("has no route to a provider whose model has not been picked", () => {
    const routes = Object.values(defaultRouting).flat();
    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect(route.provider, route.model).not.toBe("gemini");
      expect(route.model).not.toBe("gemini-flash");
    }
  });

  it("defers (a typed quota error) when the only route's budget is used up, never a plain error", async () => {
    // Only the Groq provider is registered, as in production without a Google key. A tiny
    // per-minute budget cannot cover the request, so there is no route left to try.
    const groq = createFakeProvider("groq", ["{}"]);
    const budget = new TokenBudget({ perMinute: 8_000, perDay: 200_000 });
    // Use up the per-minute allowance of every Groq model the tasks below route to; a model
    // that is not Groq's is still fresh, which is how an unpicked fallback would look affordable.
    for (const task of ["generate_questions", "parse_request"] as const) {
      for (const route of defaultRouting[task]) {
        if (route.provider === "groq") budget.record(route.model, 8_000);
      }
    }
    const gateway = createGateway({
      routing: defaultRouting,
      providers: { groq },
      budget,
    });
    for (const task of ["generate_questions", "parse_request"] as const) {
      const error = await gateway
        .generate({
          task,
          dataClass: "C0",
          system: "sistem",
          prompt: "perintah yang cukup panjang untuk melewati batas kecil",
          parse: (raw) => raw,
        })
        .catch((caught: unknown) => caught);
      expect(error, task).toBeInstanceOf(AiQuotaError);
    }
    expect(groq.calls).toHaveLength(0);
  });
});
