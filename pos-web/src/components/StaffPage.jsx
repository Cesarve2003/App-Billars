import { useEffect, useState } from 'react';
import {
  ApiError, createStaffUser, getStaffUsers, resetStaffUserPassword, updateStaffUser,
} from '../api.js';
import PasswordInput from './PasswordInput.jsx';

export default function StaffPage({ token }) {
  const [staff, setStaff] = useState([]);
  const [form, setForm] = useState({ nombre: '', correo: '', password_temporal: '' });
  const [reset, setReset] = useState(null);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState('');
  async function load() {
    try { setStaff(await getStaffUsers(token)); setError(null); }
    catch (requestError) { setError(normalize(requestError)); }
  }
  useEffect(() => { load(); }, [token]); // eslint-disable-line react-hooks/exhaustive-deps
  async function create(event) {
    event.preventDefault(); setError(null); setMessage('');
    try {
      await createStaffUser(token, form); setForm({ nombre: '', correo: '', password_temporal: '' });
      setMessage('Cajero creado. Debe cambiar su contraseña temporal al ingresar.'); await load();
    } catch (requestError) { setError(normalize(requestError)); }
  }
  async function toggle(user) {
    try { await updateStaffUser(token, user.id, { activo: !user.activo }); setMessage(user.activo ? 'Cajero desactivado.' : 'Cajero activado.'); await load(); }
    catch (requestError) { setError(normalize(requestError)); }
  }
  async function submitReset(event) {
    event.preventDefault();
    try { await resetStaffUserPassword(token, reset.id, { password_temporal: reset.password }); setMessage('Contraseña temporal restablecida; las sesiones anteriores fueron revocadas.'); setReset(null); await load(); }
    catch (requestError) { setError(normalize(requestError)); }
  }
  return <div className="staff-page">
    {error && <div className="alert alert-error page-alert" role="alert">{error.message}</div>}
    {message && <div className="alert alert-success page-alert" role="status">{message}</div>}
    <form className="card operation-panel" onSubmit={create}>
      <span className="eyebrow">Solo ADMIN</span><h2>Crear cuenta de cajero</h2>
      <div className="form-grid">
        <label>Nombre<input minLength={2} maxLength={120} autoComplete="name" value={form.nombre} onChange={(event) => setForm((current) => ({ ...current, nombre: event.target.value }))} required /></label>
        <label>Correo<input type="email" inputMode="email" maxLength={254} autoComplete="email" autoCapitalize="none" spellCheck={false} value={form.correo} onChange={(event) => setForm((current) => ({ ...current, correo: event.target.value }))} required /></label>
        <label className="wide">Contraseña temporal<PasswordInput aria-label="Contraseña temporal" value={form.password_temporal} onChange={(event) => setForm((current) => ({ ...current, password_temporal: event.target.value }))} required /></label>
      </div><button className="primary-button">Crear cajero</button>
    </form>
    <section className="card operation-panel"><div className="section-heading"><div><span className="eyebrow">Accesos</span><h2>Personal del establecimiento</h2></div></div>
      <div className="staff-list">{staff.map((user) => <article key={user.id} className="staff-row">
        <div><strong>{user.nombre}</strong><small>{user.correo} · {user.rol}</small></div>
        <span className={`status ${user.activo ? 'status-live' : ''}`}>{user.activo ? 'ACTIVO' : 'INACTIVO'}</span>
        {user.rol === 'CAJERO' && <><button className="compact-button" type="button" onClick={() => toggle(user)}>{user.activo ? 'Desactivar' : 'Activar'}</button>
          <button className="compact-button" type="button" onClick={() => setReset({ id: user.id, nombre: user.nombre, password: '' })}>Restablecer clave</button></>}
      </article>)}</div>
    </section>
    {reset && <form className="card operation-panel" onSubmit={submitReset}><h2>Restablecer clave de {reset.nombre}</h2>
      <label>Nueva contraseña temporal<PasswordInput aria-label="Nueva contraseña temporal" value={reset.password} onChange={(event) => setReset((current) => ({ ...current, password: event.target.value }))} required /></label>
      <button className="primary-button">Guardar y revocar sesiones</button></form>}
  </div>;
}
function normalize(error) { return error instanceof ApiError ? error : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo completar la operación.'); }
