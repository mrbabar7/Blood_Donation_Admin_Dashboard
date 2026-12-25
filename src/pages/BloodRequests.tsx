import React from "react";
import LifecycleRequestsPanel from "../components/LifecycleRequestsPanel";
import { PageHeader } from "../ui/kit";

export default function BloodRequests() {
  return (
    <div>
      <PageHeader title="Blood requests" subtitle="Every request card with its exact status, stage and deadline, updating live (read-only)." />
      <LifecycleRequestsPanel />
    </div>
  );
}
