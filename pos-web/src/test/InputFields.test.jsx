import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import NumericInput from '../components/NumericInput.jsx';
import PhoneInput from '../components/PhoneInput.jsx';
import PasswordInput from '../components/PasswordInput.jsx';
import LoginPage from '../components/LoginPage.jsx';
import ChangePasswordPage from '../components/ChangePasswordPage.jsx';
import { isNumericDraft, isPhoneNumber, numericInputError } from '../input-validation.js';
import { centsFromInput } from '../payment.js';

function NumberForm({ step = '1', min = 1, max = 10, onSubmit = vi.fn() }) {
  const [value, setValue] = useState('');
  return <form onSubmit={(event) => { event.preventDefault(); onSubmit(value); }}>
    <NumericInput aria-label="Valor" value={value} step={step} min={min} max={max} required
      onChange={(event) => setValue(event.target.value)} /><button>Guardar</button>
  </form>;
}

describe('campos según el tipo de dato', () => {
  it('bloquea letras, exponentes, signos y pegados inválidos en cantidades enteras', async () => {
    const user = userEvent.setup();
    render(<NumberForm />);
    const input = screen.getByLabelText('Valor');
    await user.type(input, 'aEe+-');
    expect(input).toHaveValue('');
    for (const value of ['1e3', '-2', '+4', '2.5', 'abc123', '1 2']) {
      await user.paste(value);
      expect(input).toHaveValue('');
      fireEvent.change(input, { target: { value } });
      expect(input).toHaveValue('');
    }
    await user.paste('5');
    expect(input).toHaveValue('5');
    expect(input).toHaveAttribute('inputmode', 'numeric');
  });

  it('acepta punto o coma en importes, con hasta dos decimales, sin convertir texto en dinero', async () => {
    const user = userEvent.setup();
    render(<NumberForm step="0.01" />);
    const input = screen.getByLabelText('Valor');
    await user.click(input);
    await user.paste('2,25');
    expect(input).toHaveValue('2.25');
    expect(centsFromInput(input.value)).toBe(225);
    await user.clear(input);
    await user.paste('1.234');
    expect(input).toHaveValue('');
    expect(centsFromInput('1e3')).toBe(0);
    expect(centsFromInput('12abc')).toBe(0);
    expect(centsFromInput('1.234')).toBe(0);
    expect(centsFromInput('0,01')).toBe(1);
    expect(centsFromInput('10000000.00')).toBe(1000000000);
  });

  it('aplica obligatoriedad, mínimo y máximo antes de enviar el formulario', async () => {
    const user = userEvent.setup();
    const submit = vi.fn();
    render(<NumberForm onSubmit={submit} />);
    const input = screen.getByLabelText('Valor');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(submit).not.toHaveBeenCalled();
    await user.type(input, '11');
    expect(input).toBeInvalid();
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(submit).not.toHaveBeenCalled();
    await user.clear(input);
    await user.type(input, '0');
    expect(input).toBeInvalid();
    await user.clear(input);
    await user.type(input, '7');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(submit).toHaveBeenCalledWith('7');
  });

  it('no acepta decimales incompletos ni separadores repetidos al confirmar', () => {
    expect(isNumericDraft('2.', true)).toBe(true);
    expect(numericInputError('2.', { decimal: true })).not.toBe('');
    expect(isNumericDraft('2.2.2', true)).toBe(false);
    expect(numericInputError('9007199254740993')).not.toBe('');
    expect(numericInputError('0', { decimal: true, min: 0 })).toBe('');
  });

  it('permite teléfonos nacionales e internacionales, no letras', async () => {
    function Phone() {
      const [value, setValue] = useState('');
      return <PhoneInput aria-label="Teléfono" value={value} onChange={(event) => setValue(event.target.value)} />;
    }
    const user = userEvent.setup();
    render(<Phone />);
    const input = screen.getByLabelText('Teléfono');
    await user.type(input, 'abc');
    expect(input).toHaveValue('');
    await user.type(input, '+593 99-123-4567');
    expect(input).toBeValid();
    expect(isPhoneNumber('123')).toBe(false);
    expect(isPhoneNumber('+593 numero')).toBe(false);
    expect(isPhoneNumber('0123456789')).toBe(true);
    expect(isPhoneNumber('(02) 234 5678')).toBe(true);
  });
});

describe('visibilidad de contraseñas', () => {
  it('el ojo del login muestra y oculta sin cambiar la clave ni enviar el formulario', async () => {
    const user = userEvent.setup();
    const authenticated = vi.fn();
    render(<LoginPage onAuthenticated={authenticated} />);
    const input = screen.getByLabelText('Contraseña');
    await user.type(input, 'Clave-2026!');
    expect(input).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: 'Mostrar contraseña' })).toHaveAttribute('type', 'button');
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }));
    expect(input).toHaveAttribute('type', 'text');
    expect(input).toHaveValue('Clave-2026!');
    await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }));
    expect(input).toHaveAttribute('type', 'password');
    expect(input).toHaveAttribute('maxlength', '128');
    expect(authenticated).not.toHaveBeenCalled();
  });

  it('cada contraseña se revela de forma independiente y vuelve a ocultarse al limpiar', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PasswordInput aria-label="Contraseña temporal" value="Temporal-2026!" onChange={() => {}} />);
    await user.click(screen.getByRole('button', { name: 'Mostrar contraseña temporal' }));
    rerender(<PasswordInput aria-label="Contraseña temporal" value="" onChange={() => {}} />);
    expect(screen.getByLabelText('Contraseña temporal')).toHaveAttribute('type', 'password');
  });

  it('incluye ojos independientes para clave actual, nueva y confirmación', async () => {
    const user = userEvent.setup();
    render(<ChangePasswordPage token="jwt" user={{ nombre: 'Cajero' }} onChanged={vi.fn()} onLogout={vi.fn()} />);
    await user.type(screen.getByLabelText('Nueva contraseña'), 'Nueva-2026!');
    await user.click(screen.getByRole('button', { name: 'Mostrar nueva contraseña' }));
    expect(screen.getByLabelText('Nueva contraseña')).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Contraseña actual')).toHaveAttribute('type', 'password');
    expect(screen.getByLabelText('Confirmar contraseña')).toHaveAttribute('type', 'password');
  });
});
