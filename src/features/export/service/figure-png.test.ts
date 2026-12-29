import { loadImage, createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { layoutFigure } from "@/features/figures/layout";
import { FIGURE_SAMPLES } from "@/features/figures/samples";
import { textNode, type FigureScene } from "@/features/figures/scene";
import { parseFigure } from "@/features/figures/spec";
import { figurePng, PNG_SCALE } from "./figure-png";
import { imageSize } from "@/lib/image-size";

const sceneOf = (input: unknown): FigureScene => {
  const parsed = parseFigure(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const layout = layoutFigure(parsed.spec);
  if (layout.type !== "scene") throw new Error("not a drawing");
  return layout.scene;
};

/** How many pixels are not the white background. */
async function inked(png: Uint8Array): Promise<number> {
  const image = await loadImage(Buffer.from(png));
  const canvas = createCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  let count = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] < 200) count++;
  return count;
}

const onlyText = (text: string): FigureScene => ({
  width: 100,
  height: 40,
  nodes: [textNode({ x: 50, y: 28 }, text, "middle", 24)],
});

describe("figurePng", () => {
  it("draws a figure as a PNG at the print scale", async () => {
    const scene = sceneOf(FIGURE_SAMPLES.triangle);
    const png = await figurePng(scene, "times");
    expect(imageSize(png, "png")).toEqual({
      width: scene.width * PNG_SCALE,
      height: Math.round(scene.height * PNG_SCALE),
    });
    expect(await inked(png)).toBeGreaterThan(500);
  });

  // No system fonts: what is not drawn here is not drawn on the server either.
  it.each(["times", "arial"] as const)(
    "draws every maths character a label may hold (%s)",
    async (font) => {
      for (const character of ["A", "7", "°", "²", "³", "√", "π", "∠", "×", "≤", "≠"]) {
        const png = await figurePng(onlyText(character), font);
        expect(await inked(png), character).toBeGreaterThan(10);
      }
    },
  );

  it("treats markup in a label as text", async () => {
    const png = await figurePng(onlyText("</text><rect/>"), "times");
    expect(await inked(png)).toBeGreaterThan(10);
  });
});
