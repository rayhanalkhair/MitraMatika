import { INLINE_CONTENT_TYPES, type SignedGetOptions } from "./types";

const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/**
 * How a stored teacher file is handed to the browser by a signed link. The viewer shows a PDF and
 * a PNG or JPEG image inline, as the type WE stored (so an object that says "text/html" can never
 * run as a page). Everything else, Word files included, downloads under a fixed safe name.
 */
export function viewerGetOptions(storedMime: string): SignedGetOptions {
  if ((INLINE_CONTENT_TYPES as readonly string[]).includes(storedMime)) {
    return { inline: { contentType: storedMime } };
  }
  return { downloadName: storedMime === WORD ? "materi.docx" : "berkas" };
}
