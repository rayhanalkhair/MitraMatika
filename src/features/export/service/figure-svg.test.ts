import { describe, expect, it } from "vitest";
import { SaxesParser } from "saxes";
import { layoutFigure } from "@/features/figures/layout";
import { FIGURE_SAMPLES } from "@/features/figures/samples";
import { textNode, type FigureScene } from "@/features/figures/scene";
import { parseFigure } from "@/features/figures/spec";
import { sceneSvg } from "./figure-svg";

const wellFormed = (xml: string) => {
  const parser = new SaxesParser({ xmlns: true });
  parser.on("error", (error) => {
    throw error;
  });
  parser.write(xml).close();
};

const hostile: FigureScene = {
  width: 100,
  height: 40,
  nodes: [textNode({ x: 1, y: 2 }, `"><script>&'\u0000`)],
};

describe("sceneSvg", () => {
  it("is well-formed for every figure kind, with no reference to anything outside", () => {
    for (const [name, input] of Object.entries(FIGURE_SAMPLES)) {
      const parsed = parseFigure(input);
      if (!parsed.ok) throw new Error(name);
      const layout = layoutFigure(parsed.spec);
      if (layout.type !== "scene") continue;
      const svg = sceneSvg(layout.scene, { font: "serif", alt: name });
      wellFormed(svg);
      expect(svg, name).not.toMatch(/href|url\(|<script|<image|currentColor|var\(/);
      expect(svg, name).toContain(`viewBox="0 0 ${String(layout.scene.width)} `);
    }
  });

  it("escapes every string and drops what XML does not allow", () => {
    const svg = sceneSvg(hostile, { font: "serif", alt: `a "b" <c>` });
    wellFormed(svg);
    expect(svg).not.toContain("<script>");
    expect(svg).not.toContain("\u0000");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain('aria-label="a &quot;b&quot; &lt;c&gt;"');
  });
});
