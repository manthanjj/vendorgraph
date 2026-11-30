import type { ReactNode } from "react";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: "left" | "right";
  numeric?: boolean;
  render: (row: T) => ReactNode;
  className?: string;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  onRowClick,
  empty,
  className = "",
}: DataTableProps<T>) {
  if (rows.length === 0 && empty) {
    return <>{empty}</>;
  }

  return (
    <div className={className}>
      {/* Desktop table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-border">
              {columns.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`sticky top-0 bg-bg py-2.5 px-3 text-[12px] leading-4 font-medium text-text-3 ${
                    col.align === "right" || col.numeric ? "text-right" : "text-left"
                  } ${col.className ?? ""}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row, idx) => (
              <tr
                key={getRowKey(row, idx)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={
                  onRowClick
                    ? "hover:bg-surface-2 cursor-pointer transition-colors duration-120"
                    : "hover:bg-surface-2 transition-colors duration-120"
                }
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`py-3 px-3 text-[13px] leading-5 text-text align-top ${
                      col.align === "right" || col.numeric
                        ? "text-right tabular-nums"
                        : "text-left"
                    } ${col.className ?? ""}`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked rows */}
      <div className="md:hidden divide-y divide-border border-y border-border">
        {rows.map((row, idx) => (
          <div
            key={getRowKey(row, idx)}
            onClick={onRowClick ? () => onRowClick(row) : undefined}
            className={`py-3 px-1 flex flex-col gap-1.5 ${
              onRowClick ? "hover:bg-surface-2 cursor-pointer" : ""
            }`}
          >
            {columns.map((col) => (
              <div
                key={col.key}
                className="flex items-baseline justify-between gap-4"
              >
                <span className="text-[12px] leading-4 font-medium text-text-3 shrink-0">
                  {col.header}
                </span>
                <span
                  className={`text-[13px] leading-5 text-text text-right ${
                    col.numeric ? "tabular-nums" : ""
                  }`}
                >
                  {col.render(row)}
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
