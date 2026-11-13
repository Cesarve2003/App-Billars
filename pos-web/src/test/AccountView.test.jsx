import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import AccountView from '../components/AccountView.jsx';
import { account } from './fixtures.js';

describe('AccountView', () => {
  it('presenta mesa, saldo y consumos pendientes del servidor', () => {
    render(<AccountView account={account} />);
    expect(screen.getByRole('heading', { name: 'Mesa 4' })).toBeInTheDocument();
    expect(screen.getByText('OCUPADA')).toBeInTheDocument();
    expect(screen.getByText('Agua')).toBeInTheDocument();
    expect(screen.getByText(/cuenta v3/i)).toBeInTheDocument();
  });
});
