import { describe, expect, it } from "vitest";
import { parseSidebarState, sidebarCookie } from "./sidebar-state";

describe("parseSidebarState", () => {
  it.each(["full", "icons", "hidden"] as const)("reads %s", (state) => {
    expect(parseSidebarState(state)).toBe(state);
  });

  it.each([undefined, "", "Icons", "none", "full; Path=/"])(
    "reads %s as full",
    (value) => {
      expect(parseSidebarState(value)).toBe("full");
    },
  );
});

describe("sidebarCookie", () => {
  it("lasts a year on every path, and the browser can write it", () => {
    const cookie = sidebarCookie("icons", { secure: false });
    expect(cookie.split("; ")).toEqual([
      "mm_sidebar=icons",
      "Path=/",
      "Max-Age=31536000",
      "SameSite=Lax",
    ]);
  });

  it("is Secure on https only", () => {
    expect(sidebarCookie("hidden", { secure: true })).toContain("; Secure");
    expect(sidebarCookie("hidden", { secure: false })).not.toContain("Secure");
    expect(sidebarCookie("hidden", { secure: true })).not.toContain("HttpOnly");
  });
});
