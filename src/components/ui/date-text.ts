// Calendar dates as `yyyy-mm-dd` text. All arithmetic is in UTC, so no time zone can move a day.
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isoOf(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

/** The parts of a real calendar date; null for anything else, "31 February" included. */
export function dayOf(iso: string): { year: number; month: number; day: number } | null {
  const match = ISO.exec(iso);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
  return isoOf(year, month, day) === iso ? { year, month, day } : null;
}

export function addDays(iso: string, days: number): string {
  const at = new Date(`${iso}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** The same day some months away, or the last day of a shorter month. */
export function addMonths(iso: string, months: number): string {
  const at = new Date(`${iso}T00:00:00Z`);
  const year = at.getUTCFullYear();
  const month = at.getUTCMonth() + months;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return isoOf(year, month, Math.min(at.getUTCDate(), last));
}

/** 0 for Monday through 6 for Sunday. */
export function weekdayOf(iso: string): number {
  return (new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export function toDisplayDate(value: string): string {
  const match = ISO.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

/** Day, month, year, with or without separators. Anything else is kept for the schema to refuse. */
export function toIsoDate(text: string): string {
  const typed = text.trim();
  const match =
    /^(\d{1,2})[/.-](\d{1,2})[/.-]([1-9]\d{3})$/.exec(typed) ??
    /^(\d{2})(\d{2})([1-9]\d{3})$/.exec(typed);
  if (!match) return typed;
  const [, day, month, year] = match;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}
