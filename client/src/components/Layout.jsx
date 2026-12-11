import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import api from '../api';

const NAV = {
  TECHNICIAN: [
    { to: '/technician', label: 'Dashboard', icon: '📊', end: true },
    { to: '/technician/new', label: 'New Inspection', icon: '📝' },
    { to: '/technician/inspections', label: 'My Inspections', icon: '📋' },
  ],
  SUPERVISOR: [
    { to: '/supervisor', label: 'Dashboard', icon: '📊', end: true },
    { to: '/supervisor/inspections', label: 'Inspections', icon: '📋' },
    { to: '/supervisor/reports', label: 'Weekly Reports', icon: '📈' },
  ],
  ADMIN: [
    { to: '/admin', label: 'Dashboard', icon: '📊', end: true },
    { to: '/admin/users', label: 'Users & Teams', icon: '👥' },
    { to: '/admin/masters', label: 'Rakes & Points', icon: '⚙️' },
    { to: '/admin/recipients', label: 'Report Recipients', icon: '📧' },
    { to: '/admin/reports', label: 'Reports', icon: '📈' },
    { to: '/admin/sync', label: 'Sheet Sync', icon: '🔄' },
    { to: '/admin/audit', label: 'Audit Log', icon: '🕵️' },
  ],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState([]);
  const [unread, setUnread] = useState(0);

  const home = user?.role === 'TECHNICIAN' ? '/technician' : user?.role === 'SUPERVISOR' ? '/supervisor' : '/admin';
  const items = NAV[user?.role] || [];

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        const [n, c] = await Promise.all([
          api.get('/notifications'),
          api.get('/notifications/unread-count'),
        ]);
        if (mounted) { setNotifs(n.data); setUnread(c.data.count); }
      } catch { /* ignore */ }
    }
    load();
    const t = setInterval(load, 60000);
    return () => { mounted = false; clearInterval(t); };
  }, []);

  async function markRead(id) {
    await api.put(`/notifications/${id}/read`);
    setNotifs(ns => ns.map(n => n.id === id ? { ...n, isRead: true } : n));
    setUnread(u => Math.max(0, u - 1));
  }

  return (
    <div className="min-h-screen flex">
      {/* Sidebar (desktop) */}
      <aside className="hidden md:flex flex-col w-60 bg-brand-900 text-white flex-shrink-0">
        <div className="px-5 py-5 border-b border-white/10">
          <div className="text-lg font-bold leading-tight">MEMU Thermal</div>
          <div className="text-xs text-brand-100">Scanning Management</div>
        </div>
        <nav className="flex-1 py-3">
          {items.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-5 py-3 text-sm font-medium transition ${
                  isActive ? 'bg-brand-700 text-white border-l-4 border-sky-300' : 'text-brand-100 hover:bg-white/10 hover:text-white'
                }`}
              onClick={() => setMenuOpen(false)}
            >
              <span>{item.icon}</span>{item.label}
            </NavLink>
          ))}
        </nav>
        <div className="p-4 border-t border-white/10 text-xs text-brand-200">
          {user?.name}<br />{user?.role}
        </div>
      </aside>

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-64 bg-brand-900 text-white">
            <div className="px-5 py-5 border-b border-white/10 font-bold">MEMU Thermal</div>
            <nav className="py-3">
              {items.map(item => (
                <NavLink key={item.to} to={item.to} end={item.end}
                  className={({ isActive }) => `flex items-center gap-3 px-5 py-3 text-sm ${isActive ? 'bg-brand-700' : 'text-brand-100'}`}
                  onClick={() => setMenuOpen(false)}>
                  <span>{item.icon}</span>{item.label}
                </NavLink>
              ))}
            </nav>
          </aside>
        </div>
      )}

      {/* Main */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-30">
          <button className="md:hidden btn-secondary !px-3 !py-2" onClick={() => setMenuOpen(true)}>☰</button>
          <div className="flex-1">
            <div className="font-semibold text-ink-900">{user?.name}</div>
            <div className="text-xs text-slate-500">
              {user?.role}{user?.team ? ` • ${user.team.name}` : ''}
            </div>
          </div>
          <div className="relative">
            <button className="btn-secondary !px-3 !py-2 relative" onClick={() => setNotifOpen(o => !o)}>
              🔔
              {unread > 0 && <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center">{unread}</span>}
            </button>
            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 card shadow-lg z-50 max-h-96 overflow-y-auto">
                <div className="px-4 py-3 border-b font-semibold text-sm flex justify-between">
                  Notifications
                  <button className="text-brand-600 text-xs" onClick={async () => { await api.put('/notifications/read-all'); setNotifs(ns => ns.map(n => ({...n, isRead: true}))); setUnread(0); }}>Mark all read</button>
                </div>
                {notifs.length === 0 && <div className="p-4 text-sm text-slate-500">No notifications.</div>}
                {notifs.map(n => (
                  <button key={n.id} onClick={() => { markRead(n.id); if (n.link) { navigate(n.link); setNotifOpen(false); } }}
                    className={`w-full text-left px-4 py-3 border-b border-slate-100 hover:bg-slate-50 ${n.isRead ? 'opacity-60' : ''}`}>
                    <div className="text-sm font-semibold">{n.title}</div>
                    <div className="text-xs text-slate-600">{n.message}</div>
                    <div className="text-[10px] text-slate-400 mt-1">{new Date(n.createdAt).toLocaleString()}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="btn-secondary !px-3 !py-2" onClick={logout}>Logout</button>
        </header>
        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
