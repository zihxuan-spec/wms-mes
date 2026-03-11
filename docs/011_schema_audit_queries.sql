-- 第三版：新 SQL schema / 舊前端欄位命名盤點查詢
-- 安全查詢，不會修改資料。

select column_name, data_type
from information_schema.columns
where table_schema = 'public' and table_name = 'shelves'
order by ordinal_position;

select count(*) as shelves_total,
       count(*) filter (where barcode is not null) as shelves_barcode_count,
       count(*) filter (where product_barcode is not null) as shelves_product_barcode_count,
       count(*) filter (where row_idx is not null and col_idx is not null) as shelves_map_ready_count
from public.shelves;

select shelf_code, barcode, product_barcode, batch_no, batch_date, material_code, warehouse, zone, row_idx, col_idx
from public.shelves
order by warehouse, zone, col_idx nulls last, row_idx nulls last
limit 50;
