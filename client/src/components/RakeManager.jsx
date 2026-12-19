import { useEffect, useState } from 'react';
import api, { apiError } from '../api';
import { useAuth } from '../AuthContext';

export default function RakeManager() {
  const { user } = useAuth();
  const canManage = user?.role === 'ADMIN';
  const [rakes, setRakes] = useState([]);
  const [form, setForm] = useState({});
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const r = await api.get('/rakes');
    setRakes(r.data);
  }
  useEffect(() => { load().catch(() => {}); }, []);

  function resetForm() { setForm({}); setEditing(null); }
  function startEdit(r) { setEditing(r.id); setForm({ rakeNumber: r.rakeNumber, description: r.description || '', remarks: r.remarks || '' }); setError(''); setMsg(''); }

  async function submit(e) {
    e.preventDefault(); setError(''); setMsg('');
    try {
      if (editing) {
        await api.put(`/rakes/${editing}`, { rakeNumber: form.rakeNumber, description: form.description, remarks: form.remarks });
        setMsg('Rake updated.');
      } else {
        await api.post('/rakes', { rakeNumber: form.rakeNumber, description: form.description, remarks: form.remarks });
        setMsg('Rake added.');
      }
      resetForm(); await load();
    } catch (err) { setError(apiError(err)); }
  }

  async function toggleActive(r) {
    await api.put(`/rakes/${r.id}`, { isActive: !r.isActive }); await load();
  }

  async function remove(r) {
    if (!window.confirm(`Delete rake ${r.rakeNumber}? This cannot be undone.`)) return;
    setError(''); setMsg('');
    try { await api.delete(`/rakes/${r.id}`); setMsg('Rake deleted.'); await load(); }
    catch (err) { setError(apiError(err)); }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {canManage && (
      <form onSubmit={submit} className="card p-5 h-fit">
        <h3 className="font-bold mb-3">{editing ? 'Edit Rake' : 'Add Rake'}</h3>
        {error && <div className="mb-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}
        {msg && <div className="mb-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-3 py-2">{msg}</div>}
        <label className="label">Rake Number *</label>
        <input className="input mb-3" required value={form.rakeNumber || ''} onChange={e => setForm({ ...form, rakeNumber: e.target.value })} placeholder="RAKE-011" />
        <label className="label">Description</label>
        <input className="input mb-3" value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })} />
        <label className="label">Remarks (no word limit)</label>
        <textarea className="input mb-3 min-h-[100px]" value={form.remarks || ''} onChange={e => setForm({ ...form, remarks: e.target.value })} placeholder="Any notes about this rake…" />
        <div className="flex gap-2">
          <button className="btn-primary flex-1">{editing ? 'Save Changes' : 'Add'}</button>
          {editing && <button type="button" className="btn-secondary" onClick={resetForm}>Cancel</button>}
        </div>
      </form>
      )}
      <div className={`${canManage ? 'lg:col-span-2' : 'lg:col-span-3'} card overflow-x-auto`}>
        <table className="w-full">
          <thead><tr><th className="table-th">Rake Number</th><th className="table-th">Description</th><th className="table-th">Remarks</th><th className="table-th">Active</th>{canManage && <th className="table-th"></th>}</tr></thead>
          <tbody>{rakes.map(r => (
            <tr key={r.id}>
              <td className="table-td font-medium">{r.rakeNumber}</td>
              <td className="table-td">{r.description || '—'}</td>
              <td className="table-td text-xs text-slate-600 max-w-[220px]">
                {r.remarks ? <span className="whitespace-pre-wrap">{r.remarks.length > 120 ? r.remarks.slice(0, 120) + '…' : r.remarks}</span> : '—'}
              </td>
              <td className="table-td">{r.isActive ? 'Yes' : 'No'}</td>
              {canManage && (
              <td className="table-td whitespace-nowrap">
                <button className="text-brand-600 text-sm font-semibold mr-3" onClick={() => startEdit(r)}>Edit</button>
                <button className="text-slate-500 text-sm font-semibold mr-3" onClick={() => toggleActive(r)}>{r.isActive ? 'Deactivate' : 'Activate'}</button>
                <button className="text-red-600 text-sm font-semibold" onClick={() => remove(r)}>Delete</button>
              </td>
              )}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
