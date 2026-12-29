// How the desktop sidebar is shown, remembered in a cookie so the server paints it right at once.
const SIDEBAR_STATES = ["full", "icons", "hidden"] as const;

export type SidebarState = (typeof SIDEBAR_STATES)[number];

export const SIDEBAR_COOKIE = "mm_sidebar";
const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export function parseSidebarState(value: string | undefined): SidebarState {
  return SIDEBAR_STATES.find((state) => state === value) ?? "full";
}

/** The `document.cookie` string that remembers `state`. */
export function sidebarCookie(
  state: SidebarState,
  { secure }: { secure: boolean },
): string {
  const cookie = `${SIDEBAR_COOKIE}=${state}; Path=/; Max-Age=${String(ONE_YEAR_SECONDS)}; SameSite=Lax`;
  return secure ? `${cookie}; Secure` : cookie;
}
