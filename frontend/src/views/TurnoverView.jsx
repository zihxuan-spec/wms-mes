import React from "react";

export default function TurnoverView({ lang, t, warehouseTurnoverRows, selectedWarehouseTurnover, setSelectedWarehouseTurnover, selectedWarehouseStep1, selectedWarehouseRaw, selectedWarehouseCompleted, handleWarehouseCompleteStep1, handleWarehouseReturnToInbound, handleWarehouseAdvanceToOutbound }) {
  return (
    <div className="card" style={{ padding: '24px', borderRadius: '18px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '20px' }}>
        <h2 style={{ margin: 0 }}>{lang === 'zh' ? `🏭 周轉倉清單（共 ${warehouseTurnoverRows.length} 筆）` : `🏭 Turnover Warehouse List (Total: ${warehouseTurnoverRows.length})`}</h2>
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
          <button className="btn" style={{ background: '#1976d2', color: '#fff' }} onClick={handleWarehouseCompleteStep1} disabled={selectedWarehouseStep1.length === 0}>{lang === 'zh' ? `🧽 開始 External Cleaning (${selectedWarehouseStep1.length})` : `🧽 Start External Cleaning (${selectedWarehouseStep1.length})`}</button>
          <button className="btn" style={{ background: '#757575', color: '#fff' }} onClick={handleWarehouseReturnToInbound} disabled={selectedWarehouseRaw.length === 0}>{lang === 'zh' ? `🔙 退回 Inbound (${selectedWarehouseRaw.length})` : `⇦ Return to Inbound (${selectedWarehouseRaw.length})`}</button>
          <button className="btn btn-success" onClick={handleWarehouseAdvanceToOutbound} disabled={selectedWarehouseCompleted.length === 0}>{lang === 'zh' ? `🚚 轉入 Outbound (${selectedWarehouseCompleted.length})` : `⇨ Advance to Outbound (${selectedWarehouseCompleted.length})`}</button>
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ maxHeight: '520px', overflowY: 'auto', borderRadius: '14px', border: '1px solid #d8d8d8', background: '#fff' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead style={{ position: 'sticky', top: 0, background: '#fff', zIndex: 1 }}>
              <tr style={{ borderBottom: '1px solid #ececec' }}>
                <th style={{ padding: '18px', width: '56px' }}><input type="checkbox" checked={warehouseTurnoverRows.filter(row => row.canSelect !== false).length > 0 && selectedWarehouseTurnover.length === warehouseTurnoverRows.filter(row => row.canSelect !== false).length} onChange={(e) => setSelectedWarehouseTurnover(e.target.checked ? warehouseTurnoverRows.filter(row => row.canSelect !== false).map(row => row.rowKey) : [])} /></th>
                <th style={{ padding: '18px', textAlign: 'left' }}>{t.colTime}</th>
                <th style={{ padding: '18px', textAlign: 'left' }}>{t.colBarcode}</th>
                <th style={{ padding: '18px', textAlign: 'left' }}>{lang === 'zh' ? '狀態' : 'Status'}</th>
                <th style={{ padding: '18px', textAlign: 'left' }}>{t.colOp}</th>
              </tr>
            </thead>
            <tbody>
              {warehouseTurnoverRows.length === 0 ? (
                <tr><td colSpan="5" style={{ padding: '30px', textAlign: 'center', color: '#666' }}>{lang === 'zh' ? '目前周轉倉沒有待處理資料。' : 'No turnover items right now.'}</td></tr>
              ) : warehouseTurnoverRows.map(row => {
                const selected = selectedWarehouseTurnover.includes(row.rowKey);
                const rowBg = row.rowType === 'completed_batch' ? '#e8f5e9' : row.flowStatus === 'in_production' ? '#ffebee' : '#eeeeee';
                const statusColor = row.rowType === 'completed_batch' ? '#2e7d32' : row.flowStatus === 'in_production' ? '#c62828' : '#616161';
                const rowBorder = row.rowType === 'completed_batch' ? '4px solid #43a047' : row.flowStatus === 'in_production' ? '4px solid #e53935' : '4px solid #9e9e9e';
                return (
                  <tr key={row.rowKey} style={{ background: rowBg, borderBottom: '1px solid #ececec', boxShadow: selected ? 'inset 0 0 0 2px #ff9800' : 'none' }}>
                    <td style={{ padding: '16px', borderLeft: rowBorder }}><input type="checkbox" disabled={row.canSelect === false} checked={selected} onChange={() => row.canSelect === false ? null : setSelectedWarehouseTurnover(prev => prev.includes(row.rowKey) ? prev.filter(x => x !== row.rowKey) : [...prev, row.rowKey])} /></td>
                    <td style={{ padding: '16px' }}>{row.eventTime ? new Date(row.eventTime).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '-'}</td>
                    <td style={{ padding: '16px' }}>
                      <div style={{ fontWeight: 'bold', color: '#0b6ad4' }}>{row.rowType === 'completed_batch' ? '📦 ' : '📦 '}{row.code}</div>{row.rowType === 'completed_batch' && row.outboundBarcode && row.outboundBarcode !== row.batch_no && (<div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>{lang === 'zh' ? `批次：${row.batch_no}` : `Batch: ${row.batch_no}`}</div>)}
                      <div style={{ fontSize: '12px', color: '#666', marginTop: '4px' }}>{row.displayDate || ''}{row.totalContainers ? ` · ${row.totalContainers}` : ''}</div>
                    </td>
                    <td style={{ padding: '16px', color: statusColor, fontWeight: 'bold' }}>{row.statusLabel}</td>
                    <td style={{ padding: '16px' }}>{row.opName}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
