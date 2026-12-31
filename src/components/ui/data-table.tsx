import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface DataColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** The row's name: it takes the room left over, and the first line on a phone. */
  primary?: boolean;
  /** Added to the column's cells, to cap a width for one. */
  className?: string;
}

export interface TableGroup {
  key: string;
  heading: ReactNode;
}

const CELL = "px-3 py-1.5 align-middle max-sm:block max-sm:px-0 max-sm:py-0";
const HEADER =
  "sticky top-0 z-10 border-b bg-muted px-3 py-3 text-left text-xs font-semibold whitespace-nowrap text-muted-foreground";

// Under 640 px the rows are restyled as blocks, which drops the table roles in some browsers, so
// they are spelled out. The lint rule takes a `td` for a grid cell, hence its exceptions.

/**
 * The app's table: a header that stays put, one line per row, actions at the right. Under 640 px
 * each row is a small block of its own. A cell's text is cut with an ellipsis, not wrapped.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  actions,
  groupOf,
}: {
  label: string;
  columns: readonly DataColumn<T>[];
  rows: readonly T[];
  rowKey: (row: T) => string;
  actions?: { header: string; cell: (row: T) => ReactNode };
  /** Rows of one group go together under its heading. */
  groupOf?: (row: T) => TableGroup | undefined;
}) {
  const id = useId();
  const bodies = new Map<string, { group?: TableGroup; rows: T[] }>();
  // Rows without a group that follow one another share a body.
  let loose = 0;
  for (const row of rows) {
    const group = groupOf?.(row);
    const key = group ? `group-${group.key}` : `rows-${String(loose)}`;
    const body = bodies.get(key);
    if (body) body.rows.push(row);
    else {
      bodies.set(key, { group, rows: [row] });
      if (group) loose += 1;
    }
  }
  const width = columns.length + (actions ? 1 : 0);

  return (
    // The box scrolls, never the page; it is also what the header sticks to.
    <div className="min-w-0 sm:max-h-[75dvh] sm:overflow-auto sm:rounded-lg sm:border sm:bg-card sm:shadow-card">
      <table
        role="table"
        aria-label={label}
        className="w-full border-separate border-spacing-0 text-sm max-sm:block"
      >
        <thead className="max-sm:sr-only">
          <tr role="row">
            {columns.map((column) => (
              <th key={column.key} role="columnheader" scope="col" className={HEADER}>
                {column.header}
              </th>
            ))}
            {actions && (
              <th role="columnheader" scope="col" className={cn(HEADER, "text-right")}>
                {actions.header}
              </th>
            )}
          </tr>
        </thead>
        {[...bodies].map(([key, body]) => (
          <tbody
            key={key}
            aria-labelledby={body.group ? `${id}-${key}` : undefined}
            className="max-sm:flex max-sm:flex-col max-sm:gap-2 max-sm:pb-2"
          >
            {body.group && (
              <tr role="row" className="max-sm:block">
                <th
                  id={`${id}-${key}`}
                  role="rowheader"
                  scope="rowgroup"
                  colSpan={width}
                  className="border-b bg-accent/50 px-3 py-2 text-left font-medium max-sm:block max-sm:rounded-lg max-sm:border"
                >
                  {body.group.heading}
                </th>
              </tr>
            )}
            {body.rows.map((row) => (
              <tr
                key={rowKey(row)}
                role="row"
                className="hover:bg-accent/30 max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-1 max-sm:rounded-lg max-sm:border max-sm:bg-card max-sm:p-3 [&>td]:border-b max-sm:[&>td]:border-0"
              >
                {columns.map((column) => (
                  <td
                    key={column.key}
                    // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
                    role="cell"
                    className={cn(
                      CELL,
                      column.primary
                        ? "w-full max-w-0 max-sm:max-w-full"
                        : "whitespace-nowrap max-sm:text-muted-foreground",
                      column.className,
                    )}
                  >
                    <div
                      className={cn(
                        "truncate",
                        column.primary && "min-w-40 max-sm:min-w-0",
                      )}
                    >
                      {column.cell(row)}
                    </div>
                  </td>
                ))}
                {actions && (
                  // Not cut or kept on one line: a dialog opened from here inherits both.
                  <td
                    // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
                    role="cell"
                    className={cn(CELL, "max-sm:ml-auto")}
                  >
                    <div className="flex justify-end gap-1">{actions.cell(row)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}
