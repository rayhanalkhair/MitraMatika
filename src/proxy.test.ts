import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxy } from "./proxy";

const request = (path: string, cookie?: string) =>
  new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : {},
  });
const SESSION = "better-auth.session_token=signed.token";

afterEach(() => {
  vi.unstubAllEnvs();
});

const nonceOf = (policy: string | null) =>
  /'nonce-([^']+)'/.exec(policy ?? "")?.[1] ?? "";

describe("proxy: Content-Security-Policy-Report-Only with a per-request nonce", () => {
  it("answers a page with the report-only policy and never the enforcing one", async () => {
    const response = await proxy(request("/home", SESSION));
    const policy = response.headers.get("content-security-policy-report-only");
    expect(policy).toContain("script-src 'self' 'nonce-");
    expect(response.headers.get("content-security-policy")).toBeNull();
  });

  it("uses a fresh nonce for every request", async () => {
    const a = nonceOf(
      (await proxy(request("/home", SESSION))).headers.get(
        "content-security-policy-report-only",
      ),
    );
    const b = nonceOf(
      (await proxy(request("/home", SESSION))).headers.get(
        "content-security-policy-report-only",
      ),
    );
    expect(a).not.toBe("");
    expect(a).not.toBe(b);
  });

  it("hands the nonce and the policy to the page through the forwarded request headers", async () => {
    const response = await proxy(request("/home", SESSION));
    const forwarded = response.headers.get("x-middleware-override-headers") ?? "";
    expect(forwarded.split(",")).toEqual(
      expect.arrayContaining(["x-nonce", "content-security-policy-report-only"]),
    );
    const policy = response.headers.get("content-security-policy-report-only");
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(policy));
    expect(
      response.headers.get("x-middleware-request-content-security-policy-report-only"),
    ).toBe(policy);
  });

  it("also reports on a redirect to the sign-in page, without leaking forwarding headers", async () => {
    const response = await proxy(request("/home"));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain("/sign-in");
    expect(response.headers.get("content-security-policy-report-only")).toContain(
      "default-src 'self'",
    );
    const leaked = [...response.headers.keys()].filter(
      (name) => name.startsWith("x-middleware-") && name !== "x-middleware-set-cookie",
    );
    expect(leaked).toEqual([]);
  });

  it("allows eval only when the app runs in development", async () => {
    vi.stubEnv("NODE_ENV", "production");
    const production = (await proxy(request("/home", SESSION))).headers.get(
      "content-security-policy-report-only",
    );
    expect(production).not.toContain("unsafe-eval");
    vi.stubEnv("NODE_ENV", "development");
    const development = (await proxy(request("/home", SESSION))).headers.get(
      "content-security-policy-report-only",
    );
    expect(development).toContain("unsafe-eval");
  });
});
