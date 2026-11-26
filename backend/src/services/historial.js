const STAFF_QUERIES = {
  sesiones: `SELECT s.id,s.estado,s.modalidad,s.hora_inicio,s.hora_fin_facturable,s.hora_cierre,
      s.tarifa_hora_centavos,s.tiempo_pagado_centavos,s.tiempo_calculado_ajuste_centavos,
      s.tiempo_aplicado_centavos,s.tiempo_ajuste_diferencia_centavos,s.tiempo_ajuste_motivo,
      s.tiempo_ajustado_en,m.numero AS numero_mesa,m.nombre AS nombre_mesa,
      (SELECT count(*)::int FROM sesion_jugadores j WHERE j.sesion_id=s.id) AS jugadores,
      (SELECT string_agg(j.alias, ', ' ORDER BY j.entrada_en,j.id) FROM sesion_jugadores j
        WHERE j.sesion_id=s.id) AS jugadores_alias,
      (SELECT COALESCE(sum(p.monto_centavos),0) FROM transacciones_pago p
        WHERE p.sesion_id=s.id AND p.estado='VALIDADO') AS total_pagado_centavos
    FROM sesiones_juego s JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id`,
  cobros: `SELECT p.id,p.sesion_id,p.numero_comprobante,p.metodo,p.estado,p.monto_centavos,p.comprobante_img_url,
       p.validado_en,m.numero AS numero_mesa,u.nombre AS cajero,j.alias AS jugador,
       COALESCE((SELECT sum(pm.monto_centavos) FROM pagos_metodos pm
         WHERE pm.pago_id=p.id AND pm.metodo='EFECTIVO'),0) AS efectivo_centavos,
       COALESCE((SELECT sum(pm.monto_centavos) FROM pagos_metodos pm
         WHERE pm.pago_id=p.id AND pm.metodo='TRANSFERENCIA'),0) AS transferencia_centavos,
       (SELECT string_agg(DISTINCT a.jugador_alias,', ' ORDER BY a.jugador_alias)
         FROM pagos_asignaciones a WHERE a.pago_id=p.id) AS jugadores_pago,
       (SELECT string_agg(pm.numero_comprobante,', ' ORDER BY pm.numero_comprobante)
         FROM pagos_metodos pm WHERE pm.pago_id=p.id AND pm.metodo='TRANSFERENCIA') AS comprobantes,
      (SELECT COALESCE(sum(d.monto_centavos),0) FROM pagos_detalle d
        WHERE d.pago_id=p.id AND d.tipo='TIEMPO') AS tiempo_centavos,
      (SELECT COALESCE(sum(d.monto_centavos),0) FROM pagos_detalle d
        WHERE d.pago_id=p.id AND d.tipo='PRODUCTO') AS productos_centavos
    FROM transacciones_pago p
    JOIN sesiones_juego s ON s.id=p.sesion_id AND s.establecimiento_id=p.establecimiento_id
    JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id
    JOIN usuarios u ON u.id=p.cajero_id
    LEFT JOIN sesion_jugadores j ON j.id=p.jugador_id`,
  consumos: `SELECT d.id,d.sesion_id,d.nombre_producto,d.cantidad,d.cantidad_pagada,
      d.precio_unitario_centavos,d.creado_en,m.numero AS numero_mesa,u.nombre AS registrado_por,
      a.tipo AS anulacion_tipo,a.motivo AS anulacion_motivo,a.anulado_en,
      au.nombre AS anulado_por
    FROM detalle_consumos d
    JOIN sesiones_juego s ON s.id=d.sesion_id AND s.establecimiento_id=d.establecimiento_id
    JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id
    JOIN usuarios u ON u.id=d.creado_por
    LEFT JOIN consumo_anulaciones a ON a.consumo_id=d.id
    LEFT JOIN usuarios au ON au.id=a.anulado_por`,
  inventario: `SELECT k.id,k.tipo,k.cantidad,k.saldo_anterior,k.saldo_nuevo,
      k.costo_unitario_centavos,k.costo_total_centavos,k.proveedor,k.observaciones,
      k.fecha_documento,k.creado_en,p.nombre AS producto,u.nombre AS registrado_por
    FROM kardex_movimientos k
    JOIN productos p ON p.id=k.producto_id AND p.establecimiento_id=k.establecimiento_id
    JOIN usuarios u ON u.id=k.creado_por`,
  caja: `SELECT t.id,t.estado,t.fondo_inicial_centavos,t.abierto_en,t.cerrado_en,
      t.efectivo_esperado_centavos,t.efectivo_contado_centavos,t.diferencia_centavos,
      t.observacion_cierre,u.nombre AS responsable,
      (SELECT count(*)::int FROM movimientos_caja m WHERE m.turno_caja_id=t.id) AS movimientos,
      (SELECT COALESCE(sum(m.monto_centavos),0) FROM movimientos_caja m
        WHERE m.turno_caja_id=t.id) AS salidas_centavos,
      (SELECT count(*)::int FROM transacciones_pago p
        WHERE p.turno_caja_id=t.id AND p.estado='VALIDADO') AS cobros,
      (SELECT COALESCE(sum(p.monto_centavos),0) FROM transacciones_pago p
        WHERE p.turno_caja_id=t.id AND p.estado='VALIDADO') AS ingresos_centavos,
      (SELECT COALESCE(sum(m.monto_centavos),0) FROM movimientos_caja m
        WHERE m.turno_caja_id=t.id AND m.tipo='EGRESO') AS egresos_centavos,
      (SELECT COALESCE(sum(m.monto_centavos),0) FROM movimientos_caja m
        WHERE m.turno_caja_id=t.id AND m.tipo='RETIRO') AS retiros_centavos,
      ((SELECT COALESCE(sum(p.monto_centavos),0) FROM transacciones_pago p
          WHERE p.turno_caja_id=t.id AND p.estado='VALIDADO')
        - (SELECT COALESCE(sum(m.monto_centavos),0) FROM movimientos_caja m
          WHERE m.turno_caja_id=t.id AND m.tipo='EGRESO')) AS resultado_neto_centavos
    FROM turnos_caja t JOIN usuarios u ON u.id=t.usuario_id`,
  auditoria: `SELECT a.id,a.accion,a.entidad_id,a.datos,a.creado_en,u.nombre AS responsable
    FROM auditoria a JOIN usuarios u ON u.id=a.usuario_id`,
};

