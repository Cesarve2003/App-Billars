import { CloseIcon, NotificationIcon } from './icons.jsx';
import { etiquetaMomento } from '../notifications.js';

export default function ToastStack({ toasts, onDismiss }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-stack" aria-live="polite" aria-relevant="additions text">
      {toasts.map((toast) => (
        <article
          key={toast.id}
          className={`toast toast-${toast.tono}${toast.saliendo ? ' is-leaving' : ''}`}
          style={{ '--toast-duration': `${toast.duracion}ms` }}
          role="status"
        >
          <span className="toast-icon" data-tono={toast.tono}>
            <NotificationIcon tipo={toast.tipo} />
          </span>
          <div className="toast-copy">
            <strong>{toast.titulo}</strong>
            <p>{toast.descripcion}</p>
            <time dateTime={toast.creadoEn}>{etiquetaMomento(toast.creadoEn)}</time>
          </div>
          <button
            className="toast-close"
            type="button"
            onClick={() => onDismiss(toast.id)}
            aria-label={`Cerrar ${toast.titulo}`}
          >
            <CloseIcon size={16} />
          </button>
          <span className="toast-progress" aria-hidden="true" />
        </article>
      ))}
    </div>
  );
}
