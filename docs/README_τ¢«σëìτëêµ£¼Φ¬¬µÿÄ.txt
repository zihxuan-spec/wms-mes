這份版本是以目前可運作版本為基底，依照使用者提供的流程文件與目前 Supabase 資料表結構，先做的最新基線版。

本次已明確調整：
1. turnover_inventory 新 schema 欄位沿用 created_at / updated_by 等新命名。
2. Turnover flow_status 舊值 mapping：waiting_production / pending_production 會轉成 pending；ready_outbound / waiting_outbound 會轉成 assigned；sent_outbound 會轉成 shipped。
3. Turnover item_type 舊值 mapping：raw_material -> material；finished_batch -> batch；reusable_tote / reusable_drum -> reusable_container。
4. 前端 Turnover 清單與查詢條件改吃 material / batch 等新 enum 值。
5. 流程文件副本已放在 docs/流程_來源規格.txt，後續重構應以此為基準。

重要說明：
- 這份是「最新基線版」，不是已完整重做所有業務流程的最終版。
- Turnover -> External Cleaning -> 建立 MES batch/container -> Packaging -> South Warehouse/Outbound 這條完整主鏈，仍需要依流程文件繼續收斂。
- 目前最適合的用途是：作為接下來按正式流程逐步修正的唯一基底版本。

- Turnover 改為真正等待區：由 North Warehouse 轉入後一律先進 Turnover pending，可在 Turnover List 勾選後再按 Start External Cleaning。
- 若條碼符合 pallet_barcode_rules，轉入 Turnover 時 item_type 會寫成 pallet，且在 Turnover List 顯示為等待 External Cleaning（棧板拆分）。
