export function accessValidation(mode: 'login' | 'register' | 'reset', {
  name, email, password,
}: { name: string; email: string; password: string }): string | null {
  const normalizedEmail = email.trim();
  if (!normalizedEmail) return 'Escribe tu correo.';
  const parts = normalizedEmail.split('@');
  const [local = '', domain = ''] = parts;
  if (parts.length !== 2 || normalizedEmail.length > 254 || !/^[a-z0-9_'+.-]+$/i.test(local)
    || local.startsWith('.') || local.endsWith('.') || local.includes('..')
    || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(domain)) {
    return 'Escribe un correo electrónico válido.';
  }
  if (mode !== 'reset' && (password.length < 10 || password.length > 128)) {
    return 'La contraseña debe tener entre 10 y 128 caracteres.';
  }
  if (mode === 'register' && (name.trim().length < 2 || name.trim().length > 120)) {
    return 'Escribe un nombre de entre 2 y 120 caracteres.';
  }
  return null;
}
