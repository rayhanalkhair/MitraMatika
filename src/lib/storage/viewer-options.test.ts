import { describe, expect, it } from "vitest";
import { viewerGetOptions } from "./viewer-options";

describe("viewerGetOptions (how a stored file is handed to the browser)", () => {
  it("shows a PDF and a PNG or JPEG image inline, with the type we stored", () => {
    for (const mime of ["application/pdf", "image/png", "image/jpeg"]) {
      expect(viewerGetOptions(mime)).toEqual({ inline: { contentType: mime } });
    }
  });

  it("makes anything else a download, never something the browser renders", () => {
    const word =
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    expect(viewerGetOptions(word)).toEqual({ downloadName: "materi.docx" });
    for (const mime of ["text/html", "image/svg+xml", "application/octet-stream", ""]) {
      expect(viewerGetOptions(mime), mime).toEqual({ downloadName: "berkas" });
    }
  });
});
