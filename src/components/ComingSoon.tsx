import React from "react";
import { Link } from "react-router-dom";
import { Empty } from "../ui/kit";

// 404 fallback for unknown admin URLs.
export default function ComingSoon() {
  return (
    <div className="card" style={{ marginTop: 40 }}>
      <Empty icon="search" title="This page doesn't exist" hint="The link may be outdated. Use the sidebar or press Ctrl K to jump somewhere." action={<Link to="/" className="btn btn-primary">Back to dashboard</Link>} />
    </div>
  );
}
