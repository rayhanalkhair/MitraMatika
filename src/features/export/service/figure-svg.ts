// A figure's scene as an SVG string, for the HTML preview and for the picture in the Word file.
// Every string is escaped, and nothing refers to anything outside the string.
import type { FigureScene, SceneNode } from "@/features/figures/scene";
import { PRINT_PAINT } from "./figure-paint";
import { escapeHtml } from "./rich-text";
import { xmlSafe } from "./xml";

export interface SvgOptions {
  font: string;
  /** The description read aloud in place of the drawing. */
  alt: string;
  /** Inside an HTML page: no namespace address. */
  inline?: boolean;
}

const text = (value: string) => escapeHtml(xmlSafe(value));
const attr = (name: string, value: string | number | undefined) =>
  value === undefined ? "" : ` ${name}="${text(String(value))}"`;

function paint(node: Extract<SceneNode, { t: "path" | "line" | "rect" | "circle" }>) {
  return [
    attr("fill", PRINT_PAINT[node.fill ?? "none"]),
    attr("stroke", node.stroke ? PRINT_PAINT[node.stroke] : undefined),
    attr("stroke-width", node.strokeWidth),
    attr("stroke-dasharray", node.dash?.join(" ")),
    ' stroke-linecap="round" stroke-linejoin="round"',
  ].join("");
}

function element(node: SceneNode): string {
  switch (node.t) {
    case "path":
      return `<path${attr("d", node.d)}${paint(node)}/>`;
    case "line":
      return `<line${attr("x1", node.x1)}${attr("y1", node.y1)}${attr("x2", node.x2)}${attr("y2", node.y2)}${paint(node)}/>`;
    case "rect":
      return `<rect${attr("x", node.x)}${attr("y", node.y)}${attr("width", node.width)}${attr("height", node.height)}${paint(node)}/>`;
    case "circle":
      return `<circle${attr("cx", node.cx)}${attr("cy", node.cy)}${attr("r", node.r)}${paint(node)}/>`;
    case "text":
      return `<text${attr("x", node.x)}${attr("y", node.y)}${attr("font-size", node.size)}${attr("text-anchor", node.anchor)} fill="${PRINT_PAINT.ink}">${text(node.text)}</text>`;
    case "g":
      return `<g>${node.children.map(element).join("")}</g>`;
  }
}

export function sceneSvg(scene: FigureScene, options: SvgOptions): string {
  const { width, height } = scene;
  const namespace = options.inline ? "" : ' xmlns="http://www.w3.org/2000/svg"';
  return `<svg${namespace} viewBox="0 0 ${String(width)} ${String(height)}"${attr("width", width)}${attr("height", height)}${attr("font-family", options.font)} role="img"${attr("aria-label", options.alt)}>${scene.nodes.map(element).join("")}</svg>`;
}
