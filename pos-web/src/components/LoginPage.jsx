import { useState } from 'react';
import { ApiError, loginStaff } from '../api.js';
import PasswordInput from './PasswordInput.jsx';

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
      <img className="login-logo" src="/logo-full.png" alt="Cue Control · Billiards App" width="486" height="608" />
      <span className="eyebrow">Acceso del personal</span>
      <h1>Iniciar sesión</h1>
      <p>Use la cuenta asignada por el administrador del establecimiento.</p>
      <label>Correo electrónico<input aria-label="Correo electrónico" type="email" inputMode="email" maxLength={254} autoComplete="username" autoCapitalize="none" spellCheck={false}
        value={form.correo} onChange={(event) => setForm((current) => ({ ...current, correo: event.target.value }))} required /></label>
      <label>Contraseña<PasswordInput aria-label="Contraseña" autoComplete="current-password"
        value={form.password} onChange={(event) => setForm((current) => ({ ...current, password: event.target.value }))} required /></label>
      {error && <div className="alert alert-error" role="alert">{error.message}</div>}
      <button className="primary-button" disabled={loading}>{loading ? 'Ingresando…' : 'Ingresar al POS'}</button>
    </form>
  </main>;
}
