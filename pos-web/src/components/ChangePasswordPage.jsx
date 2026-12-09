import { useState } from 'react';
import { ApiError, changeOwnPassword } from '../api.js';
import PasswordInput from './PasswordInput.jsx';

export default function ChangePasswordPage({ token, user, onChanged, onLogout }) {
  const [form, setForm] = useState({ password_actual: '', password_nuevo: '', confirmar: '' });
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  async function submit(event) {
    event.preventDefault();
    if (form.password_nuevo !== form.confirmar) { setError(new ApiError(400, 'PASSWORD_NO_COINCIDE', 'Las contraseñas nuevas no coinciden.')); return; }
    setLoading(true); setError(null);
    try { onChanged(await changeOwnPassword(token, {
      password_actual: form.password_actual, password_nuevo: form.password_nuevo,
    })); }
    catch (requestError) { setError(requestError instanceof ApiError ? requestError : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo cambiar la contraseña.')); }
    finally { setLoading(false); }
  }
  return <main className="login-shell"><form className="card login-card" onSubmit={submit}>
    <span className="eyebrow">Primer acceso</span><h1>Cambie su contraseña</h1>
    <p>{user.nombre}, debe reemplazar la contraseña temporal antes de operar el POS.</p>
    <label>Contraseña actual<PasswordInput aria-label="Contraseña actual" autoComplete="current-password" value={form.password_actual} onChange={(event) => setForm((current) => ({ ...current, password_actual: event.target.value }))} required /></label>
    <label>Nueva contraseña<PasswordInput aria-label="Nueva contraseña" value={form.password_nuevo} onChange={(event) => setForm((current) => ({ ...current, password_nuevo: event.target.value }))} required /></label>
    <label>Confirmar contraseña<PasswordInput aria-label="Confirmar contraseña" value={form.confirmar} onChange={(event) => setForm((current) => ({ ...current, confirmar: event.target.value }))} required /></label>
    {error && <div className="alert alert-error" role="alert">{error.message}</div>}
    <button className="primary-button" disabled={loading}>{loading ? 'Guardando…' : 'Cambiar contraseña'}</button>
    <button className="link-button" type="button" onClick={onLogout}>Cerrar sesión</button>
  </form></main>;
}
