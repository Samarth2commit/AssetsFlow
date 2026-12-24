import { useQueryClient } from '@tanstack/react-query';
import React, { createContext, useContext, useState, useEffect } from 'react';
import authService from '../services/auth.service';
import demoService from '../services/demo.service';
import { setAccessToken } from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasDemoEnded, setHasDemoEnded] = useState(false); // ran out of time, or was reset

  // Initialize and check current authentication state
  useEffect(() => {
    const checkAuth = async () => {
      try {
        // Attempt to fetch current user profile (will succeed if cookies are present and access token can be refreshed)
        const profile = await authService.getMe();
        setUser(profile);
      } catch {
        // Safe to ignore on startup if user is not logged in
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();

    // Listen to logout events triggered from the Axios interceptor
    const handleLogoutEvent = () => {
      queryClient.clear();
      setUser((current) => {
        if (current?.demo) setHasDemoEnded(true);
        return null;
      });
    };

    window.addEventListener('auth-logout', handleLogoutEvent);
    return () => {
      window.removeEventListener('auth-logout', handleLogoutEvent);
    };
  }, [queryClient]);

  const enter = (nextUser) => {
    queryClient.clear(); // nothing cached for the last person may show for this one
    setHasDemoEnded(false);
    setUser(nextUser);
  };

  // These leave isLoading alone: it swaps the page for a spinner, which would wipe the form
  const login = async (email, password) => {
    enter(await authService.login(email, password));
  };
  const startDemo = async (view) => enter(await demoService.start(view));
  const switchDemo = async (view) => enter(await demoService.switch(view));

  const signup = (name, email, password) => authService.signup(name, email, password);

  const logout = async () => {
    setIsLoading(true);
    try {
      await authService.logout();
    } catch (error) {
      console.error('Logout error', error);
    } finally {
      queryClient.clear();
      setUser(null);
      setAccessToken('');
      setIsLoading(false);
    }
  };

  const value = {
    user,
    isAuthenticated: !!user,
    isLoading,
    login,
    startDemo,
    switchDemo,
    hasDemoEnded,
    signup,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
