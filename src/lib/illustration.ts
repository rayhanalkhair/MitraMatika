// The decorative picture of a question version (D-053): what the column holds, and where the object
// lives. Every key sits under the owner's and the question's own folder, so a purge or an account
// deletion can remove them by prefix.
import { z } from "zod";

const pictureSchema = z.object({
  key: z.string().min(1).max(512),
  contentType: z.enum(["image/png", "image/jpeg"]),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  bytes: z.number().int().positive(),
  alt: z.string().max(300),
  promptHash: z.string().max(64),
});

export type StoredPicture = z.infer<typeof pictureSchema>;

/** The stored picture, or null when the column is empty or cannot be read. */
export function readPicture(value: unknown): StoredPicture | null {
  const parsed = pictureSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** What a page needs to show a version's picture: the app's own owner-checked address. */
export function pictureView(versionId: string, stored: unknown) {
  const picture = readPicture(stored);
  if (!picture) return {};
  const { alt, width, height } = picture;
  return {
    illustration: { src: `/api/illustrations/${versionId}`, alt, width, height },
  };
}

export const PICTURE_ROOT = "illustrations";

export function questionPicturePrefix(ownerId: string, questionId: string): string {
  return `${PICTURE_ROOT}/${ownerId.toLowerCase()}/${questionId.toLowerCase()}/`;
}

export function pictureKey(
  ownerId: string,
  questionId: string,
  jobId: string,
  contentType: StoredPicture["contentType"],
): string {
  const extension = contentType === "image/png" ? "png" : "jpg";
  return `${questionPicturePrefix(ownerId, questionId)}${jobId.toLowerCase()}.${extension}`;
}

/** Whether a stored key may be read for this owner and question (never anyone else's object). */
export function isOwnPictureKey(
  key: string,
  ownerId: string,
  questionId: string,
): boolean {
  const prefix = questionPicturePrefix(ownerId, questionId);
  return (
    key.startsWith(prefix) && /^[0-9a-f-]+\.(?:png|jpg)$/.test(key.slice(prefix.length))
  );
}

const skipsSchema = z.object({
  // The teacher's own daily cap, reached.
  limit: z.number().int().positive().optional(),
  // The app-wide cap, reached: without its number.
  appFull: z.literal(true).optional(),
  // No token, a refused one, or a provider that failed.
  unavailable: z.literal(true).optional(),
  // A story that names no place or thing a picture could show.
  noScene: z.literal(true).optional(),
  // The teacher approved a question before its picture was drawn.
  decided: z.literal(true).optional(),
});

export type PictureSkips = z.infer<typeof skipsSchema>;

/** What a request says was skipped of the pictures it asked for, or undefined for nothing. */
export function readPictureSkips(value: unknown): PictureSkips | undefined {
  const parsed = skipsSchema.safeParse(value);
  return parsed.success && Object.keys(parsed.data).length > 0 ? parsed.data : undefined;
}
