第四版完整版（Final Candidate）

基底：以目前可正常登入、已修正 refresh 卡住問題的第二版 / 第三版 v3.1 為基礎整合。

這版已整合的重點：
1. 保留既有可用的 Supabase Auth / session / refresh 修正
2. 保留地圖可顯示與 Inbound / Outbound 拆頁
3. 修正 shelf_history 寫入欄位對應：
   - 改寫入 public.shelf_history 的 shelf_code / barcode / action / operator_user_id
   - 不再用先前不相容的 shelf_id / product_barcode / operator 欄位
4. 修正地圖頁查看歷史時，改以 shelf_code 查詢 shelf_history
5. 修正 Inbound / Outbound 手動上架，只有在 shelves 更新成功後才移除 pending
6. 修正 Auto Assign，不再先吞掉 pending；失敗的項目會保留在清單內
7. 修正出庫 / 轉入 turnover 清空 shelf 時，history 寫入也同步改成新欄位格式

建議測試順序：
1. 登入、refresh、登出
2. Inbound 手動上架
3. Inbound Auto FIFO Assign
4. Outbound staging assign
5. 地圖頁查看 shelf history
6. Outbound ship / return to turnover

注意：
- 這版仍是 Final Candidate，不是保證零問題的最終版
- 目前已知先前確認的問題：若 material_code 不存在於 material_master，assign 仍會被 FK 擋下，需先補主檔
