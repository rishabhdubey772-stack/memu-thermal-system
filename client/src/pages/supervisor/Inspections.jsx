import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { apiError } from '../../api';
import { useAuth } from '../../AuthContext';
import { StatusBadge } from '../../components/StatusBadge';

const STATUSES = ['', 'DRAFT', 'SUBMITTED', 'CORRECTION_REQUIRED', 'APPROVED', 'REJECTED', 'FINAL_APPROVED', 'LOCKED'];

export default function SupervisorInspections() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'ADMIN';
  const [filters, setFilters] = useState({ status: '', teamId: '', from: '', to: '', search: '' });
  const [teams, setTeams] = useState([]);
  const [technicians, setTechnicians] = useState([]);
  const [data, setData] = useState({ sessions: [], total: 0 });
  const [page, setPage] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { api.get('/teams').then(r => setTeams(r.data)).catch(() => {}); }, []);
  useEffect(() => {
    api.get('/users').then(r => setTechnicians(r.data.filter(u => u.role === 'TECHNICIAN'))).catch(() => {});
  }, []);

  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const qs = new URLSearchParams({ page, limit: 20 });
    Object.entries(filters).forEach(([k, v]) => v && qs.set(k, v));
    api.get(`/inspections?${qs}`).then(r => setData(r.data)).catch(() => {});
  }, [page, filters, refresh]);

  async function deleteSession(s) {
    if (!window.confirm(`Delete inspection ${s.sessionCode} and ALL its data? This cannot be undone.`)) return;
    setError('');
    try {
      await api.delete(`/inspections/${s.id}`);
      setRefresh(x => x + 1);
    } catch (e) { setError(apiError(e)); }
  }

  const pages = Math.ceil(data.total / 20);
  const set = k => e => { setFilters(f => ({ ...f, [k]: e.target.value })); setPage(1); };

  async function downloadExcel() {
    setExporting(true); setError('');
    try {
      const qs = new URLSearchParams();
      Object.entries(filters).forEach(([k, v]) => v && qs.set(k, v));
      const res = await api.get(`/inspections/export?${qs}`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `inspections-${new Date().toISOString().slice(0, 10)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(apiError(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div>
      <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
        <h1 className="text-2xl font-bold text-ink-900">All Inspections</h1>
        <button className="btn-primary" onClick={downloadExcel} disabled={exporting}>
          {exporting ? 'Preparing…' : '⬇ Download Excel'}
        </button>
      </div>
      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}

      <div className="card p-4 mb-4 grid grid-cols-2 md:grid-cols-6 gap-3">
        <input className="input" placeholder="Search…" value={filters.search} onChange={set('search')} />
        <select className="input" value={filters.status} onChange={set('status')}>
          {STATUSES.map(s => <option key={s} value={s}>{s ? s.replace(/_/g, ' ') : 'All statuses'}</option>)}
        </select>
        <select className="input" value={filters.teamId} onChange={set('teamId')}>
          <option value="">All teams</option>
          {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <select className="input" value={filters.technicianId || ''} onChange={set('technicianId')}>
          <option value="">All technicians</option>
          {technicians.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <input className="input" type="date" value={filters.from} onChange={set('from')} title="From date" />
        <input className="input" type="date" value={filters.to} onChange={set('to')} title="To date" />
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr>
            <th className="table-th">Session</th><th className="table-th">Rake</th><th className="table-th">Team</th><th className="table-th">Technician</th><th className="table-th">Date</th><th className="table-th">Points</th><th className="table-th">Status</th><th className="table-th"></th>{isAdmin && <th className="table-th"></th>}
          </tr></thead>
          <tbody>
            {data.sessions.length === 0 && <tr><td colSpan="8" className="table-td text-center text-slate-500 py-8">No inspections found.</td></tr>}
            {data.sessions.map(s => (
              <tr key={s.id} className="hover:bg-slate-50">
                <td className="table-td font-medium">{s.sessionCode}</td>
                <td className="table-td">{s.rake.rakeNumber}</td>
                <td className="table-td">{s.team.name}</td>
                <td className="table-td">{s.technician.name}</td>
                <td className="table-td">{new Date(s.inspectionDate).toLocaleDateString()}</td>
                <td className="table-td">{s._count.readings}</td>
                <td className="table-td"><StatusBadge status={s.status} /></td>
                <td className="table-td"><Link className="text-brand-600 font-semibold text-sm" to={`/supervisor/inspections/${s.id}`}>Review</Link></td>
                {isAdmin && (
                  <td className="table-td">
                    <button className="text-red-600 font-semibold text-sm hover:underline" onClick={() => deleteSession(s)}>Delete</button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
          <span className="self-center text-sm text-slate-600">Page {page} / {pages} ({data.total} total)</span>
          <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next →</button>
        </div>
      )}
    </div>
  );
}
