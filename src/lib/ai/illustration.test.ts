import { afterEach, describe, expect, it, vi } from "vitest";
import {
  drawIllustration,
  drawPicture,
  inspectPicture,
  MAX_PICTURE_BYTES,
  picturesAvailable,
  resetPictureRefusal,
} from "./illustration";
import { jpegFixture, pngFixture } from "./picture-fixtures";

const ACCOUNT = "0123456789abcdef0123456789abcdef";
const config = { accountId: ACCOUNT, token: "secret-token" };

const answer = (body: unknown, init: ResponseInit = {}) =>
  new Response(typeof body === "string" ? body : JSON.stringify(body), {
    headers: { "content-type": "application/json" },
    ...init,
  });
const picture = (bytes: Uint8Array) =>
  answer({ success: true, result: { image: Buffer.from(bytes).toString("base64") } });

const fetching = (response: Response | Error) =>
  vi.fn<typeof fetch>(() =>
    response instanceof Error ? Promise.reject(response) : Promise.resolve(response),
  );

afterEach(() => {
  vi.unstubAllEnvs();
  resetPictureRefusal();
});

describe("inspectPicture", () => {
  it("reads the type and size from the bytes", () => {
    expect(inspectPicture(jpegFixture(320, 240))).toEqual({
      contentType: "image/jpeg",
      width: 320,
      height: 240,
    });
    expect(inspectPicture(pngFixture(64, 48))).toEqual({
      contentType: "image/png",
      width: 64,
      height: 48,
    });
  });

  it("refuses anything else: text, a cut off file, a huge or oversized picture", () => {
    const jpeg = jpegFixture(320, 240);
    expect(inspectPicture(Buffer.from("<svg onload=alert(1)/>"))).toBeNull();
    expect(inspectPicture(Buffer.from("GIF89a......"))).toBeNull();
    expect(inspectPicture(jpeg.subarray(0, jpeg.length - 2))).toBeNull();
    expect(inspectPicture(pngFixture(64, 48).subarray(0, 40))).toBeNull();
    expect(inspectPicture(jpegFixture(4096, 100))).toBeNull();
    const huge = new Uint8Array(MAX_PICTURE_BYTES + 1);
    huge.set(jpeg);
    huge.set(jpeg.subarray(jpeg.length - 2), huge.length - 2);
    expect(inspectPicture(huge)).toBeNull();
  });
});

describe("drawIllustration", () => {
  it("posts the prompt to the one fixed host with the token, and no redirects", async () => {
    const fetchImpl = fetching(picture(jpegFixture(1024, 1024)));
    const drawn = await drawIllustration("a garden", { ...config, fetch: fetchImpl });
    expect(drawn).toMatchObject({
      ok: true,
      data: { contentType: "image/jpeg", width: 1024, height: 1024 },
    });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      `https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
    );
    expect(init?.method).toBe("POST");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer secret-token");
    expect(JSON.parse(init?.body as string)).toEqual({ prompt: "a garden", steps: 4 });
  });

  it("makes no call for an account id that is not one", async () => {
    const fetchImpl = fetching(picture(jpegFixture(10, 10)));
    const drawn = await drawIllustration("x", {
      accountId: "../../zones",
      token: "t",
      fetch: fetchImpl,
    });
    expect(drawn).toEqual({ ok: false, error: "unavailable" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it.each([401, 403])("reports a refused token (%s) as unavailable", async (status) => {
    const fetchImpl = fetching(answer({ success: false }, { status }));
    expect(await drawIllustration("x", { ...config, fetch: fetchImpl })).toEqual({
      ok: false,
      error: "unavailable",
    });
  });

  it.each([429, 500, 302])("reports status %s as failed", async (status) => {
    const fetchImpl = fetching(answer({}, { status }));
    expect(await drawIllustration("x", { ...config, fetch: fetchImpl })).toEqual({
      ok: false,
      error: "failed",
    });
  });

  it("reports a network error or a timeout as failed", async () => {
    const fetchImpl = fetching(new DOMException("timed out", "TimeoutError"));
    expect(await drawIllustration("x", { ...config, fetch: fetchImpl })).toEqual({
      ok: false,
      error: "failed",
    });
  });

  it.each([
    [
      "another content type",
      new Response("<html>", { headers: { "content-type": "text/html" } }),
    ],
    ["not JSON", answer("{oops")],
    ["no image", answer({ success: true, result: {} })],
    ["success false", answer({ success: false, result: { image: "aGk=" } })],
    ["not base64", answer({ success: true, result: { image: "not base64!!" } })],
    ["not a picture", picture(Buffer.from("hello"))],
    [
      "a declared length over the cap",
      answer("{}", {
        headers: { "content-type": "application/json", "content-length": "99999999" },
      }),
    ],
  ])("refuses %s", async (_name, response) => {
    const fetchImpl = fetching(response);
    expect(await drawIllustration("x", { ...config, fetch: fetchImpl })).toEqual({
      ok: false,
      error: "invalid",
    });
  });

  it("stops reading a body that runs past the cap", async () => {
    let cancelled = false;
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 64) controller.close();
        else controller.enqueue(new Uint8Array(1024 * 1024).fill(65));
      },
      cancel() {
        cancelled = true;
      },
    });
    const fetchImpl = fetching(
      new Response(endless, { headers: { "content-type": "application/json" } }),
    );
    expect(await drawIllustration("x", { ...config, fetch: fetchImpl })).toEqual({
      ok: false,
      error: "invalid",
    });
    expect(cancelled).toBe(true);
    expect(sent).toBeLessThan(10);
  });
});

describe("the configured feature", () => {
  const configure = () => {
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "secret-token");
    vi.stubEnv("R2_ACCOUNT_ID", ACCOUNT);
  };

  it("is off without the token or the account id, and makes no call", async () => {
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "");
    vi.stubEnv("R2_ACCOUNT_ID", ACCOUNT);
    vi.stubEnv("E2E_FAKE_AI", "");
    const fetchImpl = fetching(picture(jpegFixture(10, 10)));
    expect(picturesAvailable()).toBe(false);
    expect(await drawPicture("x", { fetch: fetchImpl })).toEqual({
      ok: false,
      error: "unavailable",
    });
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "secret-token");
    vi.stubEnv("R2_ACCOUNT_ID", "");
    expect(picturesAvailable()).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("turns itself off for an hour once the token is refused", async () => {
    configure();
    const now = new Date("2026-12-13T10:00:00Z");
    expect(picturesAvailable(now)).toBe(true);
    await drawPicture("x", {
      fetch: fetching(answer({}, { status: 401 })),
      now: () => now,
    });
    expect(picturesAvailable(now)).toBe(false);
    expect(picturesAvailable(new Date(now.getTime() + 59 * 60_000))).toBe(false);
    expect(picturesAvailable(new Date(now.getTime() + 61 * 60_000))).toBe(true);
    // A new token is tried at once.
    vi.stubEnv("CLOUDFLARE_AI_TOKEN", "another-token");
    expect(picturesAvailable(now)).toBe(true);
  });

  it("draws a fixed picture with no network call under the e2e fake", async () => {
    vi.stubEnv("E2E_FAKE_AI", "1");
    const fetchImpl = fetching(new Error("no network"));
    expect(picturesAvailable()).toBe(true);
    const drawn = await drawPicture("x", { fetch: fetchImpl });
    expect(drawn).toMatchObject({ ok: true, data: { contentType: "image/png" } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
