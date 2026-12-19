import { describe, expect, it, vi } from "vitest";
import { jpegFixture, pngFixture } from "@/lib/ai/picture-fixtures";
import { createMemoryStore } from "@/lib/storage/memory";
import { handlePictureRequest, type PictureRouteDeps } from "./picture-route";

const OWNER = "11111111-1111-4111-8111-111111111111";
const QUESTION = "22222222-2222-4222-8222-222222222222";
const VERSION = "33333333-3333-4333-8333-333333333333";
const KEY = `illustrations/${OWNER}/${QUESTION}/aa.png`;

async function deps(
  overrides: { key?: string; bytes?: Uint8Array; signedOut?: boolean; row?: null } = {},
): Promise<PictureRouteDeps> {
  const store = createMemoryStore();
  const key = overrides.key ?? KEY;
  await store.put(key, overrides.bytes ?? pngFixture(8, 6), "text/html");
  return {
    authorize: () =>
      Promise.resolve(
        overrides.signedOut
          ? { ok: false as const, error: "unauthenticated" as never }
          : { ok: true as const, data: { userId: OWNER } as never },
      ),
    readRow: vi.fn(() =>
      Promise.resolve(
        overrides.row === null
          ? null
          : {
              questionId: QUESTION,
              illustration: {
                key,
                contentType: "image/png",
                width: 8,
                height: 6,
                bytes: 1,
                alt: "",
                promptHash: "",
              },
            },
      ),
    ),
    getStore: () => store,
  };
}

describe("handlePictureRequest", () => {
  it("serves the bytes with the type read from them, private and sandboxed", async () => {
    const response = await handlePictureRequest(VERSION, await deps());
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toBe(
      "default-src 'none'; sandbox",
    );
    expect(response.headers.get("cache-control")).toContain("private");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(
      new Uint8Array(pngFixture(8, 6)),
    );
    const jpeg = await handlePictureRequest(
      VERSION,
      await deps({ bytes: jpegFixture(8, 6) }),
    );
    expect(jpeg.headers.get("content-type")).toBe("image/jpeg");
  });

  it("answers 401 signed out, and reads nothing", async () => {
    const d = await deps({ signedOut: true });
    expect((await handlePictureRequest(VERSION, d)).status).toBe(401);
    expect(d.readRow).not.toHaveBeenCalled();
  });

  it.each([
    ["a malformed id", "../x", {}],
    ["no such version for this teacher", VERSION, { row: null }],
    [
      "a key outside the teacher's own folder",
      VERSION,
      { key: `illustrations/${QUESTION}/${QUESTION}/aa.png` },
    ],
    ["an object that is not a picture", VERSION, { bytes: Buffer.from("<svg/>") }],
  ])("answers 404 for %s", async (_name, id, overrides) => {
    const response = await handlePictureRequest(id, await deps(overrides));
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 500 when the store fails, without the error's text", async () => {
    const d = await deps();
    const response = await handlePictureRequest(VERSION, {
      ...d,
      getStore: () => {
        throw new Error("secret detail");
      },
    });
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain("secret");
  });
});
