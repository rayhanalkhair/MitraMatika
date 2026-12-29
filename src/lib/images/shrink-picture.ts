// A decorative picture at the size it is shown (D-053): the model draws 1024 x 1024, the review
// card shows at most 240 CSS px (480 device px) and the exports about 53 mm, so 512 px on the long
// side is enough everywhere and the file drops from about 150 KB to a third or less.
import "server-only";
import { inspectPicture, type Picture } from "@/lib/ai/illustration";
import { logger } from "@/lib/logger";

export const PICTURE_MAX_SIDE = 512;
const JPEG_QUALITY = 82;

/**
 * The picture scaled down to `PICTURE_MAX_SIDE` on its long side, as a JPEG. A picture already that
 * small is returned as it is, and so is any picture the resize fails on: a picture is never lost
 * to its resize.
 */
export async function shrinkPicture(picture: Picture): Promise<Picture> {
  const longSide = Math.max(picture.width, picture.height);
  if (longSide <= PICTURE_MAX_SIDE) return picture;
  try {
    // Loaded on first use, so a missing native binary costs the resize, not the module.
    const { createCanvas, loadImage } = await import("@napi-rs/canvas");
    const image = await loadImage(Buffer.from(picture.bytes));
    const scale = PICTURE_MAX_SIDE / longSide;
    const width = Math.max(1, Math.round(picture.width * scale));
    const height = Math.max(1, Math.round(picture.height * scale));
    const canvas = createCanvas(width, height);
    const context = canvas.getContext("2d");
    // A transparent PNG would turn black as a JPEG.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, width, height);
    const bytes = new Uint8Array(await canvas.encode("jpeg", JPEG_QUALITY));
    const read = inspectPicture(bytes);
    if (!read || bytes.byteLength >= picture.bytes.byteLength) return picture;
    return { bytes, ...read };
  } catch {
    logger.warn(
      { module: "illustration" },
      "picture resize failed; the original is kept",
    );
    return picture;
  }
}
