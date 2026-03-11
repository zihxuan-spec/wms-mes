第二版更新內容（基於第一版 SQL Auth 修正版）

本版僅做最小必要調整，避免動到已確認正常的登入 / session / AppShell / Dashboard。

本次新增：
1. src/pages/InboundPage.jsx
2. src/pages/OutboundPage.jsx

本次保留不動：
1. LoginPage
2. DashboardPage
3. AppShell
4. Supabase Auth session 流程
5. 現有資料抓取與 handler 邏輯

本次 App.jsx 只做兩類修改：
1. 新增 InboundPage / OutboundPage import
2. 把原本 inline 的 inbound / outbound JSX 抽成獨立 page component

所以這一版的目的不是改流程，而是：
- 讓 Inbound / Outbound 正式從 App.jsx 拆出第一步
- 但仍沿用 App.jsx 內既有 state / handler / Supabase 流程
- 降低對目前已穩定登入架構的影響

建議驗收：
1. Login 仍正常
2. Dashboard 仍正常
3. Inbound 頁可正常開啟
4. Outbound 頁可正常開啟
5. Inbound pending / auto assign / manual assign 正常
6. Outbound pending / assign / not found 正常
7. 地圖互動在 Inbound / Outbound 仍正常
