import React from "react";

const map: Record<string, string> = {
  verified: "badge-teal", active: "badge-teal", accepted: "badge-teal", completed: "badge-teal",
  pending: "badge-amber", invited: "badge-amber", searching: "badge-amber",
  flagged: "badge-coral", critical: "badge-coral", rejected: "badge-coral", suspended: "badge-coral",
  expired: "badge-muted", coming_soon: "badge-muted",
};

export default function StatusBadge({ status }: { status: string }) {
  const cls = map[status?.toLowerCase()] || "badge-muted";
  return <span className={`badge ${cls}`}>{status?.replace(/_/g, " ")}</span>;
}
