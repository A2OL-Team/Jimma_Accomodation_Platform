'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apiClient, onSessionExpired } from '@/lib/api-client';
import type {
  AuthSessionResponse,
  AuthUser,
  ChangePasswordRequest,
  LoginRequest,
  RegisterGuestRequest,
  StaffPermission,
  UpdateProfileRequest,
  UserRole,
} from '@/types/auth';

export interface AuthContextValue {
  user: AuthUser | null;
  role: UserRole | null;
  hotelId: number | undefined;
  permissions: StaffPermission[];
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (input: LoginRequest) => Promise<AuthUser>;
  googleLogin: (idToken: string) => Promise<AuthUser>;
  register: (input: RegisterGuestRequest) => Promise<AuthUser>;
  refreshSession: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
  updateProfile: (input: UpdateProfileRequest) => Promise<AuthUser>;
  changePassword: (input: ChangePasswordRequest) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const currentUser = await apiClient.get<AuthUser>('/auth/me');
      setUser(currentUser);
      return currentUser;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const currentUser = await apiClient.get<AuthUser>('/auth/me');
        if (active) setUser(currentUser);
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    const unsubscribe = onSessionExpired(() => {
      setUser(null);
      setIsLoading(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async (input: LoginRequest): Promise<AuthUser> => {
    const res = await apiClient.post<AuthSessionResponse>('/auth/login', input);
    setUser(res.user);
    return res.user;
  }, []);

  const googleLogin = useCallback(async (idToken: string): Promise<AuthUser> => {
    const res = await apiClient.post<AuthSessionResponse>('/auth/google', { idToken });
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (input: RegisterGuestRequest): Promise<AuthUser> => {
    const res = await apiClient.post<AuthSessionResponse>('/auth/register', input);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiClient.post('/auth/logout', undefined, { skipAuthRefresh: true });
    } finally {
      setUser(null);
    }
  }, []);

  const updateProfile = useCallback(
    async (input: UpdateProfileRequest): Promise<AuthUser> => {
      const updated = await apiClient.patch<AuthUser>('/auth/me', input);
      setUser(updated);
      return updated;
    },
    []
  );

  const changePassword = useCallback(
    async (input: ChangePasswordRequest): Promise<void> => {
      await apiClient.patch('/auth/password', input);
      // Backend revokes all refresh tokens and clears auth cookies on password change
      setUser(null);
    },
    []
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      role: user?.role ?? null,
      hotelId: user?.hotelId,
      permissions: user?.permissions ?? [],
      isLoading,
      isAuthenticated: Boolean(user),
      login,
      googleLogin,
      register,
      refreshSession,
      logout,
      updateProfile,
      changePassword,
    }),
    [
      user,
      isLoading,
      login,
      googleLogin,
      register,
      refreshSession,
      logout,
      updateProfile,
      changePassword,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
