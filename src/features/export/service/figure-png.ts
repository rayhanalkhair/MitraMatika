// A figure as a PNG, for the Word file (Word cannot draw our SVG). The rasteriser gets no system
// fonts, so a server without any draws the same picture: the Liberation faces the PDF embeds, and
// KaTeX's for the maths characters they lack.
import "server-only";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import type { FigureScene } from "@/features/figures/scene";
import type { TemplateFont } from "@/features/templates";
import { sceneSvg } from "./figure-svg";

/** Pixels per unit of the drawing: about 290 dots per inch at the widest printed size. */
export const PNG_SCALE = 3;

const FAMILY: Record<TemplateFont, string> = {
  times: "Liberation Serif",
  arial: "Liberation Sans",
};

let files: Promise<string[]> | undefined;

// The rasteriser reads fonts from files only, so the generated modules are written out once.
async function writeFonts(): Promise<string[]> {
  const [{ LIBERATION }, { KATEX_FALLBACK }] = await Promise.all([
    import("../assets/fonts/liberation.generated"),
    import("../assets/fonts/katex-fallback.generated"),
  ]);
  const folder = await mkdtemp(join(tmpdir(), "mm-figure-fonts-"));
  return Promise.all(
    Object.entries({
      serif: LIBERATION.serif.regular,
      sans: LIBERATION.sans.regular,
      main: KATEX_FALLBACK.main,
      ams: KATEX_FALLBACK.ams,
    }).map(async ([name, base64]) => {
      const file = join(folder, `${name}.ttf`);
      await writeFile(file, Buffer.from(base64, "base64"));
      return file;
    }),
  );
}

export async function figurePng(
  scene: FigureScene,
  font: TemplateFont,
): Promise<Uint8Array> {
  files ??= writeFonts().catch((error: unknown) => {
    files = undefined;
    throw error;
  });
  const fontFiles = await files;
  const family = FAMILY[font];
  const image = new Resvg(sceneSvg(scene, { font: family, alt: "" }), {
    background: "white",
    fitTo: { mode: "zoom", value: PNG_SCALE },
    font: { loadSystemFonts: false, fontFiles, defaultFontFamily: family },
  }).render();
  return new Uint8Array(image.asPng());
}
