import type { AuthBindings } from '@refinedev/core';
import { apiRequest, clearAdminSession, TOKEN_KEY, USER_KEY } from './http';

type LoginVariables = { identifier: string; password: string };
type LoginResponse = { jwt?: string; user?: Record<string, unknown> };
type Identity = { id?: string | number; [key: string]: unknown };

export const authProvider: AuthBindings = {
  login: async ({ identifier, password }: LoginVariables) => {
    try {
      const result = await apiRequest<LoginResponse>('/api/auth/local', {
        method: 'POST',
        payload: { identifier, password },
        anonymous: true,
      });
      if (!result.jwt) throw new Error('The server did not return a session.');

      window.localStorage.setItem(TOKEN_KEY, result.jwt);
      if (result.user) window.localStorage.setItem(USER_KEY, JSON.stringify(result.user));
      return { success: true, redirectTo: '/' };
    } catch (cause) {
      return {
        success: false,
        error: {
          name: 'LoginError',
          message: cause instanceof Error ? cause.message : 'Sign in failed.',
        },
      };
    }
  },

  logout: async () => {
    clearAdminSession();
    return { success: true, redirectTo: '/login' };
  },

  check: async () => {
    const token = window.localStorage.getItem(TOKEN_KEY);
    if (!token) return { authenticated: false, redirectTo: '/login' };
    return { authenticated: true };
  },

  getIdentity: async () => {
    const cached = window.localStorage.getItem(USER_KEY);
    if (cached) return JSON.parse(cached) as Identity;

    const user = await apiRequest<Identity>('/api/users/me');
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
    return user;
  },

  onError: async () => ({}),
};
