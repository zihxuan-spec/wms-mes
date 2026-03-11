
import React from 'react';

export default function DashboardPage({
  t,
  lang,
  handleExportCSV,
  northUsed,
  northTotal,
  northUsedRate,
  northEmptyRate,
  southUsed,
  southTotal,
  southUsedRate,
  southEmptyRate,
  dashboardKpis,
  dashboardBatchRows,
  completedBatches,
}) {
  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px', flexWrap: 'wrap', gap: '10px' }}>
        <h2 style={{ margin: 0 }}>📈 {t.navDash}</h2>
        <button className="btn btn-success" onClick={handleExportCSV}>{t.exportBtn}</button>
      </div>
      <div style={{ marginBottom: '25px' }}>
        <h3 style={{ color: '#0071e3', borderBottom: '2px solid #eee', paddingBottom: '8px', marginTop: 0 }}>🟦 {t.dashNorth}</h3>
        <div className="dashboard-grid">
          <div className="stat-card"><h3>{t.capUsed} / {t.capTotal}</h3><div className="num">{northUsed} / {northTotal}</div></div>
          <div className="stat-card"><h3>{t.dashUsedPct}</h3><div className="num" style={{ color: '#e53935' }}>{northUsedRate}%</div><div className="bar-bg"><div className="bar-fill" style={{ width: `${northUsedRate}%`, background: northUsedRate > 80 ? '#e53935' : '#ff9800' }} /></div></div>
          <div className="stat-card"><h3>{t.dashEmptyPct}</h3><div className="num" style={{ color: '#4caf50' }}>{northEmptyRate}%</div><div className="bar-bg"><div className="bar-fill" style={{ width: `${northEmptyRate}%`, background: '#4caf50' }} /></div></div>
        </div>
      </div>
      <div style={{ marginBottom: '25px' }}>
        <h3 style={{ color: '#ff9800', borderBottom: '2px solid #eee', paddingBottom: '8px', marginTop: 0 }}>🟧 {t.dashSouth}</h3>
        <div className="dashboard-grid">
          <div className="stat-card"><h3>{t.capUsed} / {t.capTotal}</h3><div className="num">{southUsed} / {southTotal}</div></div>
          <div className="stat-card"><h3>{t.dashUsedPct}</h3><div className="num" style={{ color: '#e53935' }}>{southUsedRate}%</div><div className="bar-bg"><div className="bar-fill" style={{ width: `${southUsedRate}%`, background: southUsedRate > 80 ? '#e53935' : '#ff9800' }} /></div></div>
          <div className="stat-card"><h3>{t.dashEmptyPct}</h3><div className="num" style={{ color: '#4caf50' }}>{southEmptyRate}%</div><div className="bar-bg"><div className="bar-fill" style={{ width: `${southEmptyRate}%`, background: '#4caf50' }} /></div></div>
        </div>
      </div>
      <div>
        <h3 style={{ color: '#757575', borderBottom: '2px solid #eee', paddingBottom: '8px', marginTop: 0 }}>🏭 {t.dashTurnover}</h3>
        <div className="kpi-row">
          <div className="kpi-mini-card"><div className="label">{lang === 'zh' ? '生產中批次' : 'Running Production'}</div><div className="value">{dashboardKpis.running}</div><div className="sub">{lang === 'zh' ? 'MES 進行中' : 'Active MES batches'}</div></div>
          <div className="kpi-mini-card"><div className="label">{lang === 'zh' ? '今日完工' : 'Completed Today'}</div><div className="value">{dashboardKpis.completedToday}</div><div className="sub">{lang === 'zh' ? '依 Step 5 完成日計算' : 'Based on Step 5 completion date'}</div></div>
          <div className="kpi-mini-card"><div className="label">{lang === 'zh' ? '待出貨批次' : 'Waiting Outbound'}</div><div className="value">{dashboardKpis.waitingOutbound}</div><div className="sub">{lang === 'zh' ? 'Turnover 待轉入出貨' : 'Ready in turnover list'}</div></div>
        </div>
        <div className="dashboard-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', marginBottom: '18px' }}>
          <div className="stat-card"><h3>{t.dashTurnoverItems}</h3><div className="num" style={{ color: '#333' }}>{dashboardBatchRows.length}</div></div>
          <div className="stat-card"><h3>{lang === 'zh' ? '已完工待出貨' : 'Completed / Ready'}</h3><div className="num" style={{ color: '#2e7d32' }}>{completedBatches.length}</div></div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', gap: '8px', flexWrap: 'wrap' }}>
          <h3 style={{ margin: 0, color: '#0071e3' }}>{t.dashActiveTitle}</h3>
          <div className="small-muted">{t.dashExportHint}</div>
        </div>
        {dashboardBatchRows.length === 0 ? (
          <div className="card" style={{ background: '#fafafa', border: '1px dashed #cfd8dc', boxShadow: 'none' }}>{t.dashNoProd}</div>
        ) : (
          <div className="dashboard-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))' }}>
            {dashboardBatchRows.map((batch) => (
              <div key={batch.batch_no} className="batch-progress-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '10px', alignItems: 'flex-start' }}>
                  <div>
                    <div className="small-muted">{t.dashBatch}</div>
                    <div style={{ fontWeight: 'bold', fontSize: '20px', color: '#0d47a1' }}>{batch.batch_no}</div>
                  </div>
                  <span className="status-badge status-assigned">{batch.stage_label}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px', marginTop: '14px' }}>
                  <div>
                    <div className="small-muted">{t.dashContainers}</div>
                    <div style={{ fontWeight: 'bold' }}>{batch.total_containers_safe}</div>
                  </div>
                  <div>
                    <div className="small-muted">{t.dashProgress}</div>
                    <div style={{ fontWeight: 'bold' }}>{batch.progress_percent}%</div>
                  </div>
                </div>
                <div className="progress-track"><div className="progress-fill" style={{ width: `${batch.progress_percent}%` }} /></div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '8px', gap: '12px', flexWrap: 'wrap' }}>
                  <div className="small-muted">{t.dashStep}: {batch.stage_label}</div>
                  <div className="small-muted">{batch.progress_detail}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
