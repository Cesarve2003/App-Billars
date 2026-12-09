export function conversationMessages(messages) {
  return messages.filter((message) => message.estado === 'PUBLICADO').sort((a, b) =>
    Date.parse(a.creado_en) - Date.parse(b.creado_en) || a.id.localeCompare(b.id));
}
