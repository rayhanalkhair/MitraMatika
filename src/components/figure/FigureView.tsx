// A figure on screen: the laid-out scene as SVG elements, or a real table. Every string goes in as
// React text, so nothing from a spec is ever read as markup.
import { figureAlt } from "@/features/figures/alt";
import { layoutFigure, type TableBlock } from "@/features/figures/layout";
import type { FigureScene, Paint, SceneNode } from "@/features/figures/scene";
import type { FigureSpec } from "@/features/figures/spec";

// One colour, so a figure reads in light, dark and print: the roles differ in strength.
const PAINTS: Record<Paint, { color: string; opacity?: number }> = {
  ink: { color: "currentColor" },
  muted: { color: "currentColor", opacity: 0.22 },
  paper: { color: "var(--card)" },
  none: { color: "none" },
  tone1: { color: "currentColor", opacity: 0.14 },
  tone2: { color: "currentColor", opacity: 0.32 },
  tone3: { color: "currentColor", opacity: 0.55 },
  tone4: { color: "currentColor", opacity: 0.78 },
};

function paintProps(
  node: Extract<SceneNode, { t: "path" | "line" | "rect" | "circle" }>,
) {
  const stroke = node.stroke ? PAINTS[node.stroke] : undefined;
  const fill = node.fill ? PAINTS[node.fill] : PAINTS.none;
  return {
    stroke: stroke?.color,
    strokeOpacity: stroke?.opacity,
    strokeWidth: node.strokeWidth,
    strokeDasharray: node.dash?.join(" "),
    fill: fill.color,
    fillOpacity: fill.opacity,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
}

function Node({ node }: { node: SceneNode }) {
  switch (node.t) {
    case "path":
      return <path d={node.d} {...paintProps(node)} />;
    case "line":
      return (
        <line x1={node.x1} y1={node.y1} x2={node.x2} y2={node.y2} {...paintProps(node)} />
      );
    case "rect":
      return (
        <rect
          x={node.x}
          y={node.y}
          width={node.width}
          height={node.height}
          {...paintProps(node)}
        />
      );
    case "circle":
      return <circle cx={node.cx} cy={node.cy} r={node.r} {...paintProps(node)} />;
    case "text":
      return (
        <text
          x={node.x}
          y={node.y}
          fontSize={node.size}
          textAnchor={node.anchor}
          fill="currentColor"
        >
          {node.text}
        </text>
      );
    case "g":
      return (
        <g>
          {node.children.map((child, i) => (
            <Node key={i} node={child} />
          ))}
        </g>
      );
  }
}

function Drawing({ scene, alt }: { scene: FigureScene; alt: string }) {
  return (
    <svg
      role="img"
      aria-label={alt}
      viewBox={`0 0 ${String(scene.width)} ${String(scene.height)}`}
      // Never larger than drawn: a figure wider than its column scales down.
      className="h-auto w-full max-w-80 text-foreground"
    >
      {scene.nodes.map((node, i) => (
        <Node key={i} node={node} />
      ))}
    </svg>
  );
}

function Table({ table, alt }: { table: TableBlock; alt: string }) {
  return (
    <table className="max-w-full border-collapse text-sm break-words">
      <caption className="sr-only">{alt}</caption>
      <thead>
        <tr>
          {table.headers.map((header, i) => (
            <th key={i} scope="col" className="border px-2 py-1 text-left font-semibold">
              {header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((row, r) => (
          <tr key={r}>
            {row.map((cell, c) => (
              <td key={c} className="border px-2 py-1">
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function FigureView({ figure }: { figure: FigureSpec }) {
  const layout = layoutFigure(figure);
  const alt = figureAlt(figure);
  return layout.type === "table" ? (
    <Table table={layout.table} alt={alt} />
  ) : (
    <Drawing scene={layout.scene} alt={alt} />
  );
}
