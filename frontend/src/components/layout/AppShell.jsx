
import React from 'react';

export default function AppShell({
  t,
  lang,
  currentUser,
  authEmail,
  roleLabel,
  roleBadgeClass,
  handleLogout,
  setLang,
  allowedViews,
  currentView,
  setCurrentView,
  children,
}) {
  return (
    <div>
      <div className="top-header">
        <h1 style={{ margin: 0, fontSize: '28px' }}>{t.appTitle}</h1>
        <div className="header-actions">
          <div className="user-badge">👤 {currentUser}{authEmail ? ` (${authEmail})` : ''}</div>
          <div className={`role-badge ${roleBadgeClass}`}>🛡️ {roleLabel}</div>
          <button
            className="btn btn-secondary"
            style={{ padding: '8px 12px' }}
            onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
          >
            🌐 {t.switchLang}
          </button>
          <button className="btn btn-danger" style={{ padding: '8px 12px' }} onClick={handleLogout}>
            {t.logout}
          </button>
        </div>
      </div>

      <div className="nav-bar">
        {allowedViews.includes('dashboard') && (
          <button className={`nav-btn ${currentView === 'dashboard' ? 'active' : ''}`} onClick={() => setCurrentView('dashboard')}>
            {t.navDash}
          </button>
        )}
        {allowedViews.includes('inbound') && (
          <button className={`nav-btn ${currentView === 'inbound' ? 'active' : ''}`} onClick={() => setCurrentView('inbound')}>
            {t.navIn}
          </button>
        )}
        {allowedViews.includes('turnover') && (
          <button className={`nav-btn ${currentView === 'turnover' ? 'active' : ''}`} onClick={() => setCurrentView('turnover')}>
            {t.navTurnover}
          </button>
        )}
        {allowedViews.includes('mes') && (
          <button className={`nav-btn ${currentView === 'mes' ? 'active' : ''}`} onClick={() => setCurrentView('mes')}>
            {t.navMes}
          </button>
        )}
        {allowedViews.includes('outbound') && (
          <button className={`nav-btn ${currentView === 'outbound' ? 'active' : ''}`} onClick={() => setCurrentView('outbound')}>
            {t.navOut}
          </button>
        )}
        {allowedViews.includes('map') && (
          <button className={`nav-btn ${currentView === 'map' ? 'active' : ''}`} onClick={() => setCurrentView('map')}>
            {t.navMap}
          </button>
        )}
        {allowedViews.includes('zebra') && (
          <button className={`nav-btn zebra-btn ${currentView === 'zebra' ? 'active' : ''}`} onClick={() => setCurrentView('zebra')}>
            {t.navZebra}
          </button>
        )}
        {allowedViews.includes('recycle') && (
          <button className={`nav-btn ${currentView === 'recycle' ? 'active' : ''}`} onClick={() => setCurrentView('recycle')}>
            {t.navRecycle}
          </button>
        )}
      </div>

      {children}
    </div>
  );
}
