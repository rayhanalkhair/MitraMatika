// Adding and removing the statements of a question that is still being written.
import { Plus, Trash2 } from "lucide-react";
import { destructiveTextClass } from "@/components/ui/destructive";
import { cn } from "@/lib/utils";

export interface RowControls {
  canAdd: boolean;
  canRemove: boolean;
  add: () => void;
  remove: (index: number) => void;
}

const ROW_BUTTON =
  "inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-lg border border-input bg-card px-4 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-60";

export function AddRow({ controls, label }: { controls: RowControls; label: string }) {
  return (
    <button
      type="button"
      disabled={!controls.canAdd}
      onClick={controls.add}
      className={ROW_BUTTON}
    >
      <Plus aria-hidden="true" className="size-4" />
      {label}
    </button>
  );
}

export function RemoveRow({
  controls,
  index,
  label,
}: {
  controls: RowControls;
  index: number;
  label: string;
}) {
  return (
    <button
      type="button"
      disabled={!controls.canRemove}
      onClick={() => {
        controls.remove(index);
      }}
      className={cn(ROW_BUTTON, destructiveTextClass)}
    >
      <Trash2 aria-hidden="true" className="size-4" />
      {label}
    </button>
  );
}
