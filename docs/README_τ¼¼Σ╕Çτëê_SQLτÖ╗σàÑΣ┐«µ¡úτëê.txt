第一版 SQL 登入修正版（依 production_refactor_package_v2 SQL）

這一版已改成：
1. 使用 Supabase Auth 的 email/password 登入
2. 登入後讀取 public.user_profiles
3. 登入後讀取 public.user_roles
4. 依角色控制可見頁面

對應 SQL：
- auth.users
- public.user_profiles
- public.user_roles
- public.current_app_role / public.is_any_app_role / RLS

前端登入欄位：
- Email
- Password

登入成功後顯示：
- display_name（若 user_profiles 有）
- 否則顯示 email
- Header 會附帶 email

角色對應：
- admin -> 全功能
- warehouse_operator -> Dashboard / Inbound / Turnover / Outbound / Map / Zebra
- production_operator -> Dashboard / Turnover / MES / Zebra / Recycle
- supervisor -> 視為高權限，預設可看主要頁面
- viewer -> Dashboard / Map

你需要確認的資料：
1. Supabase 專案已套用你提供的 migration SQL
2. auth.users 裡已有可登入帳號
3. public.user_profiles 有對應 user_id
4. public.user_roles 有對應 user_id 與 role
5. .env 已設定：
   VITE_SUPABASE_URL=
   VITE_SUPABASE_ANON_KEY=

這一版已通過 vite build。
