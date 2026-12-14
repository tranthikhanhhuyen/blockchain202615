import React, { createContext, useContext, useEffect, useState } from "react";
import { apiRequest, getStoredToken, setStoredToken } from "../lib/api";

export interface UserSession {
  id: string;
  email: string;
  fullName: string;
  role: "ADMIN" | "MANUFACTURER" | "CONSUMER";
  status: string;
  manufacturerId: string | null;
  walletAddress: string | null;
  companyName?: string | null;
  manufacturerStatus?: string | null;
  logoUrl?: string | null;
}

interface AuthContextValue {
  user: UserSession | null;
  manufacturer: any | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserSession>;
  registerConsumer: (fullName: string, email: string, password: string) => Promise<UserSession>;
  logout: () => void;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSession | null>(null);
  const [manufacturer, setManufacturer] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setManufacturer(null);
      setLoading(false);
      return;
    }
    try {
      const data = await apiRequest<{ user: UserSession; manufacturer: any }>("/auth/me");
      setUser({
        ...data.user,
        companyName: data.manufacturer?.company_name || null,
        manufacturerStatus: data.manufacturer?.verification_status || null,
        logoUrl: data.manufacturer?.logo_url || null
      });
      setManufacturer(data.manufacturer || null);
    } catch {
      setStoredToken(null);
      setUser(null);
      setManufacturer(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshProfile();
  }, []);

  const login = async (email: string, password: string): Promise<UserSession> => {
    const data = await apiRequest<{ token: string; user: UserSession }>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password })
    });
    setStoredToken(data.token);
    setUser(data.user);
    await refreshProfile();
    return data.user;
  };

  const registerConsumer = async (
    fullName: string,
    email: string,
    password: string
  ): Promise<UserSession> => {
    const data = await apiRequest<{ token: string; user: UserSession }>("/auth/register-consumer", {
      method: "POST",
      body: JSON.stringify({ fullName, email, password })
    });
    setStoredToken(data.token);
    setUser(data.user);
    await refreshProfile();
    return data.user;
  };

  const logout = () => {
    setStoredToken(null);
    setUser(null);
    setManufacturer(null);
  };

  return (
    <AuthContext.Provider
      value={{ user, manufacturer, loading, login, registerConsumer, logout, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
