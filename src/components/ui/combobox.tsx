"use client";

import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  groupLabelClass,
  groupsOf,
  itemClass,
  itemTextClass,
  listClass,
  popupClass,
  triggerClass,
  type SelectOption,
  type SelectProps,
} from "./select-parts";
import { Select } from "./select";

const Item = (option: SelectOption) => (
  <Combobox.Item key={option.value} value={option} className={itemClass}>
    <Combobox.ItemIndicator className="col-start-1">
      <Check aria-hidden="true" className="size-4" />
    </Combobox.ItemIndicator>
    <span className={itemTextClass}>{option.label}</span>
  </Combobox.Item>
);

/**
 * A Select for a long list: the popup has a search box that filters the options as the teacher
 * types. Same props and posting as `Select`.
 */
export function SearchableSelect({
  options,
  name,
  value,
  defaultValue,
  onValueChange,
  disabled,
  className,
  ...trigger
}: SelectProps) {
  const t = useTranslations("common");
  const grouped = options.some((option) => option.group !== undefined);
  const groups = groupsOf(options).map((group) => ({
    value: group.label,
    items: group.items,
  }));
  const optionOf = (wanted: string | undefined) =>
    wanted === undefined
      ? undefined
      : (options.find((option) => option.value === wanted) ?? null);
  return (
    <Combobox.Root<SelectOption>
      // Base UI reads a default once; a new one (another URL, say) starts it again.
      key={defaultValue}
      items={grouped ? groups : options}
      name={name}
      value={optionOf(value)}
      defaultValue={optionOf(defaultValue)}
      onValueChange={(next) => {
        if (next) onValueChange?.(next.value);
      }}
      isItemEqualToValue={(item, chosen) => item.value === chosen.value}
      disabled={disabled}
      autoHighlight
    >
      <Combobox.Trigger {...trigger} className={triggerClass(className)}>
        <span className="min-w-0 flex-1 truncate">
          <Combobox.Value />
        </span>
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground"
        />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner sideOffset={4} collisionPadding={8} className="z-50">
          <Combobox.Popup className={popupClass}>
            <div className="border-b border-border p-2">
              <Combobox.Input
                aria-label={t("selectSearch")}
                placeholder={t("selectSearch")}
                className="min-h-11 w-full min-w-0 rounded-md border border-input bg-card px-3 text-base"
              />
            </div>
            <Combobox.Empty>
              <p className="px-3 py-3 text-sm text-muted-foreground">
                {t("selectEmpty")}
              </p>
            </Combobox.Empty>
            <Combobox.List className={`${listClass} data-empty:p-0`}>
              {grouped
                ? (group: (typeof groups)[number]) => (
                    <Combobox.Group key={group.value} items={group.items}>
                      {group.value === "" ? null : (
                        <Combobox.GroupLabel className={groupLabelClass}>
                          {group.value}
                        </Combobox.GroupLabel>
                      )}
                      <Combobox.Collection>{Item}</Combobox.Collection>
                    </Combobox.Group>
                  )
                : Item}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  );
}

/** For a list whose length is the teacher's data: searchable once it passes 8 options. */
export function ListSelect(props: SelectProps) {
  const List = props.options.length > 8 ? SearchableSelect : Select;
  return <List {...props} />;
}
