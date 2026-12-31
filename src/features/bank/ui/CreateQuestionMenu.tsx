"use client";

import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { ChevronDown, PencilLine, Plus, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { primaryButton } from "@/features/materials/ui/styles";

const ITEM =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium text-foreground select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-highlighted:bg-secondary";

/** "Buat soal": written by the AI, or by the teacher. */
export function CreateQuestionMenu() {
  const t = useTranslations("bank");
  return (
    <Menu.Root>
      <Menu.Trigger type="button" className={primaryButton}>
        <Plus aria-hidden="true" className="size-4" />
        {t("create")}
        <ChevronDown aria-hidden="true" className="size-4" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} collisionPadding={8} className="z-50">
          <Menu.Popup className="motion-pop flex min-w-48 flex-col rounded-lg border bg-card p-1 shadow-lg">
            <Menu.LinkItem
              closeOnClick
              render={<Link href="/generate" />}
              className={ITEM}
            >
              <Sparkles aria-hidden="true" className="size-4 shrink-0" />
              {t("createAi")}
            </Menu.LinkItem>
            <Menu.LinkItem
              closeOnClick
              render={<Link href="/question-bank/new" />}
              className={ITEM}
            >
              <PencilLine aria-hidden="true" className="size-4 shrink-0" />
              {t("createOwn")}
            </Menu.LinkItem>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