const DATE_COLUMNS = {
  sesiones: 's.hora_inicio', cobros: 'p.validado_en', consumos: 'd.creado_en',
  inventario: 'k.creado_en', caja: 't.abierto_en', auditoria: 'a.creado_en',
};

const TENANT_COLUMNS = {
  sesiones: 's.establecimiento_id', cobros: 'p.establecimiento_id',
  consumos: 'd.establecimiento_id', inventario: 'k.establecimiento_id',
  caja: 't.establecimiento_id', auditoria: 'a.establecimiento_id',
};

const PERSONAL_QUERIES = {
  sesiones: `SELECT s.id,s.estado,s.modalidad,s.hora_inicio,s.hora_fin_facturable,s.hora_cierre,
       s.tiempo_pagado_centavos,s.tiempo_calculado_ajuste_centavos,s.tiempo_aplicado_centavos,
       s.tiempo_ajuste_diferencia_centavos,s.tiempo_ajuste_motivo,m.numero AS numero_mesa,j.alias,
       (SELECT string_agg(sj.alias,', ' ORDER BY sj.entrada_en,sj.id) FROM sesion_jugadores sj
         WHERE sj.sesion_id=s.id) AS jugadores,
       (SELECT COALESCE(sum(dc.cantidad*dc.precio_unitario_centavos),0) FROM detalle_consumos dc
         WHERE dc.sesion_id=s.id AND NOT EXISTS (SELECT 1 FROM consumo_anulaciones ca
           WHERE ca.consumo_id=dc.id)) AS productos_centavos,
       (SELECT COALESCE(sum(tp.monto_centavos),0) FROM transacciones_pago tp
         WHERE tp.sesion_id=s.id AND tp.estado='VALIDADO') AS total_pagado_centavos
     FROM sesion_jugadores j
    JOIN sesiones_juego s ON s.id=j.sesion_id AND s.establecimiento_id=j.establecimiento_id
    JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id`,
  cobros: `SELECT p.id,p.sesion_id,p.metodo,p.estado,p.monto_centavos,p.validado_en,
       m.numero AS numero_mesa,owner.alias,a.id AS asignacion_id,a.jugador_id,a.jugador_alias,
       a.monto_centavos AS asignacion_monto_centavos,pm.id AS metodo_id,
       pm.metodo AS metodo_detalle,pm.monto_centavos AS metodo_monto_centavos,
       pm.numero_comprobante,
       (SELECT COALESCE(sum(d.monto_centavos),0) FROM pagos_detalle d
         WHERE d.pago_id=p.id AND d.tipo='TIEMPO') AS tiempo_centavos,
      (SELECT COALESCE(sum(d.monto_centavos),0) FROM pagos_detalle d
        WHERE d.pago_id=p.id AND d.tipo='PRODUCTO') AS productos_centavos
    FROM transacciones_pago p
     JOIN sesion_jugadores owner ON owner.sesion_id=p.sesion_id
       AND owner.establecimiento_id=p.establecimiento_id
     JOIN pagos_asignaciones a ON a.pago_id=p.id
     JOIN pagos_metodos pm ON pm.asignacion_id=a.id
     JOIN sesiones_juego s ON s.id=p.sesion_id AND s.establecimiento_id=p.establecimiento_id
     JOIN mesas m ON m.id=s.mesa_id AND m.establecimiento_id=s.establecimiento_id`,
  consumos: `SELECT d.id,d.sesion_id,d.nombre_producto,d.cantidad,d.precio_unitario_centavos,
       d.monto_pagado_centavos,d.creado_en
     FROM sesion_jugadores owner
     JOIN detalle_consumos d ON d.sesion_id=owner.sesion_id AND d.establecimiento_id=owner.establecimiento_id
     JOIN sesiones_juego s ON s.id=d.sesion_id AND s.establecimiento_id=d.establecimiento_id`,
};

