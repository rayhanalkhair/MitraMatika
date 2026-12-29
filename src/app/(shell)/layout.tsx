import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/shell/AppShell";
import { parseSidebarState, SIDEBAR_COOKIE } from "@/components/shell/sidebar-state";
import { requireAllowedUser } from "@/features/auth";

export default async function ShellLayout({ children }: { children: ReactNode }) {
  const user = await requireAllowedUser();
  const sidebar = parseSidebarState((await cookies()).get(SIDEBAR_COOKIE)?.value);
  return (
    <AppShell user={{ name: user.displayName, email: user.email }} sidebar={sidebar}>
      {children}
    </AppShell>
  );
}
