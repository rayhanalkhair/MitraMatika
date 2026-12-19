// Warning shapes shared by the document renderers (Word and PDF).

/** A logo the renderer cannot draw (for example an SVG in Word or PDF): it is left out. */
export interface LogoOmittedWarning {
  code: "logoOmitted";
  where: { part: "letterhead" };
  source: string;
}

/** A figure whose picture could not be made for Word: the file says to look in the PDF. */
export interface FigureOmittedWarning {
  code: "figureOmitted";
  where: { part: "stem"; number: number };
}

/** A question's decorative picture that could not be read: the document goes without it. */
export interface PictureMissingWarning {
  code: "pictureMissing";
  where: { part: "stem"; number: number };
}
