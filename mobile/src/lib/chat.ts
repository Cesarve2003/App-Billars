import type { ChatMessage } from '../types';

export function chronologicalMessages(messages: ChatMessage[]) {
  return messages.filter((message) => message.estado === 'PUBLICADO').sort((a, b) =>
    Date.parse(a.creado_en) - Date.parse(b.creado_en) || a.id.localeCompare(b.id));
}

export function isNearLatest(contentHeight: number, viewportHeight: number, offset: number) {
  return contentHeight - viewportHeight - offset <= 96;
}
