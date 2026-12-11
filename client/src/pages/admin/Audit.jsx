import { useEffect, useState } from 'react';
import api from '../../api';

export default function AdminAudit() {
  const [data, setData] = useState({ logs: [], total: 0 });
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ entity: '', from: '', to: '' });

  useEffect(() => {
    const qs = new URLSearchParams({ page, limit: 50 });
    Object.entries(filters).forEach(([k, v]) => v && qs.set(k, v));
    api.get(`/audit?${qs}`).then(r => setData(r.data)).catch(() => {});
  }, [page, filters]);

  const pages = Math.ceil(data.total / 50);

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900 mb-4">Audit Log</h1>
      <div className="card p-4 mb-4 flex flex-wrap gap-3">
        <input className="input !w-48" placeholder="Entity (e.g. User)" value={filters.entity} onChange={e => { setFilters({ ...filters, entity: e.target.value }); setPage(1); }} />
        <input className="input !w-40" type="date" value={filters.from} onChange={e => { setFilters({ ...filters, from: e.target.value }); setPage(1); }} />
        <input className="input !w-40" type="date" value={filters.to} onChange={e => { setFilters({ ...filters, to: e.target.value }); setPage(1); }} />
      </div>
      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="table-th">Time</th><th className="table-th">Actor</th><th className="table-th">Action</th><th className="table-th">Entity</th><th className="table-th">Details</th><th className="table-th">IP</th></tr></thead>
          <tbody>
            {data.logs.length === 0 && <tr><td colSpan="6" className="table-td text-center text-slate-500 py-8">No audit entries.</td></tr>}
            {data.logs.map(l => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="table-td text-xs whitespace-nowrap">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="table-td text-sm">{l.actor ? `${l.actor.name} (${l.actor.role})` : 'System'}</td>
                <td className="table-td font-mono text-xs">{l.action}</td>
                <td className="table-td text-xs">{l.entity}{l.entityId ? ` #${l.entityId.slice(0, 8)}` : ''}</td>
                <td className="table-td text-xs text-slate-600 max-w-[280px] truncate">{l.details || '—'}</td>
                <td className="table-td text-xs">{l.ip || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>← Prev</button>
          <span className="self-center text-sm text-slate-600">Page {page} / {pages}</span>
          <button className="btn-secondary" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next →</button>
        </div>
      )}
    </div>
  );
}
