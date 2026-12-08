'use client';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import api, { getTabToken, removeTabToken, setTabToken } from '@/lib/api';

export interface User {
  _id: string;
  fullName: string;
  email: string;
  phone: string;
  role: 'owner' | 'admin' | 'technician' | 'support' | 'accountant' | 'receptionist' | 'customer';
  avatar?: string;
  isActive: boolean;
  cccd?: string;
  documentType?: 'cccd' | 'passport';
  nationality?: string;
  hotelAddress?: string;
  emergencyContact?: string;
  drivingLicense?: string;
  address?: string;
  employeeId?: string;
  cccdFrontImage?: string;
  cccdBackImage?: string;
  drivingLicenseClass?: string;
  drivingLicenseFrontImage?: string;
  drivingLicenseBackImage?: string;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
  initialize: () => Promise<void>;
}

interface RegisterData {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  cccd?: string;
  address?: string;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      isAuthenticated: false,
      isLoading: false,

      login: async (email, password) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/login', { email, password });
          const { user, accessToken, refreshToken } = res.data.data;
          setTabToken('accessToken', accessToken);
          setTabToken('refreshToken', refreshToken);
          set({ user, accessToken, refreshToken, isAuthenticated: true, isLoading: false });
        } catch (error: any) {
          set({ isLoading: false });
          throw new Error(error.response?.data?.message || 'Đăng nhập thất bại');
        }
      },

      register: async (data) => {
        set({ isLoading: true });
        try {
          const res = await api.post('/auth/register', data);
          const { user, accessToken, refreshToken } = res.data.data;
          setTabToken('accessToken', accessToken);
          setTabToken('refreshToken', refreshToken);
          set({ user, accessToken, refreshToken, isAuthenticated: true, isLoading: false });
        } catch (error: any) {
          set({ isLoading: false });
          throw new Error(error.response?.data?.message || 'Đăng ký thất bại');
        }
      },

      logout: async () => {
        try { await api.post('/auth/logout'); } catch {}
        removeTabToken('accessToken');
        removeTabToken('refreshToken');
        set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false });
      },

      setUser: (user) => set({ user }),

      initialize: async () => {
        set({ isLoading: true });
        const token = getTabToken('accessToken');
        if (!token) { set({ user: null, accessToken: null, refreshToken: null, isAuthenticated: false, isLoading: false }); return; }
        try {
          const res = await api.get('/auth/me');
          set({ user: res.data.data, isAuthenticated: true, accessToken: getTabToken('accessToken'), refreshToken: getTabToken('refreshToken'), isLoading: false });
        } catch {
          removeTabToken('accessToken');
          removeTabToken('refreshToken');
          set({ user: null, isAuthenticated: false, isLoading: false });
        }
      }
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => sessionStorage),
      partialize: (state) => ({ user: state.user, accessToken: state.accessToken, refreshToken: state.refreshToken, isAuthenticated: state.isAuthenticated })
    }
  )
);
