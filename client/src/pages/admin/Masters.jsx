import { useEffect, useState } from 'react';
import api, { apiError } from '../../api';

export default function AdminMasters() {
  const [tab, setTab] = useState('rakes');
  const [rakes, setRakes] = useState([]);
  const [points, setPoints] = useState([]);
  const [teams, setTeams] = useState([]);
  const [form, setForm] = useState({});
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const [r, p, t] = await Promise.all([api.get('/rakes'), api.get('/points'), api.get('/teams')]);
    setRakes(r.data); setPoints(p.data); setTeams(t.data);
  }
  useEffect(() => { load().catch(() => {}); }, []);

  async function addRake(e) {
    e.preventDefault(); setError(''); setMsg('');
    try { await api.post('/rakes', { rakeNumber: form.rakeNumber, description: form.description }); setMsg('Rake added.'); setForm({}); await load(); }
    catch (err) { setError(apiError(err)); }
  }
  async function addPoint(e) {
    e.preventDefault(); setError(''); setMsg('');
    try { await api.post('/points', { pointCode: form.pointCode, description: form.description, teamId: form.teamId || null }); setMsg('Point added.'); setForm({}); await load(); }
    catch (err) { setError(apiError(err)); }
  }
  async function addTeam(e) {
    e.preventDefault(); setError(''); setMsg('');
    try { await api.post('/teams', { name: form.name, code: form.code }); setMsg('Team added.'); setForm({}); await load(); }
    catch (err) { setError(apiError(err)); }
  }
  async function toggleRake(r) {
    await api.put(`/rakes/${r.id}`, { isActive: !r.isActive }); await load();
  }
  async function togglePoint(p) {
    await api.put(`/points/${p.id}`, { isActive: !p.isActive }); await load();
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-ink-900 mb-4">Rakes, Points & Teams</h1>
      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      {msg && <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">{msg}</div>}

      <div className="flex gap-2 mb-4">
        {[['rakes', 'Rakes'], ['points', 'Inspection Points'], ['teams', 'Teams']].map(([k, l]) => (
          <button key={k} className={tab === k ? 'btn-primary' : 'btn-secondary'} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'rakes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={addRake} className="card p-5 h-fit">
            <h3 className="font-bold mb-3">Add Rake</h3>
            <label className="label">Rake Number</label>
            <input className="input mb-3" required value={form.rakeNumber || ''} onChange={e => setForm({ ...form, rakeNumber: e.target.value })} placeholder="RAKE-011" />
            <label className="label">Description</label>
            <input className="input mb-3" value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })} />
            <button className="btn-primary w-full">Add</button>
          </form>
          <div className="card lg:col-span-2 overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="table-th">Rake Number</th><th className="table-th">Description</th><th className="table-th">Active</th><th className="table-th"></th></tr></thead>
              <tbody>{rakes.map(r => (
                <tr key={r.id}><td className="table-td font-medium">{r.rakeNumber}</td><td className="table-td">{r.description || '—'}</td>
                  <td className="table-td">{r.isActive ? 'Yes' : 'No'}</td>
                  <td className="table-td"><button className="text-brand-600 text-sm font-semibold" onClick={() => toggleRake(r)}>{r.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'points' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={addPoint} className="card p-5 h-fit">
            <h3 className="font-bold mb-3">Add Inspection Point</h3>
            <label className="label">Point Code</label>
            <input className="input mb-3" required value={form.pointCode || ''} onChange={e => setForm({ ...form, pointCode: e.target.value })} placeholder="UG-P06" />
            <label className="label">Team (optional — blank = all teams)</label>
            <select className="input mb-3" value={form.teamId || ''} onChange={e => setForm({ ...form, teamId: e.target.value })}>
              <option value="">All teams</option>
              {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <label className="label">Description</label>
            <input className="input mb-3" value={form.description || ''} onChange={e => setForm({ ...form, description: e.target.value })} />
            <button className="btn-primary w-full">Add</button>
          </form>
          <div className="card lg:col-span-2 overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="table-th">Point Code</th><th className="table-th">Team</th><th className="table-th">Description</th><th className="table-th">Active</th><th className="table-th"></th></tr></thead>
              <tbody>{points.map(p => (
                <tr key={p.id}><td className="table-td font-medium">{p.pointCode}</td><td className="table-td">{p.team?.name || 'All'}</td><td className="table-td">{p.description || '—'}</td>
                  <td className="table-td">{p.isActive ? 'Yes' : 'No'}</td>
                  <td className="table-td"><button className="text-brand-600 text-sm font-semibold" onClick={() => togglePoint(p)}>{p.isActive ? 'Deactivate' : 'Activate'}</button></td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'teams' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={addTeam} className="card p-5 h-fit">
            <h3 className="font-bold mb-3">Add Team</h3>
            <label className="label">Team Name</label>
            <input className="input mb-3" required value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="UNDER GEAR" />
            <label className="label">Code</label>
            <input className="input mb-3" required value={form.code || ''} onChange={e => setForm({ ...form, code: e.target.value })} placeholder="UG" />
            <button className="btn-primary w-full">Add</button>
          </form>
          <div className="card lg:col-span-2 overflow-x-auto">
            <table className="w-full">
              <thead><tr><th className="table-th">Name</th><th className="table-th">Code</th><th className="table-th">Users</th><th className="table-th">Sessions</th></tr></thead>
              <tbody>{teams.map(t => (
                <tr key={t.id}><td className="table-td font-medium">{t.name}</td><td className="table-td">{t.code}</td><td className="table-td">{t._count?.users ?? '—'}</td><td className="table-td">{t._count?.sessions ?? '—'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
