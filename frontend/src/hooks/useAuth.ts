import { createContext, createElement, useContext, useEffect, useMemo, useState } from 'react';

import { api } from '../services/api';
import type { User, LoginCredentials, RegisterData } from '../utils/types';

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<User>;
  register: (registerData: RegisterData) => Promise<User>;
  logout: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function useAuthState(): AuthContextValue {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
  const checkAuth = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoading(false);
      return;
    }

    try {
        const data = await api.get<User | { user: User }>('/auth/me');
        const nextUser = (data as any)?.user ? (data as any).user : (data as User);
        setUser(nextUser);
      } catch {
      localStorage.removeItem('token');
    } finally {
      setLoading(false);
    }
  };

    checkAuth();
  }, []);

  const login = async (credentials: LoginCredentials) => {
    const data = await api.post<{ user: User; token: string }>('/auth/login', credentials);
    localStorage.setItem('token', data.token);
    setUser(data.user);
    return data.user;
  };

  const register = async (registerData: RegisterData) => {
    const data = await api.post<{ user: User; token: string }>('/auth/register', registerData);
    localStorage.setItem('token', data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = () => {
    localStorage.removeItem('token');
    setUser(null);
    localStorage.setItem('flash_message', 'Đăng xuất thành công!');
  };

  return {
    user,
    loading,
    isAuthenticated: !!user,
    login,
    register,
    logout
  };
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const value = useAuthState();
  const memoValue = useMemo(
    () => value,
    [value.user, value.loading]
  );
  return createElement(AuthContext.Provider, { value: memoValue }, children);
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được dùng bên trong <AuthProvider>.');
  return ctx;
};
