import { useEffect, useState } from 'react';
import api, { apiError } from '../../api';
import { StatusBadge } from '../../components/StatusBadge';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell, Legend } from 'recharts';

const PIE_COLORS = ['#16a34a', '#2563eb', '#d97706', '#dc2626'];

export default function SupervisorReports() {
  const [reports, setReports] = useState([]);
  const [preview, setPreview] = useState(null);
  const [showGen, setShowGen] = useState(false);
  const [form, setForm] = useState({ periodStart: '', periodEnd: '', sendEmail: true });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    const r = await api.get('/reports');
    setReports(r.data);
  }
  useEffect(() => { load().catch(() => {}); }, []);

  async function generate(e) {
    e.preventDefault();
    setBusy(true); setError(''); setMsg('');
    try {
      const res = await api.post('/reports/generate', {
        periodStart: form.periodStart,
        periodEnd: form.periodEnd,
        type: 'CUSTOM',
        sendEmail: form.sendEmail,
      });
      setMsg(`Report ${res.data.reportCode} generated.`);
      setShowGen(false);
      await load();
    } catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  }

  async function sendNow() {
    setBusy(true); setError(''); setMsg('');
    try {
      const res = await api.post('/reports/generate', { type: 'WEEKLY', sendEmail: true });
      setMsg(`Weekly report ${res.data.reportCode} generated and emailed.`);
      await load();
    } catch (err) { setError(apiError(err)); } finally { setBusy(false); }
  }

  async function resend(id) {
    setError(''); setMsg('');
    try {
      const res = await api.post(`/reports/${id}/resend`);
      setMsg(res.data.message);
      await load();
    } catch (err) { setError(apiError(err)); }
  }

  async function loadPreview(report) {
    setPreview(null);
    const r = await api.get(`/reports/${report.id}/download/excel`).catch(() => null);
    // For preview, fetch report data via generate? Instead show summary + charts from activity endpoint
    // Simplest: show report metadata + email status
    setPreview(report);
  }

  const token = localStorage.getItem('memu_token');
  const dlUrl = (id, kind) => `/api/reports/${id}/download/${kind}`;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <h1 className="text-2xl font-bold text-ink-900">Weekly Reports</h1>
        <div className="flex gap-2">
          <button className="btn-primary" onClick={sendNow} disabled={busy}>Send Weekly Report Now</button>
          <button className="btn-secondary" onClick={() => setShowGen(s => !s)}>Generate Custom Report</button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      {msg && <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">{msg}</div>}

      {showGen && (
        <form onSubmit={generate} className="card p-5 mb-5">
          <h3 className="font-bold mb-3">Generate Report (custom period)</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div><label className="label">From</label><input className="input" type="date" required value={form.periodStart} onChange={e => setForm({ ...form, periodStart: e.target.value })} /></div>
            <div><label className="label">To</label><input className="input" type="date" required value={form.periodEnd} onChange={e => setForm({ ...form, periodEnd: e.target.value })} /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.sendEmail} onChange={e => setForm({ ...form, sendEmail: e.target.checked })} /> Email report to recipients</label>
          </div>
          <button className="btn-primary mt-4" disabled={busy}>{busy ? 'Generating…' : 'Generate'}</button>
        </form>
      )}

      <div className="card overflow-x-auto mb-6">
        <table className="w-full">
          <thead><tr>
            <th className="table-th">Report</th><th className="table-th">Type</th><th className="table-th">Period</th><th className="table-th">Sessions</th><th className="table-th">Readings</th><th className="table-th">Status</th><th className="table-th">Generated</th><th className="table-th">Downloads</th><th className="table-th"></th>
          </tr></thead>
          <tbody>
            {reports.length === 0 && <tr><td colSpan="9" className="table-td text-center text-slate-500 py-8">No reports generated yet.</td></tr>}
            {reports.map(r => (
              <tr key={r.id} className="hover:bg-slate-50">
                <td className="table-td font-mono text-xs">{r.reportCode}</td>
                <td className="table-td">{r.reportType}</td>
                <td className="table-td text-xs">{new Date(r.periodStart).toLocaleDateString()} – {new Date(r.periodEnd).toLocaleDateString()}</td>
                <td className="table-td">{r.totalSessions}</td>
                <td className="table-td">{r.totalReadings}</td>
                <td className="table-td"><StatusBadge status={r.status} /></td>
                <td className="table-td text-xs">{new Date(r.generatedAt).toLocaleString()}</td>
                <td className="table-td">
                  <div className="flex gap-2">
                    {r.pdfPath && <a className="text-brand-600 text-xs font-semibold" href={dlUrl(r.id, 'pdf')} onClick={e => { e.preventDefault(); fetch(dlUrl(r.id, 'pdf'), { headers: { Authorization: `Bearer ${token}` } }).then(res => res.blob()).then(b => { const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = `${r.reportCode}.pdf`; a.click(); }); }}>PDF</a>}
                    {r.excelPath && <a className="text-brand-600 text-xs font-semibold" href="#" onClick={e => { e.preventDefault(); fetch(dlUrl(r.id, 'excel'), { headers: { Authorization: `Bearer ${token}` } }).then(res => res.blob()).then(b => { const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = `${r.reportCode}.xlsx`; a.click(); }); }}>Excel</a>}
                  </div>
                </td>
                <td className="table-td">
                  <button className="text-xs text-brand-600 font-semibold" onClick={() => resend(r.id)}>Resend</button>
                  <button className="text-xs text-slate-500 ml-2" onClick={() => loadPreview(r)}>Details</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {preview && (
        <div className="card p-5">
          <div className="flex justify-between items-center mb-3">
            <h3 className="font-bold">{preview.reportCode} — Delivery Log</h3>
            <button className="text-sm text-slate-500" onClick={() => setPreview(null)}>Close</button>
          </div>
          <table className="w-full">
            <thead><tr><th className="table-th">Recipient</th><th className="table-th">Status</th><th className="table-th">Sent At</th><th className="table-th">Retries</th><th className="table-th">Error</th></tr></thead>
            <tbody>
              {(preview.emailLogs || []).length === 0 && <tr><td colSpan="5" className="table-td text-center text-slate-500 py-4">No delivery attempts.</td></tr>}
              {(preview.emailLogs || []).map(l => (
                <tr key={l.id}>
                  <td className="table-td">{l.recipient}</td>
                  <td className="table-td"><StatusBadge status={l.status} /></td>
                  <td className="table-td text-xs">{l.sentAt ? new Date(l.sentAt).toLocaleString() : '—'}</td>
                  <td className="table-td">{l.retryCount}</td>
                  <td className="table-td text-xs text-red-600 max-w-[240px] truncate">{l.errorMessage || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
