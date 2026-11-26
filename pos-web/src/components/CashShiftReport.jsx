import { formatMoney } from '../payment.js';

const formatDate = (value) => value ? new Intl.DateTimeFormat('es-EC', {
  dateStyle: 'short', timeStyle: 'short',
}).format(new Date(value)) : '—';

export default function CashShiftReport({ report, onClose }) {
  if (!report?.resumen) return null;
  const summary = report.resumen;
  return <section className="card cash-report">
    <div className="section-heading">
      <div><span className="eyebrow">Cierre detallado</span><h2>Resultado del turno</h2>
        <p>{report.responsable} · {formatDate(report.abierto_en)} a {formatDate(report.cerrado_en)}</p></div>
      {onClose && <button className="compact-button" type="button" onClick={onClose}>Cerrar detalle</button>}
    </div>

    <div className="cash-report-metrics">
      <ReportMetric label="Ingresos validados" value={summary.ingresos_centavos} accent />
      <ReportMetric label="Egresos" value={summary.egresos_centavos} negative />
      <ReportMetric label="Resultado neto" value={summary.resultado_neto_centavos}
        accent negative={summary.resultado_neto_centavos < 0} />
      <ReportMetric label="Retiros de caja" value={summary.retiros_centavos} />
      <ReportMetric label="Ingresos por tiempo" value={summary.ingresos_tiempo_centavos} />
      <ReportMetric label="Ingresos por productos" value={summary.ingresos_productos_centavos} />
      <ReportMetric label="Fondo inicial" value={report.fondo_inicial_centavos} />
      <ReportMetric label="Efectivo esperado" value={report.efectivo_esperado_centavos} />
      <ReportMetric label="Efectivo contado" value={report.efectivo_contado_centavos} />
      <ReportMetric label="Diferencia del arqueo" value={report.diferencia_centavos} negative={report.diferencia_centavos < 0} />
    </div>
    <p className="cash-report-note">Resultado neto = cobros validados − egresos. El fondo inicial y los retiros no se consideran ingresos ni gastos.</p>
    <p className="cash-report-counts"><strong>{summary.cobros}</strong> cobros validados · <strong>{summary.sesiones_atendidas}</strong> sesiones cobradas</p>
    {report.observacion_cierre && <p className="cash-report-observation"><strong>Observación del cierre:</strong> {report.observacion_cierre}</p>}

    <div className="cash-report-grid">
      <div><h3>Cobros del turno ({summary.cobros})</h3>
        {report.cobros.length ? <div className="history-table-wrap"><table className="history-table"><thead><tr>
          <th>Hora</th><th>Mesa</th><th>Métodos / comprobantes</th><th>Efectivo</th><th>Transferencia</th><th>Tiempo</th><th>Productos</th><th>Total</th>
        </tr></thead><tbody>{report.cobros.map((payment) => <tr key={payment.id}>
          <td>{formatDate(payment.validado_en)}</td><td>Mesa {payment.numero_mesa}</td>
          <td>{payment.comprobantes || payment.metodo}</td><td>{formatMoney(payment.efectivo_centavos)}</td>
          <td>{formatMoney(payment.transferencia_centavos)}</td><td>{formatMoney(payment.tiempo_centavos)}</td>
          <td>{formatMoney(payment.productos_centavos)}</td><td><strong>{formatMoney(payment.monto_centavos)}</strong></td>
        </tr>)}</tbody></table></div> : <p className="muted">No se registraron cobros.</p>}
      </div>

      {report.productos.length > 0 && <div><h3>Productos vendidos</h3><ul className="cash-detail-list">
        {report.productos.map((product) => <li key={product.producto}><span>{product.producto}{product.cantidad > 0 ? ` · ${product.cantidad} unidades` : ''}</span><strong>{formatMoney(product.monto_centavos)}</strong></li>)}
      </ul></div>}

      <div><h3>Egresos y retiros</h3>{report.movimientos.length ? <ul className="cash-detail-list">
        {report.movimientos.map((movement) => <li key={movement.id}><span>{movement.tipo} · {movement.motivo}<small>{formatDate(movement.creado_en)}</small></span><strong>-{formatMoney(movement.monto_centavos)}</strong></li>)}
      </ul> : <p className="muted">No se registraron egresos ni retiros.</p>}</div>
    </div>
  </section>;
}

function ReportMetric({ label, value, accent = false, negative = false }) {
  return <div className={negative ? 'negative' : accent ? 'accent' : ''}>
    <span>{label}</span><strong>{formatMoney(value ?? 0)}</strong>
  </div>;
}
