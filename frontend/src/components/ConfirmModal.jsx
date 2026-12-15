export function ConfirmModal({ modal, onCancel, onConfirm }) {
  if (!modal) return null;

  return (
    <div className="modal-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="modal-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id="modal-title">{modal.title}</h3>
        <p className="modal-message">{modal.message}</p>
        <div className="modal-actions">
          <button className="btn" type="button" onClick={onCancel}>
            Cancelar
          </button>
          <button
            className={`btn ${modal.danger ? 'btn-danger' : 'btn-primary'}`}
            type="button"
            onClick={onConfirm}
          >
            {modal.confirmLabel || 'Confirmar'}
          </button>
        </div>
      </div>
    </div>
  );
}