const PERSONAL_DATE_COLUMNS = { sesiones: 's.hora_inicio', cobros: 'p.validado_en', consumos: 'd.creado_en' };

export async function listStaffHistory(pool, actor, type, query) {
  return paginatedQuery(pool, {
    sql: STAFF_QUERIES[type], tenantColumn: TENANT_COLUMNS[type], dateColumn: DATE_COLUMNS[type],
    tenantId: actor.tenantId, query,
  });
}

export async function listPersonalHistory(pool, actor, type, query) {
  return paginatedQuery(pool, {
    sql: PERSONAL_QUERIES[type], tenantColumn: 's.establecimiento_id',
    dateColumn: PERSONAL_DATE_COLUMNS[type], tenantId: actor.tenantId, userId: actor.userId,
    ownership: `${type === 'sesiones' ? 'j' : 'owner'}.usuario_id=$2`, query,
  });
}

async function paginatedQuery(pool, options) {
  const { sql, tenantColumn, dateColumn, tenantId, userId, ownership, query } = options;
  const conditions = [`${tenantColumn}=$1`];
  const values = [tenantId];
  if (ownership) {
    conditions.push(ownership);
    values.push(userId);
  }
  if (query.desde) {
    values.push(query.desde);
    conditions.push(`${dateColumn} >= $${values.length}::date`);
  }
  if (query.hasta) {
    values.push(query.hasta);
    conditions.push(`${dateColumn} < ($${values.length}::date + INTERVAL '1 day')`);
  }
  values.push(query.limite + 1);
  const limitPosition = values.length;
  values.push(query.offset);
  const { rows } = await pool.query(`${sql}
    WHERE ${conditions.join(' AND ')}
    ORDER BY ${dateColumn} DESC,1 DESC LIMIT $${limitPosition} OFFSET $${values.length}`, values);
  const hasMore = rows.length > query.limite;
  return {
    registros: rows.slice(0, query.limite).map(normalizeRecord),
    paginacion: { limite: query.limite, offset: query.offset, hay_mas: hasMore },
  };
}

function normalizeRecord(record) {
  return Object.fromEntries(Object.entries(record).map(([key, value]) => {
    if (value !== null && (key.endsWith('_centavos') || ['cantidad', 'cantidad_pagada'].includes(key))) {
      return [key, Number(value)];
    }
    return [key, value];
  }));
}
