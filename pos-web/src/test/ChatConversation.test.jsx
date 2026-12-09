import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import ChatConversation from '../components/ChatConversation.jsx';

const message = { id: 'message-1', contenido: 'Primer mensaje', estado: 'PUBLICADO', fijado: false,
  creado_en: '2026-12-08T12:00:00Z', autor: { nombre: 'Ana', foto_url: null } };

describe('conversación en vivo del POS', () => {
  it('muestra mensajes publicados en orden y mantiene los retirados fuera de la conversación', () => {
    render(<ChatConversation loading={false} connected messages={[
      { ...message, id: 'message-2', contenido: 'Mensaje reciente', creado_en: '2026-12-08T12:02:00Z', fijado: true },
      message, { ...message, id: 'removed', estado: 'RETIRADO', contenido: 'Contenido retirado' },
    ]} />);
    const messages = screen.getByRole('log', { name: 'Mensajes del chat global' }).querySelectorAll('article');
    expect(messages[0]).toHaveTextContent('Primer mensaje');
    expect(messages[1]).toHaveTextContent('Mensaje reciente');
    expect(screen.queryByText('Contenido retirado')).not.toBeInTheDocument();
    expect(screen.getByText('EN VIVO')).toBeInTheDocument();
    expect(screen.getByText(/Solo lectura desde el POS/)).toBeInTheDocument();
  });

  it('respeta la lectura de mensajes anteriores y permite regresar al final', () => {
    const { rerender } = render(<ChatConversation loading={false} connected messages={[message]} />);
    const viewport = screen.getByRole('log');
    Object.defineProperties(viewport, { scrollHeight: { configurable: true, value: 1200 }, clientHeight: { value: 300 } });
    viewport.scrollTop = 0;
    fireEvent.scroll(viewport);
    rerender(<ChatConversation loading={false} connected messages={[message, { ...message, id: 'new', contenido: 'Nuevo' }]} />);
    expect(viewport.scrollTop).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: /Ir al último mensaje/ }));
    expect(viewport.scrollTop).toBe(1200);
  });

  it('envía desde la barra fija y limpia el texto solo tras la confirmación', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<ChatConversation messages={[]} loading={false} connected onSend={onSend} />);
    const input = screen.getByRole('textbox', { name: 'Mensaje al chat global' });
    expect(screen.getByRole('button', { name: 'Enviar', exact: true })).toBeDisabled();
    await user.type(input, '  Hola jugadores  ');
    await user.click(screen.getByRole('button', { name: 'Enviar', exact: true }));
    expect(onSend).toHaveBeenCalledWith('Hola jugadores');
    await waitFor(() => expect(input).toHaveValue(''));
  });

  it('conserva el borrador y muestra el error si falla el envío', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockRejectedValue(new Error('Espere un momento antes de enviar más mensajes.'));
    render(<ChatConversation messages={[]} loading={false} connected onSend={onSend} />);
    const input = screen.getByRole('textbox', { name: 'Mensaje al chat global' });
    await user.type(input, 'Mensaje pendiente');
    await user.click(screen.getByRole('button', { name: 'Enviar', exact: true }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Espere un momento');
    expect(input).toHaveValue('Mensaje pendiente');
    expect(screen.getByRole('button', { name: 'Enviar', exact: true })).toBeEnabled();
  });

  it('Shift + Enter agrega una línea y Enter envía', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(<ChatConversation messages={[]} loading={false} connected onSend={onSend} />);
    await user.type(screen.getByRole('textbox', { name: 'Mensaje al chat global' }), 'Primera');
    await user.keyboard('{Shift>}{Enter}{/Shift}Segunda');
    expect(onSend).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onSend).toHaveBeenCalledWith('Primera\nSegunda');
  });

  it('evita envíos duplicados y no borra lo que se escribió mientras esperaba', async () => {
    const user = userEvent.setup();
    let finish;
    const onSend = vi.fn(() => new Promise((resolve) => { finish = resolve; }));
    render(<ChatConversation messages={[]} loading={false} connected onSend={onSend} />);
    const input = screen.getByRole('textbox', { name: 'Mensaje al chat global' });
    await user.type(input, 'Hola');
    await user.keyboard('{Enter}{Enter}');
    expect(onSend).toHaveBeenCalledTimes(1);
    await user.type(input, ' de nuevo');
    await act(async () => { finish(); });
    expect(input).toHaveValue('Hola de nuevo');
  });
});
