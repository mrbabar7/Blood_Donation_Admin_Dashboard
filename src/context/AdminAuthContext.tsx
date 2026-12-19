import React, { createContext, useContext, useEffect, useState } from "react";
import { adminApi } from "../api/admin";
import { setAdminToken, clearAdminToken, getAdminToken } from "../api/client";

export type AdminUser = { id: string; name: string; email: string; role: string; permissions: string[]; totpEnabled?: boolean };

const AuthCtx = createContext<{
  admin: AdminUser | null;
  booting: boolean;
  login: (email: string, password: string, otpToken?: string) => Promise<void>;
  logout: () => void;
  hasPermission: (p: string) => boolean;
}>({ admin: null, booting: true, login: async () => {}, logout: () => {}, hasPermission: () => false });

export const AdminAuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setBooting(false);
      return;
    }
    adminApi
      .me()
      .then((res) => setAdmin(res.data.admin))
      .catch(() => clearAdminToken())
      .finally(() => setBooting(false));
  }, []);

  const login = async (email: string, password: string, otpToken?: string) => {
    const res = await adminApi.login(email, password, otpToken);
    setAdminToken(res.data.token);
    setAdmin(res.data.admin);
  };

  const logout = () => {
    clearAdminToken();
    setAdmin(null);
    window.location.href = "/login";
  };

  const hasPermission = (p: string) => admin?.permissions?.includes(p) ?? false;

  return (
    <AuthCtx.Provider value={{ admin, booting, login, logout, hasPermission }}>{children}</AuthCtx.Provider>
  );
};

export const useAdminAuth = () => useContext(AuthCtx);
