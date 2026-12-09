import { formatDuration, formatMoney } from '../payment.js';

export default function AccountView({ account }) {
  const duration = formatDuration(account.segundos_facturables);
  const calculatedTime = account.tiempo_calculado_centavos ?? account.tiempo_cobrado_centavos
    ?? account.tiempo_saldo_centavos + account.tiempo_pagado_centavos;
  const chargedTime = account.tiempo_cobrado_centavos ?? calculatedTime;
  const difference = account.tiempo_ajuste_centavos ?? chargedTime - calculatedTime;
  return (
    <section className="card account-card" aria-labelledby="account-title">
      <header className="account-brand">
        <img src="/logo-full.png" alt="Cue Control · Billiards App" width="486" height="608" />
        <span className="eyebrow">Pre-factura digital</span>
      </header>
      <div className="section-heading">
        <div>
          <span className="eyebrow">Cuenta activa</span>
          <h2 id="account-title">Mesa {account.numero_mesa}</h2>
        </div>
        <span className={`status ${account.estado_mesa === 'OCUPADA' ? 'status-live' : ''}`}>
          {account.estado_mesa}
        </span>
      </div>

      <dl className="metrics">
        <div><dt>Saldo pendiente</dt><dd>{formatMoney(account.saldo_centavos)}</dd></div>
        <div><dt>Tiempo real jugado</dt><dd>{duration}</dd></div>
        <div><dt>Tiempo calculado</dt><dd>{formatMoney(calculatedTime)}</dd></div>
        <div><dt>Tiempo a cobrar</dt><dd>{formatMoney(chargedTime)}</dd></div>
        {difference !== 0 && <div><dt>Diferencia ajustada</dt><dd>{formatMoney(difference)}</dd></div>}
        <div><dt>Saldo de tiempo</dt><dd>{formatMoney(account.tiempo_saldo_centavos)}</dd></div>
        <div><dt>Tarifa por hora</dt><dd>{formatMoney(account.tarifa_hora_centavos)}</dd></div>
      </dl>

      {account.tiempo_ajuste_motivo && (
        <p className="adjustment-note"><strong>Motivo del ajuste:</strong> {account.tiempo_ajuste_motivo}</p>
      )}

      <div className="items-summary">
        <h3>Consumos pendientes</h3>
        {account.consumos.some((item) => item.pendiente > 0) ? (
          <ul>
            {account.consumos.filter((item) => item.pendiente > 0).map((item) => (
              <li key={item.id}>
                <span>{item.nombre} <small>× {item.pendiente}</small></span>
                <strong>{formatMoney(item.saldo_centavos)}</strong>
              </li>
            ))}
          </ul>
        ) : <p className="muted">No hay productos pendientes.</p>}
      </div>
      <p className="snapshot-note">Cuenta v{account.version} · corte del servidor: {new Date(account.hora_servidor).toLocaleString('es-EC')}</p>
    </section>
  );
}
