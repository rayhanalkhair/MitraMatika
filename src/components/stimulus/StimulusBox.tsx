// The shared text, table or figure of a stimulus set, as the teacher reads it.
import { FigureView } from "@/components/figure/FigureView";
import { MathText } from "@/components/math/MathText";
import type { FigureSpec } from "@/features/figures/spec";
import { liftMarkdownTable } from "@/features/question-types/stimulus-table";

export function StimulusBody({
  bodyMd,
  figure,
}: {
  bodyMd: string;
  figure?: FigureSpec | null;
}) {
  // A set saved before tables were converted keeps its Markdown table in the text: drawn as one.
  const shown = liftMarkdownTable({ bodyMd, figure: figure ?? null });
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <MathText
        text={shown.bodyMd}
        className="block min-w-0 overflow-x-auto break-words whitespace-pre-line"
      />
      {shown.figure && <FigureView figure={shown.figure} />}
    </div>
  );
}

/** The stimulus of a question shown on its own (bank, version compare, editor). */
export function StimulusBox({
  label,
  bodyMd,
  figure,
}: {
  label: string;
  bodyMd: string;
  figure?: FigureSpec | null;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex min-w-0 flex-col gap-2 rounded-lg border bg-accent/40 p-3"
    >
      <p className="text-sm font-semibold text-muted-foreground">{label}</p>
      <StimulusBody bodyMd={bodyMd} figure={figure} />
    </div>
  );
}
