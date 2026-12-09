import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AccountView from '../components/AccountView.jsx';
import { account } from './fixtures.js';

describe('AccountView', () => {
  it('presenta mesa, saldo y consumos pendientes del servidor', () => {
    render(<AccountView account={account} />);
    expect(screen.getByRole('img', { name: 'Cue Control · Billiards App' })).toHaveAttribute('src', '/logo-full.png');
    expect(screen.getByText('Pre-factura digital')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mesa 4' })).toBeInTheDocument();
    expect(screen.getByText('OCUPADA')).toBeInTheDocument();
    expect(screen.getByText('Agua')).toBeInTheDocument();
    expect(screen.getByText(/cuenta v3/i)).toBeInTheDocument();
  });

  it('muestra por separado el tiempo real, calculado y ajustado', () => {
    render(<AccountView account={{
      ...account, tiempo_cobrado_centavos: 500, tiempo_ajuste_centavos: -100,
      tiempo_ajuste_motivo: 'Se cobran cincuenta minutos',
    }} />);
    expect(screen.getByText('Tiempo real jugado')).toBeInTheDocument();
    expect(screen.getByText('Tiempo calculado')).toBeInTheDocument();
    expect(screen.getByText('Tiempo a cobrar')).toBeInTheDocument();
    expect(screen.getByText('Diferencia ajustada')).toBeInTheDocument();
    expect(screen.getByText(/se cobran cincuenta minutos/i)).toBeInTheDocument();
  });
});
