import React from "react";

export default function ModalDialog({ modal, closeModal }) {
  if (!modal?.isOpen) return null;

  return (
    <div className="modal-overlay" onClick={closeModal}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <h3>{modal.title || "Confirm"}</h3>
        <div className="modal-body">{modal.msg}</div>
        <div className="modal-actions">
          {modal.type === "confirm" && (
            <button className="btn btn-secondary" onClick={closeModal}>
              {modal.btnCancel || "No"}
            </button>
          )}
          <button
            className="btn"
            onClick={() => {
              if (modal.onConfirm) modal.onConfirm();
              closeModal();
            }}
          >
            {modal.btnConfirm || "Yes"}
          </button>
        </div>
      </div>
    </div>
  );
}
