import { useEffect, useRef, useState } from 'react';
import { BellIcon, CheckIcon, CloseIcon, NotificationIcon } from './icons.jsx';
import { contarNoLeidas, etiquetaMomento } from '../notifications.js';

export default function NotificationCenter({ notificaciones, onMarcarTodas, onMarcarLeida }) {
  const [abierto, setAbierto] = useState(false);
  const contenedor = useRef(null);
  const noLeidas = contarNoLeidas(notificaciones);

  useEffect(() => {
    if (!abierto) return undefined;
    function cerrar(event) {
      if (event.type === 'keydown') {
        if (event.key === 'Escape') setAbierto(false);
        return;
      }
      if (contenedor.current?.contains(event.target)) return;
      setAbierto(false);
    }
    document.addEventListener('pointerdown', cerrar);
    document.addEventListener('keydown', cerrar);
    return () => {
      document.removeEventListener('pointerdown', cerrar);
      document.removeEventListener('keydown', cerrar);
    };
  }, [abierto]);

  return (
    <div className="notification-center" ref={contenedor}>
      <button
        className={`bell-button${noLeidas ? ' has-unread' : ''}`}
        type="button"
        onClick={() => setAbierto((current) => !current)}
        aria-label={noLeidas ? `Notificaciones, ${noLeidas} sin leer` : 'Notificaciones'}
        aria-expanded={abierto}
        aria-haspopup="dialog"
      >
        <BellIcon />
        {noLeidas > 0 && <span className="bell-badge" aria-hidden="true">{noLeidas > 99 ? '99+' : noLeidas}</span>}
      </button>

      {abierto && (
        <section className="notification-panel" role="dialog" aria-label="Centro de notificaciones">
          <header className="notification-panel-head">
            <img className="notification-panel-logo" src="/logo.png" alt="" />
            <div>
              <strong>Notificaciones</strong>
              <small>{noLeidas ? `${noLeidas} sin leer` : 'Todo al día'}</small>
            </div>
            <button className="notification-panel-close" type="button" onClick={() => setAbierto(false)} aria-label="Cerrar notificaciones">
              <CloseIcon size={16} />
            </button>
          </header>

          <div className="notification-panel-actions">
            <button className="mark-all-button" type="button" onClick={onMarcarTodas} disabled={!noLeidas}>
              <CheckIcon size={15} />
              Marcar todas como leídas
            </button>
          </div>

          {notificaciones.length ? (
            <ul className="notification-list">
              {notificaciones.map((notificacion) => (
                <li key={notificacion.id}>
                  <button
                    className={`notification-item${notificacion.leida ? '' : ' is-unread'}`}
                    type="button"
                    onClick={() => onMarcarLeida(notificacion.id)}
                  >
                    <span className="notification-item-icon" data-tono={notificacion.tono}>
                      <NotificationIcon tipo={notificacion.tipo} />
                    </span>
                    <span className="notification-item-copy">
                      <span className="notification-item-title">{notificacion.titulo}</span>
                      <span className="notification-item-desc">{notificacion.descripcion}</span>
                      <time dateTime={notificacion.creadoEn}>{etiquetaMomento(notificacion.creadoEn)}</time>
                    </span>
                    {!notificacion.leida && <span className="notification-dot" aria-hidden="true" />}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="notification-empty">
              <BellIcon size={26} />
              <p>Sin notificaciones por ahora</p>
              <small>Las alertas de mesas, cobros y tiempo aparecerán aquí.</small>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
