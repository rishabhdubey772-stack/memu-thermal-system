import { useEffect, useState } from 'react';
import api, { apiError } from '../../api';

export default function AdminRecipients() {
  const [recipients, setRecipients] = useState([]);
  const [form, setForm] = useState({ email: '', name: '' });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() { setRecipients((await api.get('/recipients')).data); }
  useEffect(() => { load().catch(() => {}); }, []);

  async function add(e) {
    e.preventDefault(); setError(''); setMsg('');
    try { await api.post('/recipients', form); setMsg('Recipient added.'); setForm({ email: '', name: '' }); await load(); }
    catch (err) { setError(apiError(err)); }
  }
  async function toggle(r) { await api.put(`/recipients/${r.id}`, { active: !r.active }); await load(); }
  async function remove(r) { if (confirm(`Remove ${r.email}?`)) { await api.delete(`/recipients/${r.id}`); await load(); } }

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-bold text-ink-900 mb-4">Report Recipients</h1>
      <p className="text-sm text-slate-600 mb-4">Weekly inspection reports are emailed to these addresses every Monday at 09:00 IST.</p>
      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      {msg && <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">{msg}</div>}

      <form onSubmit={add} className="card p-5 mb-5 flex flex-col sm:flex-row gap-3 items-end">
        <div className="flex-1"><label className="label">Name</label><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Supervisor name" /></div>
        <div className="flex-1"><label className="label">Email *</label><input className="input" type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} placeholder="name@gmail.com" /></div>
        <button className="btn-primary">Add</button>
      </form>

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="table-th">Name</th><th className="table-th">Email</th><th className="table-th">Active</th><th className="table-th"></th></tr></thead>
          <tbody>
            {recipients.length === 0 && <tr><td colSpan="4" className="table-td text-center text-slate-500 py-6">No recipients configured.</td></tr>}
            {recipients.map(r => (
              <tr key={r.id}>
                <td className="table-td">{r.name || '—'}</td>
                <td className="table-td">{r.email}</td>
                <td className="table-td">{r.active ? 'Yes' : 'No'}</td>
                <td className="table-td flex gap-3">
                  <button className="text-brand-600 text-sm font-semibold" onClick={() => toggle(r)}>{r.active ? 'Disable' : 'Enable'}</button>
                  <button className="text-red-600 text-sm font-semibold" onClick={() => remove(r)}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
