import { useState } from 'react';
import { ApiError, loginStaff } from '../api.js';

export default function LoginPage({ onAuthenticated }) {
  const [form, setForm] = useState({ correo: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  async function submit(event) {
    event.preventDefault(); setLoading(true); setError(null);
    try { onAuthenticated(await loginStaff(form)); }
    catch (requestError) {
      setError(requestError instanceof ApiError ? requestError
        : new ApiError(0, 'RED_INDISPONIBLE', 'No se pudo conectar con el servidor.'));
    } finally { setLoading(false); }
  }

  return <main className="login-shell">
    <form className="card login-card" onSubmit={submit}>
      <img className="login-logo" src="/logo.png" alt="" />
      <span className="eyebrow">Acceso del personal</span>
      <h1>Iniciar sesión</h1>
      <p>Use la cuenta asignada por el administrador del establecimiento.</p>
      <label>Correo electrónico<input aria-label="Correo electrónico" type="email" autoComplete="username"
        value={form.correo} onChange={(event) => setForm((current) => ({ ...current, correo: event.target.value }))} required /></label>
      <label>Contraseña<input aria-label="Contraseña" type="password" minLength="10" autoComplete="current-password"
        value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} required /></label>
      {error && <div className="alert alert-error" role="alert">{error.message}</div>}
      <button className="primary-button" disabled={loading}>{loading ? 'Ingresando…' : 'Ingresar al POS'}</button>
    </form>
  </main>;
}
