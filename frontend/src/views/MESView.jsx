import React from "react";

export default function MESView({ t, lang, mesPendingRawItems, selectedMesPending, setSelectedMesPending, handleStartMesFromPending, prodContainers, deriveSingleMaterialCodeFromBarcodes, getBatchDisplayStepStatus, getMesStepLabel, normalizeBatchStatus, getMaterialDisplayText, resolveUserName, activeBatches, handleOpenEbr, completedBatches }) {
  return (
    <div className="kanban-board">
      <div className="kanban-column" style={{ borderTop: '5px solid #ffeb3b' }}>
        <div className="kanban-header"><span>{t.kanbanCol1}</span> <span style={{ background: '#eee', padding: '2px 8px', borderRadius: '10px', fontSize: '14px' }}>{mesPendingRawItems.length}</span></div>
        <div style={{ marginBottom: '10px' }}>
          <button className="btn btn-outline" style={{ width: '100%', padding: '8px' }} disabled={selectedMesPending.length === 0} onClick={handleStartMesFromPending}>{lang === 'zh' ? `開始已選流程 (${selectedMesPending.length})` : `Start Selected Process (${selectedMesPending.length})`}</button>
        </div>
        {mesPendingRawItems.map(batch => {
          const isSelected = selectedMesPending.includes(batch.batch_no);
          const batchContainers = prodContainers.filter(c => c.batch_no === batch.batch_no);
          const derivedBatchMaterialCode = deriveSingleMaterialCodeFromBarcodes(batchContainers.map(c => c.container_barcode));
          const displayMaterialCode = derivedBatchMaterialCode && derivedBatchMaterialCode !== '__MIXED__' ? derivedBatchMaterialCode : batch.material_code;
          return (
            <div key={batch.batch_no} className="kanban-card" onClick={() => setSelectedMesPending(prev => prev.includes(batch.batch_no) ? prev.filter(b => b !== batch.batch_no) : [...prev, batch.batch_no])} style={{ borderLeftColor: '#ffeb3b', cursor: 'pointer', outline: isSelected ? '2px solid #ffb300' : 'none', background: isSelected ? '#fff8e1' : '#fff' }}>
              <div style={{ fontWeight: 'bold', fontSize: '18px', color: '#8d6e00', marginBottom: '5px' }}>{batch.batch_no}</div>
              <div style={{ fontSize: '13px', color: '#666', marginBottom: '10px' }}>
                <div>🧽 {lang === 'zh' ? 'External Cleaning 已完成' : 'External Cleaning completed'}</div>
                <div>🕒 {lang === 'zh' ? '完成時間' : 'Completed at'}: {new Date(batch.created_at || batch.added_at || batch.updated_at).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-US', { hour12: false })}</div>
                <div>🧪 {getMesStepLabel(getBatchDisplayStepStatus(batch, batchContainers), displayMaterialCode, normalizeBatchStatus(batch.status) !== 'released')}</div>
                <div>📦 {lang === 'zh' ? '數量' : 'Qty'}: {batchContainers.length || batch.total_containers || 0}</div>
                <div>🧱 {getMaterialDisplayText(displayMaterialCode)}</div><div>👤 {resolveUserName(batch.created_by)}</div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="kanban-column" style={{ borderTop: '5px solid #0071e3' }}>
        <div className="kanban-header"><span>{t.kanbanCol2}</span> <span style={{ background: '#eee', padding: '2px 8px', borderRadius: '10px', fontSize: '14px' }}>{activeBatches.length}</span></div>
        {activeBatches.map(batch => {
          const batchContainers = (prodContainers || []).filter(c => c.batch_no === batch.batch_no);
          return (
            <div key={batch.batch_no} className="kanban-card" style={{ borderLeftColor: '#0071e3' }}>
              <div style={{ fontWeight: 'bold', fontSize: '18px', color: '#0071e3', marginBottom: '5px' }}>{batch.batch_no}</div>
              <div style={{ fontSize: '13px', color: '#666', marginBottom: '10px' }}>
                <div>⏳ {getMesStepLabel(getBatchDisplayStepStatus(batch, batchContainers), batch.material_code, true)}</div>
                <div>{lang === 'zh' ? `📦 數量: ${batchContainers.length || batch.total_containers || 0} 桶` : `📦 Qty: ${batchContainers.length || batch.total_containers || 0}`}</div>
                <div>👤 {resolveUserName(batch.created_by)}</div>
              </div>
              <button className="btn btn-outline" style={{ width: '100%', padding: '8px' }} onClick={() => handleOpenEbr(batch)}>{t.btnOpenEbr}</button>
            </div>
          );
        })}
      </div>

      <div className="kanban-column" style={{ borderTop: '5px solid #4caf50' }}>
        <div className="kanban-header"><span>{t.kanbanCol3}</span> <span style={{ background: '#eee', padding: '2px 8px', borderRadius: '10px', fontSize: '14px' }}>{completedBatches.length}</span></div>
        {completedBatches.map(batch => {
          const isTransferred = false;
          const batchContainers = (prodContainers || []).filter(c => c.batch_no === batch.batch_no);
          return (
            <div key={batch.batch_no} className="kanban-card" style={{ borderLeftColor: isTransferred ? '#90a4ae' : '#4caf50', background: isTransferred ? '#f1f5f9' : '#e8f5e9' }}>
              <div style={{ fontWeight: 'bold', fontSize: '18px', color: isTransferred ? '#455a64' : '#2e7d32', marginBottom: '5px' }}>{batch.batch_no}</div>
              <div style={{ fontSize: '13px', color: '#666', marginBottom: '10px' }}>
                <div>{isTransferred ? (lang === 'zh' ? '🚚 已轉入 Outbound' : '🚚 Transferred to Outbound') : (lang === 'zh' ? '✅ 生產完畢 / 待倉庫轉出' : '✅ Completed / Waiting for warehouse transfer')}</div>
                <div>{lang === 'zh' ? `📦 數量: ${batchContainers.length || batch.total_containers || 0} 桶` : `📦 Qty: ${batchContainers.length || batch.total_containers || 0}`}</div>
              </div>
              <div style={{ fontSize: '12px', color: isTransferred ? '#546e7a' : '#2e7d32', fontWeight: 'bold' }}>{isTransferred ? (lang === 'zh' ? '已由倉庫接手出貨流程' : 'Warehouse has taken over outbound flow') : (lang === 'zh' ? '等待倉庫轉入 Outbound' : 'Waiting for warehouse transfer')}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
