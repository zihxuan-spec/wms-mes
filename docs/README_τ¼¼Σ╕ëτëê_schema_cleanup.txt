第三版（第一階段）重點：
1. 以目前可正常運作、已修正 refresh 卡住問題的第二版作為基準。
2. 新增 src/services/schemaAdapters.js，建立 shelves 新/舊欄位相容層。
3. 先把貨架相關欄位統一由 adapter 讀寫：
   - barcode / product_barcode
   - batch_no / 舊批號讀法
   - shelf_code / id
   - row_idx / col_idx
   - warehouse / category
4. App.jsx 與 Inbound/Outbound 頁面已開始改為透過 adapter 讀寫 shelves。
5. 這一版的目標是先降低「新 SQL schema」與「舊前端欄位命名」混用風險，不重寫既有流程。

建議驗收：
- 登入與 refresh 不受影響
- Inbound / Outbound 地圖正常
- 自動分配、手動分配、出庫清空仍正常
- CSV 匯出仍正常
