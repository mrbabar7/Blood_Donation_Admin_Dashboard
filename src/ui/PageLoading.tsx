import React, { useEffect, useState } from "react";
import { Skeleton } from "./kit";

// Shown while an older page waits for its data. If it takes unusually long the likely cause is the
// backend being unreachable, so say so instead of spinning forever.
export default function PageLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setSlow(true), 8000); return () => window.clearTimeout(t); }, []);
  return (
    <div style={{ display: "grid", gap: 12, maxWidth: 520 }}>
      <Skeleton h={22} w={220} /><Skeleton h={14} /><Skeleton h={14} w="70%" />
      {slow && <p className="muted" style={{ margin: 0 }}>Still loading… make sure the backend is running and reachable. <button className="btn btn-outline btn-sm" onClick={() => window.location.reload()}>Reload</button></p>}
    </div>
  );
}
