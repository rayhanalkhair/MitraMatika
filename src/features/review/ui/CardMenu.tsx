"use client";

// The "..." menu of a question card: the less frequent actions (Ubah soal, Detail pemeriksaan) so
// the card keeps one row of decisions (design 2.2).
import { Menu } from "@base-ui/react/menu";
import Link from "next/link";
import { Ellipsis, Image as ImageIcon, ImageOff, ListChecks, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import type { Ref } from "react";
import { cn } from "@/lib/utils";

const itemClass =
  "flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium text-foreground select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-highlighted:bg-secondary";

/** A picture action of the card, offered only when it can be done. */
export interface PictureAction {
  id: "add" | "replace" | "remove";
  label: string;
  onSelect: () => void;
}

export function CardMenu({
  questionNumber,
  editHref,
  onShowDetails,
  triggerRef,
  pictureActions = [],
}: {
  pictureActions?: PictureAction[];
  questionNumber: number;
  // No "Ubah soal" item without it.
  editHref?: string | undefined;
  onShowDetails: () => void;
  // Where focus returns when the details sheet closes (the sheet has no trigger of its own).
  triggerRef?: Ref<HTMLButtonElement>;
}) {
  const t = useTranslations("review");
  const tEdit = useTranslations("review.edit");
  return (
    <Menu.Root>
      <Menu.Trigger
        ref={triggerRef}
        aria-label={t("cardMenu", { number: String(questionNumber) })}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground data-popup-open:bg-secondary"
      >
        <Ellipsis aria-hidden="true" className="size-5" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={4} className="z-50">
          <Menu.Popup className="motion-pop flex min-w-48 flex-col rounded-lg border bg-card p-1 shadow-lg focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {editHref && (
              <Menu.LinkItem
                closeOnClick
                render={<Link href={editHref} />}
                className={itemClass}
              >
                <Pencil aria-hidden="true" className="size-4 shrink-0" />
                {tEdit("action")}
              </Menu.LinkItem>
            )}
            <Menu.Item onClick={onShowDetails} className={itemClass}>
              <ListChecks aria-hidden="true" className="size-4 shrink-0" />
              {t("menuDetails")}
            </Menu.Item>
            {pictureActions.map((action) => {
              const Icon = action.id === "remove" ? ImageOff : ImageIcon;
              return (
                <Menu.Item
                  key={action.id}
                  onClick={action.onSelect}
                  className={
                    action.id === "remove"
                      ? cn(
                          itemClass,
                          "text-destructive data-highlighted:bg-destructive-soft",
                        )
                      : itemClass
                  }
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  {action.label}
                </Menu.Item>
              );
            })}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
