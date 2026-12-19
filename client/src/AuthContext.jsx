import { createContext, useContext, useEffect, useState } from 'react';
import api from './api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('memu_user')); } catch { return null; }
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('memu_token');
    if (!token) { setLoading(false); return; }
    api.get('/auth/me')
      .then(res => {
        setUser(res.data);
        localStorage.setItem('memu_user', JSON.stringify(res.data));
      })
      .catch(() => {
        localStorage.removeItem('memu_token');
        localStorage.removeItem('memu_user');
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const res = await api.post('/auth/login', { email, password });
    localStorage.setItem('memu_token', res.data.token);
    localStorage.setItem('memu_user', JSON.stringify(res.data.user));
    setUser(res.data.user);
    return res.data.user;
  }

  function logout() {
    localStorage.removeItem('memu_token');
    localStorage.removeItem('memu_user');
    sessionStorage.removeItem('memu_team_join');
    setUser(null);
    window.location.href = '/login';
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, isAdmin: user?.role === 'ADMIN', isSupervisor: user?.role === 'SUPERVISOR', isTechnician: user?.role === 'TECHNICIAN' }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() { return useContext(AuthContext); }
