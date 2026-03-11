import React from "react";

export default function ZebraView({ t, zebraInput, setZebraInput, zebraToast, handleZebraSubmit }) {
  return (
    <div className="card" style={{ border: '3px solid #333', textAlign: 'center', padding: '40px 20px', backgroundColor: '#fffde7' }}>
      <h1 style={{ fontSize: '28px', color: '#333', marginTop: 0 }}>🔫 {t.zebraTitle}</h1>
      <p style={{ fontSize: '18px', color: '#666' }}>{t.zebraDesc}</p>
      <form onSubmit={handleZebraSubmit}>
        <input type="text" placeholder={t.zebraPlaceholder} value={zebraInput} onChange={e => setZebraInput(e.target.value)} autoFocus style={{ fontSize: '24px', padding: '20px', textAlign: 'center', borderColor: '#333', borderWidth: '3px' }} />
      </form>
      {zebraToast && (
        <div style={{ marginTop: '20px', fontSize: '20px', fontWeight: 'bold', color: '#2e7d32', backgroundColor: '#e8f5e9', padding: '15px', borderRadius: '8px', border: '2px solid #4caf50' }}>{zebraToast}</div>
      )}
    </div>
  );
}
