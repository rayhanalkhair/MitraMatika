import { describe, expect, it } from "vitest";
import { CSP_REPORT_ONLY_HEADER, buildCsp, newNonce } from "./csp";

const directive = (policy: string, name: string) =>
  policy
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name} `) || part === name);

describe("newNonce", () => {
  it("is long, url-safe base64 and different every time", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i += 1) {
      const nonce = newNonce();
      expect(nonce).toMatch(/^[A-Za-z0-9+/=_-]{22,}$/);
      seen.add(nonce);
    }
    expect(seen.size).toBe(50);
  });
});

describe("buildCsp", () => {
  const nonce = "dGVzdC1ub25jZS0xMjM0";
  const production = buildCsp({ nonce, dev: false });
  const development = buildCsp({ nonce, dev: true });

  it("runs scripts only with this request's nonce, never inline or from outside", () => {
    const script = directive(production, "script-src") ?? "";
    expect(script).toContain(`'nonce-${nonce}'`);
    expect(script).toContain("'strict-dynamic'");
    expect(script).not.toContain("'unsafe-inline'");
    expect(script).not.toContain("'unsafe-eval'");
    expect(script).not.toMatch(/https?:/);
  });

  it("allows eval only in development (React's debug tools need it)", () => {
    expect(directive(development, "script-src")).toContain("'unsafe-eval'");
    expect(production).not.toContain("unsafe-eval");
  });

  it("keeps styles to the app and this nonce, with inline style attributes only", () => {
    expect(directive(production, "style-src")).toBe(`style-src 'self' 'nonce-${nonce}'`);
    // KaTeX output and React's style props use style attributes.
    expect(directive(production, "style-src-attr")).toBe(
      "style-src-attr 'unsafe-inline'",
    );
  });

  it("lets the browser reach the object store for uploads and file links, and nothing else", () => {
    expect(directive(production, "connect-src")).toContain(
      "https://*.r2.cloudflarestorage.com",
    );
    expect(directive(production, "img-src")).toContain(
      "https://*.r2.cloudflarestorage.com",
    );
    for (const name of ["connect-src", "img-src", "script-src", "style-src"]) {
      expect(directive(production, name) ?? "").not.toContain("*.com");
    }
  });

  it("closes plugins, base tags, foreign forms and foreign framing", () => {
    expect(directive(production, "object-src")).toBe("object-src 'none'");
    expect(directive(production, "base-uri")).toBe("base-uri 'self'");
    expect(directive(production, "form-action")).toBe("form-action 'self'");
    expect(directive(production, "frame-ancestors")).toBe("frame-ancestors 'self'");
    expect(directive(production, "default-src")).toBe("default-src 'self'");
  });

  it("lets the pdf viewer run its worker", () => {
    expect(directive(production, "worker-src")).toContain("blob:");
  });
});

describe("the header name", () => {
  it("is the Report-Only one: this round only reports in the browser console, it blocks nothing", () => {
    expect(CSP_REPORT_ONLY_HEADER).toBe("Content-Security-Policy-Report-Only");
  });
});
