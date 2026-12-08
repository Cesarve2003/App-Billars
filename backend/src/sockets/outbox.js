export async function dispatchOutboxOnce(pool, io, batchSize = 50) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT id, establecimiento_id, evento, payload
      FROM eventos_pendientes
      WHERE enviado_en IS NULL
      ORDER BY creado_en, id
      LIMIT $1 FOR UPDATE SKIP LOCKED
    `, [batchSize]);
    for (const row of rows) {
      const payload = typeof row.payload === 'string' ? JSON.parse(row.payload) : row.payload;
      let target = io.to(`establecimiento:${row.establecimiento_id}`);
      if (['cuenta:actualizada', 'mesas:actualizadas', 'sesion:alerta-dos-minutos'].includes(row.evento)
        && payload.sesion_id) {
        target = target.to(`sesion:${payload.sesion_id}`);
      }
      for (const userId of payload.destinatarios_usuario_ids ?? []) {
        target = target.to(`usuario:${userId}`);
      }
      target.emit(row.evento, payload);
      await client.query('UPDATE eventos_pendientes SET enviado_en=NOW() WHERE id=$1', [row.id]);
    }
    await client.query('COMMIT');
    return rows.length;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Sin conexión para revertir. */ }
    throw error;
  } finally {
    client.release();
  }
}

export function startOutboxDispatcher(pool, io, intervalMs = 500) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await dispatchOutboxOnce(pool, io); } catch (error) {
      console.error('No se pudo despachar el outbox:', error.message);
    } finally { running = false; }
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
