import React from "react";
import { Navigate } from "react-router-dom";
import { useAdminAuth } from "../context/AdminAuthContext";
import { Skeleton } from "../ui/kit";

export default function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { admin, booting } = useAdminAuth();
  if (booting) return <div style={{ padding: 40, display: "grid", gap: 14, maxWidth: 480 }}><Skeleton h={22} w={220} /><Skeleton h={14} /><Skeleton h={14} w="70%" /></div>;
  if (!admin) return <Navigate to="/login" replace />;
  return <>{children}</>;
}
