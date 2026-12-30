"use client";

import { CSPProvider } from "@base-ui/react/csp-provider";
import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronDown } from "lucide-react";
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

export type { SelectOption };

function Item({ option }: { option: SelectOption }) {
  return (
    <Base.Item value={option.value} className={itemClass}>
      <Base.ItemIndicator className="col-start-1">
        <Check aria-hidden="true" className="size-4" />
      </Base.ItemIndicator>
      <Base.ItemText className={itemTextClass}>{option.label}</Base.ItemText>
    </Base.Item>
  );
}

/**
 * A dropdown in the app's own look, in place of a native select. A hidden input carries `name`, so
 * a plain form posts the value. Give it a `<label htmlFor={id}>` or an `aria-label`.
 */
export function Select({
  options,
  name,
  value,
  defaultValue,
  onValueChange,
  disabled,
  className,
  ...trigger
}: SelectProps) {
  return (
    <Base.Root
      // Base UI reads a default once; a new one (another URL, say) starts it again.
      key={defaultValue}
      items={options}
      name={name}
      value={value}
      defaultValue={defaultValue}
      onValueChange={(next) => {
        if (next !== null) onValueChange?.(next);
      }}
      disabled={disabled}
    >
      <Base.Trigger {...trigger} className={triggerClass(className)}>
        <Base.Value className="min-w-0 flex-1 truncate" />
        <Base.Icon className="shrink-0 text-muted-foreground">
          <ChevronDown aria-hidden="true" className="size-4" />
        </Base.Icon>
      </Base.Trigger>
      {/* The CSP refuses Base UI's own style element (it only hides a scrollbar). */}
      <CSPProvider disableStyleElements>
        <Base.Portal>
          <Base.Positioner
            alignItemWithTrigger={false}
            sideOffset={4}
            collisionPadding={8}
            className="z-50"
          >
            <Base.Popup className={popupClass}>
              <Base.List className={listClass}>
                {groupsOf(options).map((group) =>
                  group.label === "" ? (
                    group.items.map((option) => (
                      <Item key={option.value} option={option} />
                    ))
                  ) : (
                    <Base.Group key={group.label}>
                      <Base.GroupLabel className={groupLabelClass}>
                        {group.label}
                      </Base.GroupLabel>
                      {group.items.map((option) => (
                        <Item key={option.value} option={option} />
                      ))}
                    </Base.Group>
                  ),
                )}
              </Base.List>
            </Base.Popup>
          </Base.Positioner>
        </Base.Portal>
      </CSPProvider>
    </Base.Root>
  );
}
