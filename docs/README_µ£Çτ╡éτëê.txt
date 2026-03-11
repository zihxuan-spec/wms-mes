最終版重點：
1. 保留可用的 Supabase Auth / refresh 修正。
2. 保留地圖與 Inbound / Outbound 拆頁。
3. 修正 turnover_inventory 新 schema：
   - added_by -> updated_by
   - added_at -> created_at
   - product_barcode -> barcode（前端仍保留相容顯示）
4. 修正 app_work_queue_items 新 schema：
   - queue_type -> queue_name
   - item_value -> payload
5. 修正 app_dropdown_options：
   - value -> option_value
6. 修正 Transfer to Turnover / Return to Turnover：
   - 先寫 turnover_inventory，再清 shelf，失敗時 rollback 避免資料直接消失。
7. 保留 shelf_history 寫入邏輯。

使用方式：
1. 複製可用的 frontend/.env 到本版 frontend/.env
2. cd frontend
3. npm install
4. npm run dev

若要正式 build：
node node_modules/vite/bin/vite.js build
