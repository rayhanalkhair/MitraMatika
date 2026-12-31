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

const CELL = "px-3 py-1.5 align-middle @max-xl:block @max-xl:px-0 @max-xl:py-0";
const HEADER =
  "border-b bg-muted px-3 py-3 text-left text-xs font-semibold whitespace-nowrap text-muted-foreground";

// In a narrow place the rows are restyled as blocks, which drops the table roles in some browsers, so
// they are spelled out. The lint rule finds some of them redundant and takes a `td` for a grid cell,
// hence its exceptions.

/**
 * The app's table: one style, short rows, actions at the right. In less than 576 px, whatever the
 * screen, each row is a small block of its own. A cell's text is cut with an ellipsis, not wrapped.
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
    // Too wide a table scrolls sideways in its box; the page alone scrolls down.
    <div className="@container min-w-0">
      <div className="min-w-0 @xl:overflow-x-auto @xl:rounded-lg @xl:border @xl:bg-card @xl:shadow-card">
        <table
          role="table"
          aria-label={label}
          className="w-full border-separate border-spacing-0 text-sm @max-xl:block"
        >
          {/* eslint-disable-next-line jsx-a11y/no-redundant-roles */}
          <thead role="rowgroup" className="@max-xl:sr-only">
            <tr role="row">
              {columns.map((column) => (
                <th
                  key={column.key}
                  role="columnheader"
                  scope="col"
                  // The width is held here: the cells below take none, so that they can be cut.
                  className={cn(HEADER, column.primary && "min-w-64")}
                >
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
            // eslint-disable-next-line jsx-a11y/no-redundant-roles
            <tbody
              key={key}
              role="rowgroup"
              aria-labelledby={body.group ? `${id}-${key}` : undefined}
              className="@max-xl:flex @max-xl:flex-col @max-xl:gap-2 @max-xl:pb-2"
            >
              {body.group && (
                <tr role="row" className="@max-xl:block">
                  <th
                    id={`${id}-${key}`}
                    role="rowheader"
                    scope="rowgroup"
                    colSpan={width}
                    className="border-b bg-accent/50 px-3 py-2 text-left font-medium @max-xl:block @max-xl:rounded-lg @max-xl:border"
                  >
                    {body.group.heading}
                  </th>
                </tr>
              )}
              {body.rows.map((row) => (
                <tr
                  key={rowKey(row)}
                  role="row"
                  className="hover:bg-accent/30 @max-xl:flex @max-xl:flex-wrap @max-xl:items-center @max-xl:gap-x-3 @max-xl:gap-y-1 @max-xl:rounded-lg @max-xl:border @max-xl:bg-card @max-xl:p-3 [&>td]:border-b @max-xl:[&>td]:border-0"
                >
                  {columns.map((column) => (
                    <td
                      key={column.key}
                      // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
                      role="cell"
                      className={cn(
                        CELL,
                        column.primary
                          ? "w-full max-w-0 @max-xl:max-w-full"
                          : "whitespace-nowrap @max-xl:text-muted-foreground",
                        column.className,
                      )}
                    >
                      <div className="truncate">{column.cell(row)}</div>
                    </td>
                  ))}
                  {actions && (
                    // Not cut or kept on one line: a dialog opened from here inherits both.
                    <td
                      // eslint-disable-next-line jsx-a11y/no-interactive-element-to-noninteractive-role
                      role="cell"
                      className={cn(CELL, "@max-xl:ml-auto")}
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
    </div>
  );
}
