import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from '../components/LoginPage.jsx';

describe('LoginPage', () => {
  it('presenta el logo completo de Cue Control junto al acceso del personal', () => {
    render(<LoginPage onAuthenticated={vi.fn()} />);
    expect(screen.getByRole('img', { name: 'Cue Control · Billiards App' })).toHaveAttribute('src', '/logo-full.png');
    expect(screen.getByRole('heading', { name: 'Iniciar sesión' })).toBeInTheDocument();
    expect(screen.getByLabelText('Correo electrónico')).toBeRequired();
    expect(screen.getByRole('button', { name: 'Ingresar al POS' })).toBeEnabled();
  });
});
