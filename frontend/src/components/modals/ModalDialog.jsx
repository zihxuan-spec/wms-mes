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
