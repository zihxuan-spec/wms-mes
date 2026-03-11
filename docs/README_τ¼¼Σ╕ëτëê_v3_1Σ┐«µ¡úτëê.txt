第三版 v3.1 修正版

本版修正重點：
1. 修正 refresh / render 時 App.jsx 內 getShelfWarehouse 在宣告前被呼叫，造成畫面閃退。
2. 修正 app_dropdown_options 查詢欄位：value -> option_value，並在前端映射成 value / label_en / label_zh。
3. 修正 pallet_barcode_rules 查詢排序欄位，移除新 schema 不存在的 sort_order 依賴，並以前端預設值補 child_count / sort_order。
4. 修正 material_master 查詢排序欄位，移除新 schema 不存在的 sort_order。
5. 修正 turnover_inventory 初始讀取排序：added_at -> created_at，並映射 product_barcode / added_at / added_by 相容欄位。
6. 修正 app_work_queue_items 讀寫欄位：
   - queue_type -> queue_name
   - item_value -> payload
   - 新增 item_type='barcode'
   - 讀取時同時相容舊欄位與新欄位

注意：
- 本版以你「可正常登入、已修正 refresh 卡住問題」的第二版為基準，盡量不動穩定區域。
- 這版優先修正你回報的閃退與啟動期 400 錯誤。
- 若後續在 MES / Turnover 寫入流程還出現新舊 schema 混用，再繼續在 v3.2 往下收斂。
