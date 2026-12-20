import { useEffect, useState } from 'react';
import api, { apiError } from '../../api';

const ROLES = ['TECHNICIAN', 'SUPERVISOR', 'ADMIN'];

export default function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'TECHNICIAN', isActive: true });
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');

  async function load() {
    const u = await api.get('/users');
    setUsers(u.data);
  }
  useEffect(() => { load().catch(() => {}); }, []);

  function openCreate() {
    setEditing(null);
    setForm({ name: '', email: '', password: '', role: 'TECHNICIAN', isActive: true });
    setShowForm(true); setError('');
  }
  function openEdit(u) {
    setEditing(u.id);
    setForm({ name: u.name, email: u.email, password: '', role: u.role, isActive: u.isActive });
    setShowForm(true); setError('');
  }

  async function save(e) {
    e.preventDefault();
    setError(''); setMsg('');
    try {
      if (editing) {
        const payload = { name: form.name, email: form.email, role: form.role, isActive: form.isActive };
        if (form.password) payload.password = form.password;
        await api.put(`/users/${editing}`, payload);
        setMsg('User updated.');
      } else {
        await api.post('/users', form);
        setMsg('User created.');
      }
      setShowForm(false);
      await load();
    } catch (err) { setError(apiError(err)); }
  }

  async function remove(u) {
    if (!window.confirm(`Delete user "${u.name}" (${u.email})? This cannot be undone.`)) return;
    setError(''); setMsg('');
    try { await api.delete(`/users/${u.id}`); setMsg('User deleted.'); await load(); }
    catch (err) { setError(apiError(err)); }
  }

  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold text-ink-900">Users & Teams</h1>
        <button className="btn-primary" onClick={openCreate}>+ New User</button>
      </div>
      {error && <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>}
      {msg && <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm px-4 py-3">{msg}</div>}

      {showForm && (
        <form onSubmit={save} className="card p-5 mb-5">
          <h3 className="font-bold mb-3">{editing ? 'Edit User' : 'Create User'}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><label className="label">Name</label><input className="input" required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="label">Email</label><input className="input" type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></div>
            <div><label className="label">Password {editing && '(blank = keep)'}</label><input className="input" type="password" required={!editing} value={form.password} onChange={e => setForm({ ...form, password: e.target.value })} /></div>
            <div><label className="label">Role</label>
              <select className="input" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}>
                {ROLES.map(r => <option key={r}>{r}</option>)}
              </select>
            </div>
            {editing && (
              <label className="flex items-center gap-2 text-sm self-end pb-2">
                <input type="checkbox" checked={form.isActive} onChange={e => setForm({ ...form, isActive: e.target.checked })} /> Active
              </label>
            )}
          </div>
          <div className="flex gap-2 mt-4">
            <button className="btn-primary" type="submit">{editing ? 'Save' : 'Create'}</button>
            <button className="btn-secondary" type="button" onClick={() => setShowForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="card overflow-x-auto">
        <table className="w-full">
          <thead><tr><th className="table-th">Name</th><th className="table-th">Email</th><th className="table-th">Role</th><th className="table-th">Active</th><th className="table-th"></th></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id} className="hover:bg-slate-50">
                <td className="table-td font-medium">{u.name}</td>
                <td className="table-td">{u.email}</td>
                <td className="table-td"><span className="badge bg-brand-100 text-brand-700">{u.role}</span></td>
                <td className="table-td">{u.isActive ? 'Yes' : 'No'}</td>
                <td className="table-td whitespace-nowrap">
                  <button className="text-brand-600 text-sm font-semibold mr-3" onClick={() => openEdit(u)}>Edit</button>
                  <button className="text-red-600 text-sm font-semibold" onClick={() => remove(u)}>Delete</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
