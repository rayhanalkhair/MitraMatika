// Figures: the spec the model may send, the checks on it, its layout and its description.
export { figureAlt } from "./alt";
export { checkFigure } from "./checks";
export { layoutFigure, type FigureLayout, type TableBlock } from "./layout";
export type { FigureScene, Paint, SceneNode } from "./scene";
export {
  figureProp,
  figureSchema,
  parseFigure,
  readFigure,
  type FigureSpec,
} from "./spec";
