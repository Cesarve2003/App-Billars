import { useEffect, useState } from 'react';

export default function PasswordInput({ value, 'aria-label': label = 'Contraseña', autoComplete = 'new-password', ...props }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => { if (!value) setVisible(false); }, [value]);
  const action = `${visible ? 'Ocultar' : 'Mostrar'} ${label.toLocaleLowerCase('es')}`;
  return <span className="password-input">
    <input {...props} aria-label={label} value={value} type={visible ? 'text' : 'password'}
      minLength={10} maxLength={128} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} />
    <button type="button" className="password-toggle" aria-label={action} title={action}
      aria-pressed={visible} onClick={() => setVisible((current) => !current)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />{visible && <path d="m3 3 18 18" />}
      </svg>
    </button>
  </span>;
}
