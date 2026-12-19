import React, { useState } from "react";
import Icon from "./Icon";
import { useToast } from "./overlays";
import { errMsg } from "./format";
import { CsvColumn, downloadCsv, fetchAllRows, stamp } from "./csv";

// "Export CSV" button: downloads everything matching the screen's current filters (all pages).
export default function ExportButton<T>({ filename, columns, fetchPage, label = "Export CSV", disabled }: {
  filename: string; columns: CsvColumn<T>[]; label?: string; disabled?: boolean;
  fetchPage: (page: number) => Promise<{ rows: T[]; totalPages: number }>;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const { rows, truncated } = await fetchAllRows(fetchPage);
      if (rows.length === 0) { toast.info("Nothing to export for the current filters."); return; }
      downloadCsv(`${filename}-${stamp()}.csv`, columns, rows);
      toast.success(`Exported ${rows.length.toLocaleString()} row${rows.length === 1 ? "" : "s"}${truncated ? " (limited to the first 5,000)" : ""}`);
    } catch (e) { toast.error(errMsg(e)); } finally { setBusy(false); }
  };
  return <button className="btn btn-outline" disabled={busy || disabled} onClick={run}><Icon name="download" size={15} />{busy ? "Exporting…" : label}</button>;
}
