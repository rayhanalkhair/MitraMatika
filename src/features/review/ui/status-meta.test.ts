import { describe, expect, it } from "vitest";
import { checkTypeKey, displayStatus, isException, isPassed } from "./status-meta";

const v = (over: Record<string, unknown> = {}) =>
  ({
    status: "belum_dapat_diverifikasi",
    checked: false,
    checks: [],
    crossCheck: null,
    regenerated: false,
    regenerationFailed: false,
    ...over,
  }) as never;

describe("displayStatus", () => {
  it("is 'checking' only while the job is running and no run exists", () => {
    expect(displayStatus(v(), "running")).toBe("checking");
    expect(displayStatus(v(), "finished")).toBe("belum_dapat_diverifikasi");
    expect(displayStatus(v({ checked: true, status: "terverifikasi" }), "running")).toBe(
      "terverifikasi",
    );
  });

  it("is 'waiting' while the job is deferred and no run exists", () => {
    expect(displayStatus(v(), "deferred")).toBe("waiting");
    expect(displayStatus(v({ checked: true, status: "dicek_silang" }), "deferred")).toBe(
      "dicek_silang",
    );
  });
});

describe("isException / isPassed", () => {
  it("counts an uncertain or contradicted question as an exception, a passed one as passed", () => {
    expect(isException("belum_dapat_diverifikasi")).toBe(true);
    expect(isException("ketidaksesuaian")).toBe(true);
    expect(isException("terverifikasi")).toBe(false);
    expect(isException("dicek_silang")).toBe(false);
    expect(isException("checking")).toBe(false);
    expect(isException("waiting")).toBe(false);
    expect(isPassed("terverifikasi")).toBe(true);
    expect(isPassed("dicek_silang")).toBe(true);
    expect(isPassed("checking")).toBe(false);
    expect(isPassed("belum_dapat_diverifikasi")).toBe(false);
  });
});

describe("checkTypeKey", () => {
  it("maps the whitelisted types and falls back to other", () => {
    expect(checkTypeKey("numeric_eval")).toBe("numeric");
    expect(checkTypeKey("expression_equivalent")).toBe("equivalent");
    expect(checkTypeKey("equation_solution")).toBe("equation");
    expect(checkTypeKey("choice_matches_answer")).toBe("choice");
    expect(checkTypeKey("cross_check")).toBe("ai_answer");
    expect(checkTypeKey("other")).toBe("other");
  });
});
