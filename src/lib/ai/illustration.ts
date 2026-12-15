// The one client of Cloudflare Workers AI (D-053): a decorative picture from a short scene. One
// fixed host, a POST with no redirects, a time limit, a byte cap, and the picture's type and size
// read from its own bytes. The answer is untrusted; nothing here logs the prompt, the token or the
// response body.
import "server-only";
import { createHash } from "node:crypto";
import { getEnv } from "@/lib/env";
import { imageSize } from "@/lib/image-size";
import { logger } from "@/lib/logger";
import { err, ok, type Result } from "@/lib/result";
import { isFakeAiEnabled } from "./e2e/control";
import { pngFixture } from "./picture-fixtures";

const HOST = "https://api.cloudflare.com";
const MODEL = "@cf/black-forest-labs/flux-1-schnell";
/** The model's own default. */
const STEPS = 4;
const TIMEOUT_MS = 30_000;
export const MAX_PICTURE_BYTES = 2 * 1024 * 1024;
// Base64 of the largest picture, plus the JSON around it.
const MAX_RESPONSE_BYTES = Math.ceil((MAX_PICTURE_BYTES * 4) / 3) + 64 * 1024;
const MAX_SIDE = 2048;
/** How long a refused (expired or revoked) token keeps pictures off in this instance. */
const REFUSED_MS = 3_600_000;

export type PictureContentType = "image/png" | "image/jpeg";

export interface Picture {
  bytes: Uint8Array;
  contentType: PictureContentType;
  width: number;
  height: number;
}

/** `unavailable`: off, or the token was refused. `invalid`: an answer that is not a picture. */
export type PictureFailure = "unavailable" | "failed" | "invalid";

/** The type and pixel size of a whole PNG or JPEG within the caps, or null for anything else. */
export function inspectPicture(bytes: Uint8Array): Omit<Picture, "bytes"> | null {
  if (bytes.byteLength > MAX_PICTURE_BYTES) return null;
  const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
  // A file cut short would make a document renderer fail later: the end marker must be there.
  const tail = Buffer.from(bytes.subarray(-64));
  if (!tail.includes(jpeg ? Buffer.from([0xff, 0xd9]) : Buffer.from("IEND"))) return null;
  const size = imageSize(bytes, jpeg ? "jpg" : "png");
  if (!size || size.width > MAX_SIDE || size.height > MAX_SIDE) return null;
  return { contentType: jpeg ? "image/jpeg" : "image/png", ...size };
}

/** The body as text, read no further than the cap; null when it is longer. */
async function boundedText(response: Response): Promise<string | null> {
  if (Number(response.headers.get("content-length") ?? 0) > MAX_RESPONSE_BYTES) {
    await response.body?.cancel();
    return null;
  }
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = response.body?.getReader();
  if (!reader) return "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function pictureOf(text: string): Picture | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  const answer = body as { success?: unknown; result?: { image?: unknown } } | null;
  const image = answer?.result?.image;
  if (answer?.success === false || typeof image !== "string") return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(image)) return null;
  const bytes = Buffer.from(image, "base64");
  const found = inspectPicture(bytes);
  return found && { bytes, ...found };
}

export interface PictureConfig {
  accountId: string;
  token: string;
  fetch?: typeof fetch;
}

export async function drawIllustration(
  prompt: string,
  config: PictureConfig,
): Promise<Result<Picture, PictureFailure>> {
  // The account id goes into the path: only the 32 hex characters Cloudflare uses.
  if (!/^[0-9a-f]{32}$/i.test(config.accountId)) return err("unavailable");
  const fetchImpl = config.fetch ?? fetch;
  try {
    const response = await fetchImpl(
      `${HOST}/client/v4/accounts/${config.accountId}/ai/run/${MODEL}`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${config.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ prompt, steps: STEPS }),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      const refused = response.status === 401 || response.status === 403;
      logger.warn(
        { module: "illustration", status: response.status },
        "illustration: the provider refused the request",
      );
      return err(refused ? "unavailable" : "failed");
    }
    if (!response.headers.get("content-type")?.startsWith("application/json")) {
      await response.body?.cancel();
      return err("invalid");
    }
    const text = await boundedText(response);
    const drawn = text === null ? null : pictureOf(text);
    return drawn ? ok(drawn) : err("invalid");
  } catch (error) {
    logger.warn(
      {
        module: "illustration",
        errorName: error instanceof Error ? error.name : "unknown",
      },
      "illustration: the request did not finish",
    );
    return err("failed");
  }
}

let refused: { token: string; until: number } | undefined;

const fingerprint = (token: string) => createHash("sha256").update(token).digest("hex");

/** Test seam: forget a refused token. */
export function resetPictureRefusal(): void {
  refused = undefined;
}

function configured(): { accountId: string; token: string } | null {
  const { R2_ACCOUNT_ID, CLOUDFLARE_AI_TOKEN } = getEnv();
  if (!R2_ACCOUNT_ID || !CLOUDFLARE_AI_TOKEN) return null;
  return { accountId: R2_ACCOUNT_ID, token: CLOUDFLARE_AI_TOKEN };
}

/** Whether pictures are offered at all. No network call. */
export function picturesAvailable(now: Date = new Date()): boolean {
  if (isFakeAiEnabled()) return true;
  const config = configured();
  if (!config) return false;
  return !(refused?.token === fingerprint(config.token) && now.getTime() < refused.until);
}

/** Draws with the app's own settings. Under the e2e fake, a fixed picture and no network. */
export async function drawPicture(
  prompt: string,
  options: { fetch?: typeof fetch; now?: () => Date } = {},
): Promise<Result<Picture, PictureFailure>> {
  if (isFakeAiEnabled()) {
    const bytes = pngFixture(480, 320);
    return ok({ bytes, contentType: "image/png", width: 480, height: 320 });
  }
  const now = options.now ?? (() => new Date());
  const config = configured();
  if (!config || !picturesAvailable(now())) return err("unavailable");
  const drawn = await drawIllustration(prompt, { ...config, fetch: options.fetch });
  if (!drawn.ok && drawn.error === "unavailable") {
    refused = { token: fingerprint(config.token), until: now().getTime() + REFUSED_MS };
  }
  return drawn;
}
