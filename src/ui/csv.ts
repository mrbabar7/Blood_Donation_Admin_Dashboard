// Client-side CSV export helpers.
//  - cells that start with = + - @ (or tab/CR) are prefixed with ' so spreadsheet apps can't run them as
//    formulas (user-typed text such as names and review comments ends up in these files);
//  - a UTF-8 BOM is added so Excel shows Urdu and other non-Latin text correctly.
export type CsvColumn<T> = { header: string; get: (row: T) => unknown };

const cell = (v: unknown): string => {
  let s = v === null || v === undefined ? "" : v instanceof Date ? v.toISOString() : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv<T>(columns: CsvColumn<T>[], rows: T[]): string {
  return [columns.map((c) => cell(c.header)).join(","), ...rows.map((r) => columns.map((c) => cell(c.get(r))).join(","))].join("\r\n");
}

export function downloadCsv<T>(filename: string, columns: CsvColumn<T>[], rows: T[]) {
  const blob = new Blob(["\ufeff", toCsv(columns, rows)], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

// Walks every page of a paginated list (up to maxRows) so an export covers the whole current filter,
// not just the page on screen.
export async function fetchAllRows<T>(fetchPage: (page: number) => Promise<{ rows: T[]; totalPages: number }>, maxRows = 5000): Promise<{ rows: T[]; truncated: boolean }> {
  const out: T[] = [];
  let page = 1, totalPages = 1;
  do {
    const r = await fetchPage(page);
    out.push(...r.rows);
    totalPages = r.totalPages;
    page += 1;
  } while (page <= totalPages && out.length < maxRows);
  return { rows: out.slice(0, maxRows), truncated: page <= totalPages || out.length > maxRows };
}

export const stamp = () => new Date().toISOString().slice(0, 10);
