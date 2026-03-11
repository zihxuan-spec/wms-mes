第一版可執行重構內容

已完成：
1. Login 頁獨立到 src/pages/LoginPage.jsx
2. Dashboard 頁獨立到 src/pages/DashboardPage.jsx
3. Header + Nav 殼層獨立到 src/components/layout/AppShell.jsx
4. 中英文字典獨立到 src/i18n/dict.js
5. 保留既有 Supabase 連線方式：src/services/supabase.js
6. 保留既有登入邏輯：查詢 employees 表（不是 Supabase Auth）
7. 已通過 vite build

Supabase 設定：
請在 frontend/.env 建立：
VITE_SUPABASE_URL=你的網址
VITE_SUPABASE_ANON_KEY=你的 anon key

開發：
cd frontend
npm install
npm run dev

正式測試：
npm run build
npm run preview
