import { useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import api from '../api';

const NAV = {
  TECHNICIAN: [
    { to: '/technician', label: 'Dashboard', icon: '📊', end: true },
    { to: '/technician/new', label: 'New Inspection', icon: '📝' },
    { to: '/technician/inspections', label: 'My Inspections', icon: '📋' },
    { to: '/technician/rakes', label: 'Rakes', icon: '🚂' },
  ],
  SUPERVISOR: [
    { to: '/supervisor', label: 'Dashboard', icon: '📊', end: true },
    { to: '/supervisor/inspections', label: 'Inspections', icon: '📋' },
    { to: '/supervisor/reports', label: 'Weekly Reports', icon: '📈' },
    { to: '/supervisor/rakes', label: 'Rakes', icon: '🚂' },
  ],
  ADMIN: [
    { to: '/admin', label: 'Dashboard', icon: '📊', end: true },
    { to: '/admin/users', label: 'Users & Teams', icon: '👥' },
    { to: '/admin/masters', label: 'Rakes & Points', icon: '⚙️' },
    { to: '/admin/recipients', label: 'Report Recipients', icon: '📧' },
    { to: '/admin/reports', label: 'Reports', icon: '📈' },
    { to: '/admin/sync', label: 'Sheet Sync', icon: '🔄' },
    { to: '/admin/audit', label: 'Audit Log', icon: '🕵️' },
    { to: '/admin/rakes', label: 'Rakes', icon: '🚂' },
  ],
};

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState([]);
  const [unread, setUnread] = useState(0);
  const [teamModal, setTeamModal] = useState(false);
  const [teams, setTeams] = useState([]);
  const [selTeamId, setSelTeamId] = useState('');
  const [teamChoice, setTeamChoice] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem('memu_team_join')); } catch { return null; }
  });

  const home = user?.role === 'TECHNICIAN' ? '/technician' : user?.role === 'SUPERVISOR' ? '/supervisor' : '/admin';
  const items = NAV[user?.role] || [];
  const displayTeam = user?.role === 'TECHNICIAN' ? (teamChoice?.name || user?.team?.name) : user?.team?.name;

  useEffect(() => {
    if (user?.role !== 'TECHNICIAN') return;
    const saved = (() => { try { return JSON.parse(sessionStorage.getItem('memu_team_join')); } catch { return null; } })();
    if (saved) { setTeamChoice(saved); return; }
    api.get('/teams').then(r => {
      const active = r.data.filter(t => t.isActive !== false);
      setTeams(active);
      setSelTeamId(user.teamId || user.team?.id || active[0]?.id || '');
      setTeamModal(true);
    }).catch(() => {});
  }, [user]);

  function joinTeam() {
    const t = teams.find(x => x.id === selTeamId);
    if (!t) return;
    const choice = { id: t.id, name: t.name };
    sessionStorage.setItem('memu_team_join', JSON.stringify(choice));
    setTeamChoice(choice);
    setTeamModal(false);
  }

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
          <div className="text-lg font-bold leading-tight">Train Set Depot C.B. Ganj</div>
          <div className="text-xs text-brand-100">MEMU/DEMU Thermal Scanning</div>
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
            <div className="px-5 py-5 border-b border-white/10 font-bold">Train Set Depot C.B. Ganj</div>
            <div className="px-5 pb-2 text-[11px] text-brand-200">MEMU/DEMU Thermal Scanning</div>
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
      <div
        className="flex-1 flex flex-col min-w-0"
        style={{
          backgroundImage: 'linear-gradient(rgba(241,245,249,0.88), rgba(241,245,249,0.94)), url(/images/train-bg.svg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundAttachment: 'fixed',
        }}
      >
        <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3 sticky top-0 z-30">
          <button className="md:hidden btn-secondary !px-3 !py-2" onClick={() => setMenuOpen(true)}>☰</button>
          <div className="flex-1">
            <div className="font-semibold text-ink-900">{user?.name}</div>
            <div className="text-xs text-slate-500">
              {user?.role}{displayTeam ? ` • ${displayTeam}` : ''}
              {user?.role === 'TECHNICIAN' && teamChoice && (
                <button className="ml-2 text-brand-600 font-semibold" onClick={() => { api.get('/teams').then(r => { setTeams(r.data.filter(t => t.isActive !== false)); setSelTeamId(teamChoice.id); setTeamModal(true); }); }}>switch team</button>
              )}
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

      {/* Technician team-join popup */}
      {teamModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="card w-full max-w-md p-6">
            <h2 className="text-xl font-bold text-ink-900 mb-1">Join a Team</h2>
            <p className="text-sm text-slate-500 mb-4">Select which team you will work with for this session. Inspections you create will be recorded under this team.</p>
            <label className="label">Team</label>
            <select className="input mb-4" value={selTeamId} onChange={e => setSelTeamId(e.target.value)}>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <button className="btn-primary w-full" onClick={joinTeam} disabled={!selTeamId}>Join Team</button>
          </div>
        </div>
      )}
    </div>
  );
}
