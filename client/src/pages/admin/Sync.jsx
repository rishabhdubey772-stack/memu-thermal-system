import { useEffect, useState } from 'react';
import api from '../../api';
import { StatusBadge } from '../../components/StatusBadge';

export default function AdminSync() {
  const [status, setStatus] = useState(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() { setStatus((await api.get('/sync/status')).data); }
  useEffect(() => { load().catch(() => {}); }, []);

  async function retry() {
    setBusy(true); setMsg('');
    try {
      const r = await api.post('/sync/retry-failed');
      setMsg(`Retry complete: ${r.data.synced} synced, ${r.data.stillFailed} still failing.`);
      await load();
    } catch (e) { setMsg(e?.response?.data?.message || 'Sync failed.'); }
    finally { setBusy(false); }
  }

  if (!status) return <div className="text-slate-500">Loading…</div>;

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900 mb-4">Google Sheets Synchronization</h1>
      {msg && <div className="mb-4 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 text-sm px-4 py-3">{msg}</div>}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        {[['Pending', status.pending], ['Synced', status.synced], ['Failed', status.failed]].map(([l, v]) => (
          <div key={l} className="card p-4"><div className="text-2xl font-bold text-brand-700">{v}</div><div className="text-xs font-semibold text-slate-600">{l}</div></div>
        ))}
      </div>

      <div className="card p-5 mb-5">
        <h3 className="font-bold mb-2">Google API Configuration</h3>
        <pre className="text-xs bg-slate-50 rounded-lg p-3 overflow-x-auto">{JSON.stringify(status.googleAuth, null, 2)}</pre>
        <p className="text-sm text-slate-600 mt-2">If credentials are not configured, the database still works — sync attempts are logged as failed and retried automatically every 15 minutes.</p>
        <div className="flex flex-wrap gap-2 mt-3">
          <button className="btn-primary" onClick={retry} disabled={busy}>{busy ? 'Retrying…' : 'Retry Failed Syncs Now'}</button>
          {status.sheetUrl && (
            <a className="btn-secondary inline-flex items-center" href={status.sheetUrl} target="_blank" rel="noreferrer">
              📊 Open Google Sheet (all entries)
            </a>
          )}
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="table-th">Time</th><th className="table-th">Reading</th><th className="table-th">Status</th><th className="table-th">Attempts</th><th className="table-th">Message</th></tr></thead>
          <tbody>
            {status.recent.length === 0 && <tr><td colSpan="5" className="table-td text-center text-slate-500 py-6">No sync activity yet.</td></tr>}
            {status.recent.map(l => (
              <tr key={l.id}>
                <td className="table-td text-xs">{new Date(l.createdAt).toLocaleString()}</td>
                <td className="table-td font-mono text-xs">{l.readingId ? l.readingId.slice(0, 8) : '—'}</td>
                <td className="table-td"><StatusBadge status={l.status} /></td>
                <td className="table-td">{l.attempts}</td>
                <td className="table-td text-xs text-slate-600 max-w-[300px] truncate">{l.message || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
