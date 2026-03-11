export const normalizeText = (value = '') => String(value ?? '').trim();
export const normalizeBarcode = (value = '') => normalizeText(value).toUpperCase();

export function getShelfCode(row = {}) {
  return normalizeText(row.shelf_code || row.location_code || row.slot_code || row.id);
}

export function getShelfBarcode(row = {}) {
  return normalizeBarcode(row.barcode || row.product_barcode || row.container_barcode || row.item_barcode);
}

export function getShelfBatchNo(row = {}) {
  return normalizeText(row.batch_no || row.lot_no || row.batch || row.batch_id);
}

export function getShelfBatchDate(row = {}) {
  return normalizeText(row.batch_date || row.received_date || row.inbound_date || row.created_at);
}

export function getShelfMaterialCode(row = {}) {
  return normalizeText(row.material_code || row.item_code || row.material || row.product_code);
}

export function getShelfWarehouse(row = {}) {
  return normalizeText(row.warehouse || row.category || row.warehouse_name);
}

export function getShelfZone(row = {}) {
  return normalizeText(row.zone || row.area || row.zone_code);
}

export function getShelfRowIdx(row = {}) {
  const value = Number.parseInt(row.row_idx ?? row.grid_row ?? row.row_no, 10);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function getShelfColIdx(row = {}) {
  const value = Number.parseInt(row.col_idx ?? row.grid_col ?? row.column_no, 10);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function normalizeShelfRow(row = {}) {
  const shelfCode = getShelfCode(row);
  const barcode = getShelfBarcode(row);
  const batchNo = getShelfBatchNo(row);
  const batchDate = getShelfBatchDate(row);
  const rowIdx = getShelfRowIdx(row);
  const colIdx = getShelfColIdx(row);
  return {
    ...row,
    shelf_code: shelfCode || row.shelf_code || '',
    barcode: barcode || null,
    product_barcode: barcode || null,
    batch_no: batchNo || null,
    batch_date: batchDate || null,
    material_code: getShelfMaterialCode(row) || null,
    warehouse: getShelfWarehouse(row) || null,
    zone: getShelfZone(row) || null,
    row_idx: rowIdx,
    col_idx: colIdx,
  };
}

export function buildShelfOccupyPayload({ barcode = '', batchNo = null, batchDate = null, materialCode = null, operator = null } = {}) {
  const normalizedBarcode = normalizeBarcode(barcode);
  return {
    status: 'occupied',
    barcode: normalizedBarcode || null,
    product_barcode: normalizedBarcode || null,
    batch_no: normalizeText(batchNo) || null,
    batch_date: normalizeText(batchDate) || null,
    material_code: normalizeText(materialCode) || null,
    last_updated_by: normalizeText(operator) || null,
  };
}

export function buildShelfClearPayload({ operator = null } = {}) {
  return {
    status: 'empty',
    barcode: null,
    product_barcode: null,
    batch_no: null,
    batch_date: null,
    material_code: null,
    last_updated_by: normalizeText(operator) || null,
  };
}

export function sortShelvesBySchema(list = []) {
  return [...(Array.isArray(list) ? list : [])].sort((a, b) => {
    const wa = getShelfWarehouse(a).toLowerCase();
    const wb = getShelfWarehouse(b).toLowerCase();
    if (wa !== wb) return wa.localeCompare(wb);
    const za = getShelfZone(a).toLowerCase();
    const zb = getShelfZone(b).toLowerCase();
    if (za !== zb) return za.localeCompare(zb, undefined, { numeric: true });
    const ca = getShelfColIdx(a) || 0;
    const cb = getShelfColIdx(b) || 0;
    if (ca !== cb) return ca - cb;
    const ra = getShelfRowIdx(a) || 0;
    const rb = getShelfRowIdx(b) || 0;
    if (ra !== rb) return ra - rb;
    return getShelfCode(a).localeCompare(getShelfCode(b), undefined, { numeric: true });
  });
}



export function normalizeTurnoverFlowStatus(value = '') {
  const normalized = normalizeText(value).toLowerCase();
  const mapping = {
    pending_production: 'pending',
    waiting_production: 'pending',
    produced: 'completed',
    ready_outbound: 'assigned',
    waiting_outbound: 'assigned',
    sent_outbound: 'shipped',
    in_plant: 'stored',
    pending: 'pending',
    stored: 'stored',
    assigned: 'assigned',
    in_production: 'in_production',
    completed: 'completed',
    shipped: 'shipped',
    scrapped: 'scrapped',
    hold: 'hold',
  };
  return mapping[normalized] || (normalized || 'pending');
}

export function normalizeTurnoverItemType(value = '') {
  const normalized = normalizeText(value).toLowerCase();
  const mapping = {
    raw_material: 'material',
    material: 'material',
    finished_batch: 'batch',
    batch: 'batch',
    pallet: 'pallet',
    reusable_tote: 'reusable_container',
    reusable_drum: 'reusable_container',
    reusable_container: 'reusable_container',
    container_raw: 'container',
    raw_container: 'container',
    container: 'container',
  };
  return mapping[normalized] || (normalized || 'material');
}

export function getTurnoverBarcode(row = {}) {
  return normalizeBarcode(row.barcode || row.product_barcode || row.container_barcode || row.item_barcode);
}

export function getTurnoverCreatedAt(row = {}) {
  return normalizeText(row.created_at || row.added_at || row.updated_at);
}

export function getTurnoverOperator(row = {}) {
  return normalizeText(row.updated_by || row.added_by || row.created_by || row.operator_user_id);
}

export function normalizeTurnoverRow(row = {}) {
  const barcode = getTurnoverBarcode(row);
  const createdAt = getTurnoverCreatedAt(row);
  const batchNo = getShelfBatchNo(row);
  return {
    ...row,
    barcode: barcode || null,
    product_barcode: barcode || null,
    batch_no: batchNo || null,
    batch_date: normalizeText(row.batch_date) || (createdAt ? createdAt.split('T')[0] : ''),
    added_at: createdAt || '',
    added_by: getTurnoverOperator(row) || '',
    item_type: normalizeTurnoverItemType(row.item_type),
    flow_status: normalizeTurnoverFlowStatus(row.flow_status),
  };
}

export function buildTurnoverPayload({
  barcode = '',
  itemType = 'material',
  flowStatus = 'pending',
  materialCode = null,
  batchNo = null,
  unit = null,
  locationCode = null,
  notes = '',
  operatorUserId = null,
  isActive = true,
  version = 1,
} = {}) {
  const normalizedBarcode = normalizeBarcode(barcode);
  return {
    barcode: normalizedBarcode || null,
    item_type: normalizeTurnoverItemType(itemType),
    flow_status: normalizeTurnoverFlowStatus(flowStatus),
    material_code: normalizeText(materialCode) || null,
    batch_no: normalizeText(batchNo) || null,
    unit: normalizeText(unit) || null,
    location_code: normalizeText(locationCode) || null,
    notes: normalizeText(notes) || null,
    is_active: typeof isActive === 'boolean' ? isActive : true,
    updated_by: normalizeText(operatorUserId) || null,
    version: Number.isFinite(Number(version)) ? Number(version) : 1,
  };
}
