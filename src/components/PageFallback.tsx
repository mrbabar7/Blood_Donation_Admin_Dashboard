import React from "react";
import { Skeleton } from "../ui/kit";

// Shown while a page's code is downloading. Matches the shape of a typical screen so nothing jumps.
export default function PageFallback() {
  return (
    <div style={{ padding: "8px 4px", display: "grid", gap: 16, maxWidth: 1100 }} role="status" aria-label="Loading">
      <Skeleton h={30} w={260} />
      <Skeleton h={14} w={420} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginTop: 8 }}>
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} h={96} r={14} />)}
      </div>
      <Skeleton h={260} r={14} />
    </div>
  );
}
