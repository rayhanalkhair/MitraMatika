import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { inspectPicture, type Picture } from "@/lib/ai/illustration";
import { pngFixture } from "@/lib/ai/picture-fixtures";
import { PICTURE_MAX_SIDE, shrinkPicture } from "./shrink-picture";

// A busy 1024 x 1024 JPEG, like the ones the model returns.
function bigJpeg(): Picture {
  const canvas = createCanvas(1024, 1024);
  const context = canvas.getContext("2d");
  for (let y = 0; y < 1024; y += 16) {
    for (let x = 0; x < 1024; x += 16) {
      context.fillStyle = `rgb(${String(x % 256)}, ${String(y % 256)}, ${String((x + y) % 256)})`;
      context.fillRect(x, y, 16, 16);
    }
  }
  const bytes = new Uint8Array(canvas.encodeSync("jpeg", 95));
  return { bytes, contentType: "image/jpeg", width: 1024, height: 1024 };
}

describe("shrinkPicture", () => {
  it("resizes a large picture to the display size as a smaller JPEG", async () => {
    const original = bigJpeg();
    const shrunk = await shrinkPicture(original);
    expect(PICTURE_MAX_SIDE).toBe(512);
    expect(shrunk).toMatchObject({ contentType: "image/jpeg", width: 512, height: 512 });
    expect(shrunk.bytes.byteLength).toBeLessThan(original.bytes.byteLength);
    // A whole, readable picture that the stores and exports accept.
    expect(inspectPicture(shrunk.bytes)).toEqual({
      contentType: "image/jpeg",
      width: 512,
      height: 512,
    });
  });

  it("keeps the ratio of a picture that is not square", async () => {
    const wide: Picture = {
      bytes: pngFixture(1024, 640),
      contentType: "image/png",
      width: 1024,
      height: 640,
    };
    const shrunk = await shrinkPicture(wide);
    expect(shrunk).toMatchObject({ width: 512, height: 320, contentType: "image/jpeg" });
  });

  it("leaves a picture that is already small as it is", async () => {
    const small: Picture = {
      bytes: pngFixture(480, 320),
      contentType: "image/png",
      width: 480,
      height: 320,
    };
    expect(await shrinkPicture(small)).toBe(small);
  });

  it("keeps the original when the bytes cannot be decoded", async () => {
    const broken: Picture = {
      bytes: new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]),
      contentType: "image/jpeg",
      width: 1024,
      height: 1024,
    };
    expect(await shrinkPicture(broken)).toBe(broken);
  });
});
