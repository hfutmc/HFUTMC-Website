"use client";

import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { fetcher, getToken, setToken, clearToken, clearFetcherCache } from "./fetcher";
import type { AuthResp, MeResp, User, Member } from "@/types/api";

interface AuthState {
  user: User | null;
  profile: Member | null;
  loading: boolean;
  // 是否游客（未登录）
  isGuest: boolean;
  // 是否管理员及以上
  isAdmin: boolean;
}

interface AuthContextValue extends AuthState {
  loginWithToken: (token: string) => Promise<void>;
  login: (littleskinID: string, password: string) => Promise<void>;
  /** 注册：littleskin 角色名 + 密码（必填），学校（必填）、QQ（选填）、个人简介（选填）。返回注册结果（含 user.id，用于新手引导跳转） */
  register: (
    littleskinID: string,
    password: string,
    extra?: { school?: string; qq_number?: string; bio?: string },
  ) => Promise<AuthResp>;
  logout: () => void;
  refresh: () => Promise<void>;
  // 以游客身份访问
  enterAsGuest: () => void;
  hasGuestFlag: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const GUEST_FLAG_KEY = "hfut_mc_guest";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    user: null,
    profile: null,
    loading: true,
    isGuest: false,
    isAdmin: false,
  });
  const [hasGuestFlag, setHasGuestFlag] = useState(false);

  // 拉取当前用户信息
  const loadMe = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setState({ user: null, profile: null, loading: false, isGuest: true, isAdmin: false });
      return;
    }
    try {
      const me = await fetcher<MeResp>("/api/auth/me");
      const role = me.user.role;
      setState({
        user: me.user,
        profile: me.profile,
        loading: false,
        isGuest: false,
        isAdmin: role === "admin" || role === "super_admin" || role === "web_dev",
      });
    } catch {
      clearToken();
      setState({ user: null, profile: null, loading: false, isGuest: true, isAdmin: false });
    }
  }, []);

  // 初始化
  useEffect(() => {
    if (typeof window === "undefined") return;
    setHasGuestFlag(localStorage.getItem(GUEST_FLAG_KEY) === "1");
    loadMe();
  }, [loadMe]);

  const loginWithToken = useCallback(async (token: string) => {
    setToken(token);
    localStorage.removeItem(GUEST_FLAG_KEY);
    setHasGuestFlag(false);
    await loadMe();
  }, [loadMe]);

  const login = useCallback(async (littleskinID: string, password: string) => {
    const data = await fetcher<AuthResp>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ littleskin_id: littleskinID, password }),
    });
    await loginWithToken(data.token);
  }, [loginWithToken]);

  const register = useCallback(async (
    littleskinID: string,
    password: string,
    extra?: { school?: string; qq_number?: string; bio?: string },
  ) => {
    const data = await fetcher<AuthResp>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ littleskin_id: littleskinID, password, ...extra }),
    });
    await loginWithToken(data.token);
    return data;
  }, [loginWithToken]);

  const logout = useCallback(() => {
    clearToken();
    clearFetcherCache();
    localStorage.removeItem(GUEST_FLAG_KEY);
    setHasGuestFlag(false);
    setState({ user: null, profile: null, loading: false, isGuest: true, isAdmin: false });
  }, []);

  const refresh = useCallback(async () => {
    await loadMe();
  }, [loadMe]);

  const enterAsGuest = useCallback(() => {
    localStorage.setItem(GUEST_FLAG_KEY, "1");
    setHasGuestFlag(true);
    setState((s) => ({ ...s, loading: false, isGuest: true }));
  }, []);

  return (
    <AuthContext.Provider
      value={{ ...state, loginWithToken, login, register, logout, refresh, enterAsGuest, hasGuestFlag }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth 必须在 AuthProvider 内使用");
  return ctx;
}
