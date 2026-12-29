// A table is not drawn: every output renders it as a real table.
import type { FigureOf } from "../spec";

export interface TableBlock {
  headers: string[];
  rows: string[][];
}

export function tableBlock(figure: FigureOf<"table">): TableBlock {
  return { headers: figure.headers, rows: figure.rows };
}
