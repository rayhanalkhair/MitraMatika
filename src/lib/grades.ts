export const GRADES = [7, 8, 9] as const;

export type Grade = (typeof GRADES)[number];

// What a link or a stored row without a grade means.
export const DEFAULT_GRADE: Grade = 8;

// A grade as text, for form values, URL params and message keys.
export const GRADE_KEY = { 7: "7", 8: "8", 9: "9" } as const;

export function parseGrade(value: unknown): Grade | null {
  return GRADES.find((grade) => grade === value || GRADE_KEY[grade] === value) ?? null;
}
