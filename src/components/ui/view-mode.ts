// Cards or a table, chosen per list page and kept in a cookie so the server paints it right at once.
export type ViewMode = "card" | "list";

export type ViewPage = "bank" | "materials" | "assessments" | "history";

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export const viewCookieName = (page: ViewPage): string => `mm_view_${page}`;

export function parseView(value: string | undefined): ViewMode {
  return value === "list" ? "list" : "card";
}

/** Remembers `view` for `page`. Browser only. */
export function rememberView(page: ViewPage, view: ViewMode): void {
  const cookie = `${viewCookieName(page)}=${view}; Path=/; Max-Age=${String(ONE_YEAR_SECONDS)}; SameSite=Lax`;
  document.cookie = window.location.protocol === "https:" ? `${cookie}; Secure` : cookie;
}
