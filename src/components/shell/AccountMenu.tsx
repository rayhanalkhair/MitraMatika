import { Menu } from "@base-ui/react/menu";
import { LogOut, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { signOutAction } from "@/features/auth/actions/actions";
import { LinkIcon } from "./LinkIcon";
import { displayNameOf, initialsOf } from "./user-display";

const itemClass =
  "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground outline-hidden data-highlighted:bg-secondary";

/** The avatar, and behind it who is signed in, the settings and sign-out. */
export function AccountMenu({ user }: { user: { name: string | null; email: string } }) {
  const t = useTranslations();
  const name = displayNameOf(user.name, user.email);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedOn, setOpenedOn] = useState(pathname);
  // The menu stays for the link's waiting sign, and closes when the page has arrived.
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
  }
  return (
    <Menu.Root open={open} onOpenChange={setOpen}>
      <Menu.Trigger
        type="button"
        aria-label={t("shell.accountAvatar", { name })}
        className="group flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span
          aria-hidden="true"
          className="flex size-9 items-center justify-center rounded-full bg-accent font-heading text-sm font-bold text-accent-foreground group-hover:ring-2 group-hover:ring-ring group-data-popup-open:ring-2 group-data-popup-open:ring-ring"
        >
          {initialsOf(user.name, user.email)}
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} collisionPadding={8} className="z-50">
          <Menu.Popup className="motion-pop w-64 max-w-(--available-width) rounded-lg border border-border bg-card p-1 shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            <Menu.Group>
              <Menu.GroupLabel className="mb-1 block border-b border-border px-3 py-2 wrap-anywhere">
                <span className="block text-sm font-semibold text-foreground">
                  {name}
                </span>
                <span className="block text-xs text-muted-foreground">{user.email}</span>
              </Menu.GroupLabel>
              <Menu.LinkItem
                // Already there: no page is on its way.
                closeOnClick={pathname === "/settings"}
                render={<Link href="/settings" />}
                className={itemClass}
              >
                <LinkIcon icon={Settings} />
                {t("nav.pengaturan")}
              </Menu.LinkItem>
              <form action={signOutAction}>
                {/* Closing on click would remove the form before the browser submits it. */}
                <Menu.Item
                  nativeButton
                  closeOnClick={false}
                  render={<button type="submit" />}
                  className={itemClass}
                >
                  <LogOut aria-hidden="true" className="size-5 shrink-0" />
                  {t("auth.signOut")}
                </Menu.Item>
              </form>
            </Menu.Group>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
