import { IconAlert, IconCheck, IconClose } from './Icons.jsx';

export function ToastStack({ toasts, onDismiss }) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast toast-${toast.type}`} role="status">
          <span className="toast-icon">
            {toast.type === 'error' ? <IconAlert /> : <IconCheck />}
          </span>
          <span className="toast-text">{toast.text}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Fechar aviso"
            onClick={() => onDismiss(toast.id)}
          >
            <IconClose />
          </button>
        </div>
      ))}
    </div>
  );
}
