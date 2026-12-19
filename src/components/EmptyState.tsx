import React from "react";

export default function EmptyState({ text }: { text: string }) {
  return (
    <div className="card" style={{ textAlign: "center", color: "var(--text-secondary)", padding: 40 }}>
      {text}
    </div>
  );
}
