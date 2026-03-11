import React from 'react';
import { getShelfBarcode, getShelfBatchDate, getShelfCode, getShelfWarehouse } from '../services/schemaAdapters.js';

export default function InboundPage({
  t,
  lang,
  transferCategory,
  setTransferCategory,
  availableCategories,
  categoryCounts,
  transferQty,
  setTransferQty,
  handleSmartSelectForTurnover,
  inboundTransferSelected,
  setInboundTransferSelected,
  handleTransferInboundToTurnover,
  batchInput,
  setBatchInput,
  handleAddPendingInbound,
  pendingItems,
  autoAssignZone,
  setAutoAssignZone,
  shelves,
  handleAutoAssign,
  handleRequestRemovePending,
  selectedPending,
  setSelectedPending,
  renderMap,
}) {
  const northZones = Array.from(
    new Set(shelves.filter((s) => getShelfWarehouse(s) === 'North Warehouse').map((s) => s.zone))
  ).sort();

  return (
    <div>
      <div className="card" style={{ border: '2px solid #9c27b0' }}>
        <h2 style={{ marginTop: 0, color: '#7b1fa2' }}>{t.smartTransferTitle}</h2>
        <div
          style={{
            display: 'flex',
            gap: '15px',
            alignItems: 'center',
            flexWrap: 'wrap',
            background: '#f3e5f5',
            padding: '15px',
            borderRadius: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <strong>{t.categoryStr}</strong>
            <select
              value={transferCategory}
              onChange={(e) => setTransferCategory(e.target.value)}
              style={{ width: '120px', margin: 0 }}
            >
              {availableCategories.length === 0 && <option value="">N/A</option>}
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat} ({categoryCounts[cat]})
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <strong>{t.qtyStr}</strong>
            <input
              type="number"
              min="1"
              value={transferQty}
              onChange={(e) => setTransferQty(e.target.value)}
              style={{ width: '80px', margin: 0 }}
            />
          </div>
          <button className="btn" style={{ background: '#9c27b0' }} onClick={handleSmartSelectForTurnover}>
            {t.btnSmartSelect}
          </button>
        </div>
      </div>

      {inboundTransferSelected.length > 0 && (
        <div className="card" style={{ border: '2px solid #ff9800' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <h2 style={{ marginTop: 0, color: '#f57c00' }}>
              {t.transferListTitle.replace('{n}', inboundTransferSelected.length)}
            </h2>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={() => setInboundTransferSelected([])}>
                {t.clearList}
              </button>
              <button className="btn btn-danger" style={{ background: '#ff9800' }} onClick={handleTransferInboundToTurnover}>
                {t.btnTransferTurnover}
              </button>
            </div>
          </div>
          <div className="pending-list" style={{ marginBottom: '15px' }}>
            {inboundTransferSelected.map((shelf, idx) => (
              <div key={idx} className="outbound-item" style={{ borderColor: '#ff9800', background: '#fff3e0' }}>
                <div className="outbound-content">
                  <div>📦 {getShelfBarcode(shelf)}</div>
                  <div className="outbound-loc">📍 {getShelfCode(shelf)}</div>
                  <div style={{ fontSize: '13px', marginTop: '6px', color: '#666' }}>🗓️ {getShelfBatchDate(shelf) || '-'}</div>
                </div>
                <div
                  className="delete-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    setInboundTransferSelected(inboundTransferSelected.filter((p) => p.id !== shelf.id));
                  }}
                >
                  ✖
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h2 style={{ marginTop: 0 }}>{t.inStep1}</h2>
        <textarea rows="3" placeholder={t.inPlaceholder} value={batchInput} onChange={(e) => setBatchInput(e.target.value)} />
        <button className="btn" onClick={handleAddPendingInbound}>
          {t.addPending}
        </button>
      </div>

      {pendingItems.length > 0 && (
        <div className="card" style={{ border: '2px solid #0071e3' }}>
          <h2 style={{ marginTop: 0 }}>
            {t.inStep2} ({t.pendingCount.replace('{n}', pendingItems.length)})
          </h2>
          <div
            style={{
              background: '#f5f5f7',
              padding: '15px',
              borderRadius: '8px',
              marginBottom: '15px',
              display: 'flex',
              gap: '10px',
              alignItems: 'center',
              flexWrap: 'wrap',
            }}
          >
            <strong>{t.autoAssignTitle}</strong>
            <select value={autoAssignZone} onChange={(e) => setAutoAssignZone(e.target.value)} style={{ width: '150px', margin: 0, maxWidth: '100%' }}>
              {northZones.map((z) => (
                <option key={z} value={z}>
                  {z} {lang === 'zh' ? '區' : 'Zone'}
                </option>
              ))}
            </select>
            <button className="btn btn-success" onClick={handleAutoAssign}>
              {t.autoAssignBtn}
            </button>
            <button className="btn btn-danger" onClick={(e) => handleRequestRemovePending(e, null)}>
              {t.clearList}
            </button>
          </div>
          <div style={{ background: '#f5f5f7', padding: '15px', borderRadius: '8px' }}>
            <strong>{t.manualAssignTitle}</strong> {t.manualAssignDesc}
            <div className="pending-list">
              {pendingItems.map((item, idx) => (
                <div key={idx} className={`pending-item ${selectedPending === item ? 'selected' : ''}`} onClick={() => setSelectedPending(item)}>
                  📦 {item}
                  <div className="delete-btn" onClick={(e) => handleRequestRemovePending(e, item)}>
                    ✖
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {renderMap()}
    </div>
  );
}
