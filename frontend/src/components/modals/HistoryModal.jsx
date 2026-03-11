import React from "react";

export default function HistoryModal({ historyModal, setHistoryModal, safeHistoryData, t, lang }) {
  if (!historyModal?.isOpen) return null;

  return (
    <div className="modal-overlay" onClick={() => setHistoryModal({ ...historyModal, isOpen: false })}>
      <div className="modal-card" style={{ maxWidth: '600px' }} onClick={(e) => e.stopPropagation()}>
        <h3 style={{ marginBottom: '20px', color: '#0071e3' }}>{t.historyTitle} {historyModal.shelfId}</h3>
        <div className="history-table-container">
          {safeHistoryData.length === 0 ? (
            <div style={{ textAlign: 'center', color: '#999', padding: '30px' }}>{t.noHistory}</div>
          ) : (
            <table className="history-table">
              <thead><tr><th>{t.colTime}</th><th>{t.colAction}</th><th>{t.colBarcode}</th><th>{t.colOp}</th></tr></thead>
              <tbody>
                {safeHistoryData.map((record, idx) => {
                  const rawDate = record.created_at || record.batch_date;
                  let dateStr = '-';
                  if (rawDate) {
                    try {
                      dateStr = new Date(rawDate).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
                    } catch {
                      dateStr = String(rawDate);
                    }
                  }
                  return (
                    <tr key={record.id || idx}>
                      <td style={{ color: '#666' }}>{dateStr}</td>
                      <td>
                        <span className={record.action === 'inbound' ? 'tag-in' : 'tag-out'}>
                          {record.action === 'inbound' ? t.actIn : record.action === 'outbound_customer' ? t.actOutCust : record.action === 'outbound_turnover' ? t.actOutTurn : t.actOut}
                        </span>
                      </td>
                      <td style={{ fontWeight: 'bold' }}>{record.batch_no ? `${record.batch_no} (UID: ${record.product_barcode})` : record.product_barcode}</td>
                      <td>👤 {record.operator}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="modal-actions"><button className="btn btn-secondary" onClick={() => setHistoryModal({ ...historyModal, isOpen: false })}>{t.btnClose}</button></div>
      </div>
    </div>
  );
}
