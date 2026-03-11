import React from 'react';

export default function LoginPage({
  t,
  lang,
  loginEmail,
  setLoginEmail,
  loginPassword,
  setLoginPassword,
  handleLogin,
  setLang,
  modal,
  closeModal,
}) {
  return (
    <div className="login-container">
      <div className="login-card">
        <h1 style={{ fontSize: '32px', margin: '0 0 10px 0' }}>{t.loginTitle}</h1>
        <p style={{ color: '#666', marginBottom: '30px' }}>{t.loginDesc}</p>
        <form onSubmit={handleLogin}>
          <input
            type="email"
            placeholder={t.loginEmailPlaceholder}
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            autoFocus
            required
            style={{ textAlign: 'center', fontSize: '18px', padding: '15px', marginBottom: '10px' }}
          />
          <input
            type="password"
            placeholder={t.loginPasswordPlaceholder}
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            required
            style={{ textAlign: 'center', fontSize: '18px', padding: '15px' }}
          />
          <button
            type="submit"
            className="btn"
            style={{ width: '100%', fontSize: '20px', padding: '15px', marginTop: '10px' }}
          >
            {t.loginBtn}
          </button>
        </form>
        <button
          className="btn btn-secondary"
          style={{ marginTop: '20px' }}
          onClick={() => setLang(lang === 'zh' ? 'en' : 'zh')}
        >
          🌐 {t.switchLang}
        </button>
      </div>

      {modal.isOpen && (
        <div className="modal-overlay">
          <div className="modal-card">
            <h3 style={{ color: '#333', marginTop: 0 }}>{modal.title}</h3>
            <p style={{ whiteSpace: 'pre-line', fontSize: '16px', lineHeight: '1.5' }}>{modal.msg}</p>
            <div className="modal-actions">
              <button className="btn" onClick={closeModal}>
                {modal.btnConfirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
