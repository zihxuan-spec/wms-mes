import React from 'react';
import { supabase } from './services/supabase.js';
import { buildShelfClearPayload, buildShelfOccupyPayload, buildTurnoverPayload, getShelfBarcode, getShelfBatchDate, getShelfBatchNo, getShelfCode, getShelfColIdx, getShelfRowIdx, getShelfWarehouse as getShelfWarehouseCompat, normalizeShelfRow, normalizeTurnoverFlowStatus, normalizeTurnoverItemType, normalizeTurnoverRow, sortShelvesBySchema } from './services/schemaAdapters.js';
import { dict } from './i18n/dict.js';
import LoginPage from './pages/LoginPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import InboundPage from './pages/InboundPage.jsx';
import OutboundPage from './pages/OutboundPage.jsx';
import AppShell from './components/layout/AppShell.jsx';
import ModalDialog from './components/modals/ModalDialog.jsx';
import HistoryModal from './components/modals/HistoryModal.jsx';
import MainViewRouter from './views/MainViewRouter.jsx';
import { usePersistentState } from './hooks/usePersistentState.js';
import { useResponsiveMobile } from './hooks/useResponsiveMobile.js';

function App() {
      const isMobile = useResponsiveMobile(768);

      const [lang, setLang] = React.useState('en'); 
      const t = dict[lang];

      const [mapZoom, setMapZoom] = React.useState(1);
      
      // 💡 登入狀態修復
      const [currentUser, setCurrentUser] = React.useState(null); 
      const [currentRole, setCurrentRole] = React.useState(null);
      const [authUser, setAuthUser] = React.useState(null);
      const [authReady, setAuthReady] = React.useState(false);
      const [userNameMap, setUserNameMap] = React.useState({});
      const [loginEmail, setLoginEmail] = React.useState('');
      const [loginPassword, setLoginPassword] = React.useState('');

      const [shelves, setShelves] = React.useState([]);
      const [currentView, setCurrentView] = React.useState('dashboard'); 
      
      const [activeWarehouse, setActiveWarehouse] = React.useState('North Warehouse');
      const [activeZone, setActiveZone] = React.useState('');
      
      const [batchInput, setBatchInput] = React.useState('');
      const [selectedPending, setSelectedPending] = React.useState(null);
      const [autoAssignZone, setAutoAssignZone] = React.useState('');
      const [inboundTransferSelected, setInboundTransferSelected] = React.useState([]); 

      const [transferCategory, setTransferCategory] = React.useState('');
      const [transferQty, setTransferQty] = React.useState(1);

      const [outboundInput, setOutboundInput] = React.useState('');
      const [outboundPending, setOutboundPending] = React.useState([]); 
      const [outboundNotFound, setOutboundNotFound] = React.useState([]); 
      
      const [autoAssignZoneOutbound, setAutoAssignZoneOutbound] = React.useState('');
      const [selectedOutboundAssign, setSelectedOutboundAssign] = React.useState(null);

      const [zebraInput, setZebraInput] = React.useState('');
      const [zebraToast, setZebraToast] = React.useState('');

      const [modal, setModal] = React.useState({ isOpen: false, type: 'alert', title: '', msg: '', onConfirm: null, onAltConfirm: null, btnConfirm: '', btnAlt: '', btnCancel: '' });
      const [historyModal, setHistoryModal] = React.useState({ isOpen: false, shelfId: '', data: [] });

      const showAlert = (msg) => setModal({ isOpen: true, type: 'alert', title: t.modalAlert, msg, onConfirm: null, btnConfirm: t.btnClose });
      const showConfirm = (msg, onConfirm) => setModal({ isOpen: true, type: 'confirm', title: t.modalConfirm, msg, onConfirm, btnConfirm: t.btnConfirm });
      const closeModal = () => setModal({ ...modal, isOpen: false });

      const parseBarcodeListInput = (raw) => [...new Set(String(raw || '')
        .split(/[\n\r,\t]+/)
        .map(v => v.trim().toUpperCase())
        .filter(Boolean))];

      const persistPalletContainerMap = async ({ palletBarcode, containerBarcodes = [], relationStage = 'inbound_bundle', batchNo = '' }) => {
        const cleanPallet = String(palletBarcode || '').trim().toUpperCase();
        const cleanContainers = [...new Set((containerBarcodes || []).map(v => String(v || '').trim().toUpperCase()).filter(Boolean))];
        if (!cleanPallet || cleanContainers.length === 0) return;
        await supabase.from('pallet_container_map').delete().eq('pallet_barcode', cleanPallet).eq('relation_stage', relationStage);
        const rows = cleanContainers.map(code => ({
          pallet_barcode: cleanPallet,
          container_barcode: code,
          relation_stage: relationStage,
          batch_no: batchNo || null,
          created_by: authUser?.id || null
        }));
        const { error } = await supabase.from('pallet_container_map').insert(rows);
        if (error) {
          console.error('Persist pallet mapping failed:', error);
          throw error;
        }
      };

      // MES 狀態

      const MES_PROGRESS_CACHE_KEY = 'smart_wms_mes_progress_v1';
      const getMesProgressCache = () => {
        try { return JSON.parse(window.localStorage.getItem(MES_PROGRESS_CACHE_KEY) || '{}') || {}; }
        catch { return {}; }
      };
      const saveMesProgressCache = (next) => {
        try { window.localStorage.setItem(MES_PROGRESS_CACHE_KEY, JSON.stringify(next || {})); } catch {}
      };
      const buildMesProgressKey = (batchNo, containerBarcode) => `${String(batchNo || '').trim().toUpperCase()}::${String(containerBarcode || '').trim().toUpperCase()}`;
      const mergeContainerProgress = (container, batchNoFallback = '') => {
        const containerBarcode = String(container?.container_barcode || container?.barcode || '').trim().toUpperCase();
        const batchNo = String(container?.batch_no || batchNoFallback || '').trim().toUpperCase();
        const cache = getMesProgressCache();
        const cached = containerBarcode && batchNo ? (cache[buildMesProgressKey(batchNo, containerBarcode)] || {}) : {};
        const mesStatus = String(container?.mes_status || cached?.mes_status || '').trim().toLowerCase();
        const order = { released: 0, step2: 1, step3: 2, step4: 3, step5: 4, completed: 5 };
        const rank = order[mesStatus] ?? 0;
        return {
          ...container,
          container_barcode: containerBarcode,
          step2_verified: Boolean(cached?.step2_verified || rank >= 2),
          step4_verified: Boolean(cached?.step4_verified || rank >= 4),
          step5_verified: Boolean(cached?.step5_verified || rank >= 5),
          empty_weight: cached?.empty_weight ?? container?.empty_weight ?? '',
          setting_weight: cached?.setting_weight ?? container?.setting_weight ?? '',
          filling_weight: cached?.filling_weight ?? container?.filling_weight ?? '',
        };
      };
      const upsertMesProgress = ({ batchNo, containerBarcode, patch }) => {
        const cleanBatch = String(batchNo || '').trim().toUpperCase();
        const cleanBarcode = String(containerBarcode || '').trim().toUpperCase();
        if (!cleanBatch || !cleanBarcode) return;
        const cache = getMesProgressCache();
        const key = buildMesProgressKey(cleanBatch, cleanBarcode);
        cache[key] = { ...(cache[key] || {}), ...(patch || {}) };
        saveMesProgressCache(cache);
      };
      const [turnoverItems, setTurnoverItems] = React.useState([]); 
      const [prodBatches, setProdBatches] = React.useState([]);     
      const [prodContainers, setProdContainers] = React.useState([]); 
      const [selectedTurnover, setSelectedTurnover] = React.useState([]); 
      const [selectedWarehouseTurnover, setSelectedWarehouseTurnover] = React.useState([]);
      const [selectedMesPending, setSelectedMesPending] = React.useState([]);
      const [dropdownOptions, setDropdownOptions] = React.useState([]);
      const DEFAULT_PALLET_RULES = [{ id: 'default-adt', barcode_prefix: 'ADT-', child_count: 4, sort_order: 1, is_active: true }];
      const [palletRules, setPalletRules] = React.useState(DEFAULT_PALLET_RULES);
      const [materialMasterRows, setMaterialMasterRows] = React.useState([]);
      const [materialProcessRows, setMaterialProcessRows] = React.useState([]);
      
      const [wizard, setWizard] = React.useState({ isOpen: false, batchNo: null, step: 1 });
      const [wizardSource, setWizardSource] = React.useState('mes');
      const [wizForm, setWizForm] = React.useState({});
      const [wizContainers, setWizContainers] = React.useState([]);
      
      const [wizardScanInput, setWizardScanInput] = React.useState('');
      const [step3ActiveBarcode, setStep3ActiveBarcode] = React.useState('');
      const [wizardToast, setWizardToast] = React.useState('');
      const [step1SplitState, setStep1SplitState] = React.useState({ active: false, pallets: [], singles: [], current_pallet_barcode: '' });
      const wizardToastTimerRef = React.useRef(null);

      const [pendingItems, setPendingItems] = usePersistentState('wms_pendingItems', []);
      const [outboundAssignItems, setOutboundAssignItems] = usePersistentState('wms_outboundAssignItems', []);

      const defaultRecycleRules = [
        { id: 'rule-azt', type_name: 'AZT Recycle Drum', barcode_prefix: 'AZT-', max_uses: 10, warning_uses: 8 },
        { id: 'rule-hdpe', type_name: 'HDPE Recycle Drum', barcode_prefix: 'HDPE-', max_uses: 8, warning_uses: 6 }
      ];
      const [recycleRules, setRecycleRules] = usePersistentState('wms_recycleRules', defaultRecycleRules);
      const [recycleUsageMap, setRecycleUsageMap] = usePersistentState('wms_recycleUsageMap', {});
      const [recycleRuleForm, setRecycleRuleForm] = React.useState({ type_name: '', barcode_prefix: '', max_uses: 10, warning_uses: 8 });
      const [recycleSearch, setRecycleSearch] = React.useState('');

      const normalizedPalletRules = React.useMemo(() => normalizePalletRulesRows(palletRules), [palletRules]);

      const PALLET_BARCODE_PREFIXES = normalizedPalletRules.map(rule => rule.barcode_prefix);
      const normalizeBarcodeForRuleMatch = (barcode = '') => String(barcode || '').replace(/[‐‑–—−]/g, '-').trim().toUpperCase();
      const isPalletBarcode = (barcode = '', rules = normalizedPalletRules) => {
        const normalized = normalizeBarcodeForRuleMatch(barcode);
        if (!normalized) return false;
        return (Array.isArray(rules) ? rules : []).some(rule => normalized.startsWith(String(rule?.barcode_prefix || '').trim().toUpperCase()));
      };
      const getPalletChildCount = (barcode = '', rules = normalizedPalletRules) => {
        const normalized = normalizeBarcodeForRuleMatch(barcode);
        const matched = (Array.isArray(rules) ? rules : []).find(rule => normalized.startsWith(String(rule?.barcode_prefix || '').trim().toUpperCase()));
        return Math.max(1, Number(matched?.child_count || 4) || 4);
      };
      const getRequiredChildCountForPallet = (palletOrBarcode) => {
        if (typeof palletOrBarcode !== 'string' && palletOrBarcode?.required_child_count) {
          return Math.max(1, Number(palletOrBarcode.required_child_count || 4) || 4);
        }
        return getPalletChildCount(typeof palletOrBarcode === 'string' ? palletOrBarcode : palletOrBarcode?.pallet_barcode);
      };

      React.useEffect(() => {
        if (!currentUser || !workQueueHydratedRef.current) return;
        const json = JSON.stringify(pendingItems);
        if (json === lastPendingSyncRef.current) return;
        lastPendingSyncRef.current = json;

        (async () => {
          const payload = pendingItems.map(item => ({
            queue_name: 'inbound_pending',
            item_key: String(item || '').trim().toUpperCase(),
            item_type: 'barcode',
            payload: { barcode: String(item || '').trim().toUpperCase() },
            status: 'active'
          })).filter(row => row.item_key);

          const { data: existingRows, error: fetchError } = await supabase
            .from('app_work_queue_items')
            .select('id, item_key, queue_name')
            .eq('queue_name', 'inbound_pending');

          if (fetchError) {
            console.error('Sync inbound pending queue failed (fetch):', fetchError);
            return;
          }

          const existing = existingRows || [];
          const nextKeys = new Set(payload.map(row => row.item_key));
          const existingKeys = new Set(existing.map(row => String(row.item_key || '').trim().toUpperCase()).filter(Boolean));
          const deleteIds = existing.filter(row => !nextKeys.has(String(row.item_key || '').trim().toUpperCase())).map(row => row.id);
          const insertRows = payload.filter(row => !existingKeys.has(row.item_key));

          if (deleteIds.length > 0) {
            const { error: deleteError } = await supabase
              .from('app_work_queue_items')
              .delete()
              .in('id', deleteIds);
            if (deleteError) {
              console.error('Sync inbound pending queue failed (delete):', deleteError);
              return;
            }
          }

          if (insertRows.length > 0) {
            const { error: insertError } = await supabase
              .from('app_work_queue_items')
              .insert(insertRows);
            if (insertError) console.error('Sync inbound pending queue failed (insert):', insertError);
          }
        })();
      }, [pendingItems, currentUser]);

      React.useEffect(() => {
        if (!currentUser || !workQueueHydratedRef.current) return;
        const json = JSON.stringify(outboundAssignItems);
        if (json === lastOutboundAssignSyncRef.current) return;
        lastOutboundAssignSyncRef.current = json;

        (async () => {
          const payload = outboundAssignItems.map(item => {
            const barcode = String(item?.barcode || '').trim().toUpperCase();
            return {
              queue_name: 'outbound_assign',
              item_key: barcode || String(item?.id || ''),
              item_type: 'barcode',
              payload: {
                id: item?.id || `${barcode}-${item?.batch_no || ''}`,
                barcode,
                batch_no: item?.batch_no || ''
              },
              status: 'active'
            };
          }).filter(row => row.item_key);

          const { data: existingRows, error: fetchError } = await supabase
            .from('app_work_queue_items')
            .select('id, item_key, queue_name')
            .eq('queue_name', 'outbound_assign');

          if (fetchError) {
            console.error('Sync outbound assign queue failed (fetch):', fetchError);
            return;
          }

          const existing = existingRows || [];
          const nextKeys = new Set(payload.map(row => row.item_key));
          const existingKeys = new Set(existing.map(row => String(row.item_key || '').trim().toUpperCase()).filter(Boolean));
          const deleteIds = existing.filter(row => !nextKeys.has(String(row.item_key || '').trim().toUpperCase())).map(row => row.id);
          const insertRows = payload.filter(row => !existingKeys.has(row.item_key));

          if (deleteIds.length > 0) {
            const { error: deleteError } = await supabase
              .from('app_work_queue_items')
              .delete()
              .in('id', deleteIds);
            if (deleteError) {
              console.error('Sync outbound assign queue failed (delete):', deleteError);
              return;
            }
          }

          if (insertRows.length > 0) {
            const { error: insertError } = await supabase
              .from('app_work_queue_items')
              .insert(insertRows);
            if (insertError) console.error('Sync outbound assign queue failed (insert):', insertError);
          }
        })();
      }, [outboundAssignItems, currentUser]);

      React.useEffect(() => {
        if (!currentUser || !recycleUsageHydratedRef.current) return;
        const json = JSON.stringify(recycleUsageMap);
        if (json === lastRecycleUsageSyncRef.current) return;
        lastRecycleUsageSyncRef.current = json;

        (async () => {
          const payload = Object.values(recycleUsageMap).map(record => ({
            container_barcode: String(record?.barcode || '').trim().toUpperCase(),
            batch_no: record?.current_batch_no || '',
            use_count: Number(record?.usage_count || 0),
            flow_status: record?.lifecycle_status || 'in_plant',
            last_step5_at: record?.last_step5_completed_at || null,
            last_shipped_at: record?.last_shipped_at || null
          })).filter(row => row.container_barcode);

          const { data: existingRows, error: fetchError } = await supabase
            .from('recycled_container_usage')
            .select('id, container_barcode, batch_no, use_count, flow_status, last_step5_at, last_shipped_at');

          if (fetchError) {
            console.error('Sync recycled container usage failed (fetch):', fetchError);
            return;
          }

          const existing = existingRows || [];
          const payloadMap = new Map(payload.map(row => [row.container_barcode, row]));
          const existingMap = new Map(existing
            .map(row => [String(row.container_barcode || '').trim().toUpperCase(), row])
            .filter(([barcode]) => barcode));

          const deleteIds = existing
            .filter(row => !payloadMap.has(String(row.container_barcode || '').trim().toUpperCase()))
            .map(row => row.id);

          const insertRows = payload.filter(row => !existingMap.has(row.container_barcode));
          const updateRows = payload.filter(row => {
            const current = existingMap.get(row.container_barcode);
            if (!current) return false;
            return (
              String(current.batch_no || '') !== String(row.batch_no || '') ||
              Number(current.use_count || 0) !== Number(row.use_count || 0) ||
              String(current.flow_status || '') !== String(row.flow_status || '') ||
              String(current.last_step5_at || '') !== String(row.last_step5_at || '') ||
              String(current.last_shipped_at || '') !== String(row.last_shipped_at || '')
            );
          });

          if (deleteIds.length > 0) {
            const { error: deleteError } = await supabase
              .from('recycled_container_usage')
              .delete()
              .in('id', deleteIds);
            if (deleteError) {
              console.error('Sync recycled container usage failed (delete):', deleteError);
              return;
            }
          }

          for (const row of updateRows) {
            const current = existingMap.get(row.container_barcode);
            const { error: updateError } = await supabase
              .from('recycled_container_usage')
              .update({
                batch_no: row.batch_no,
                use_count: row.use_count,
                flow_status: row.flow_status,
                last_step5_at: row.last_step5_at,
                last_shipped_at: row.last_shipped_at
              })
              .eq('id', current.id);
            if (updateError) {
              console.error('Sync recycled container usage failed (update):', updateError);
              return;
            }
          }

          if (insertRows.length > 0) {
            const { error: insertError } = await supabase
              .from('recycled_container_usage')
              .insert(insertRows);
            if (insertError) console.error('Sync recycled container usage failed (insert):', insertError);
          }
        })();
      }, [recycleUsageMap, currentUser]);

      const normalizeAppRole = (role) => {
        if (!role) return 'viewer';
        const normalized = String(role).trim().toLowerCase();
        if (normalized === 'warehouse') return 'warehouse_operator';
        if (normalized === 'production') return 'production_operator';
        return normalized;
      };

      const getAllowedViews = (role) => {
        const normalized = normalizeAppRole(role);
        if (normalized === 'warehouse_operator') return ['dashboard', 'inbound', 'turnover', 'outbound', 'map', 'zebra'];
        if (normalized === 'production_operator') return ['dashboard', 'turnover', 'mes', 'zebra', 'recycle'];
        if (normalized === 'viewer') return ['dashboard', 'map'];
        return ['dashboard', 'inbound', 'turnover', 'mes', 'outbound', 'map', 'zebra', 'recycle'];
      };

      const getDefaultViewForRole = (role) => {
        const normalized = normalizeAppRole(role);
        if (normalized === 'production_operator') return 'mes';
        return 'dashboard';
      };

      const getRoleLabel = (role) => {
        const normalized = normalizeAppRole(role);
        if (normalized === 'warehouse_operator') return t.roleWarehouse;
        if (normalized === 'production_operator') return t.roleProduction;
        if (normalized === 'viewer') return t.roleViewer || 'Viewer';
        if (normalized === 'supervisor') return t.roleSupervisor || 'Supervisor';
        return t.roleAdmin;
      };

      const getRoleBadgeClass = (role) => {
        const normalized = normalizeAppRole(role);
        if (normalized === 'warehouse_operator') return 'role-warehouse';
        if (normalized === 'production_operator') return 'role-production';
        if (normalized === 'viewer') return 'role-viewer';
        if (normalized === 'supervisor') return 'role-admin';
        return 'role-admin';
      };

      const PROCESS_STATUS_MAP = {
        external_cleaning: 'external_cleaning',
        int_cleaning: 'step2',
        filling: 'step3',
        dump_test: 'step4',
        packaging: 'step5'
      };

      const normalizeStationCode = (value) => {
        const normalized = String(value || '').trim().toLowerCase().replace(/[\s\-]+/g, '_');
        const aliases = {
          external_cleaning: 'external_cleaning',
          ext_cleaning: 'external_cleaning',
          ext_clean: 'external_cleaning',
          extclean: 'external_cleaning',
          externalcleaning: 'external_cleaning',
          external_clean: 'external_cleaning',
          int_cleaning: 'int_cleaning',
          int_clean: 'int_cleaning',
          internal_cleaning: 'int_cleaning',
          intcleaning: 'int_cleaning',
          intclean: 'int_cleaning',
          internalcleaning: 'int_cleaning',
          cleaning: 'int_cleaning',
          filling: 'filling',
          fill: 'filling',
          dump_test: 'dump_test',
          dump_testing: 'dump_test',
          dumptest: 'dump_test',
          packaging: 'packaging',
          package: 'packaging'
        };
        return aliases[normalized] || normalized;
      };

      const MES_PROCESS_CODES = ['int_cleaning', 'filling', 'dump_test', 'packaging'];

      const getMaterialLabel = (materialCode) => {
        const code = String(materialCode || '').trim();
        const row = materialMasterRows.find(r => String(r.material_code || '').trim() === code);
        return row ? (lang === 'zh' ? (row.material_name_zh || row.material_name_en || row.material_name || code) : (row.material_name_en || row.material_name_zh || row.material_name || code)) : code;
      };

      const getMaterialDisplayText = (materialCode) => {
        const code = String(materialCode || '').trim();
        if (!code) return '-';
        const label = String(getMaterialLabel(code) || '').trim();
        return label && label !== code ? `${code} / ${label}` : code;
      };

      const resolveUserName = (userIdOrName) => {
        const raw = String(userIdOrName || '').trim();
        if (!raw) return '-';
        return userNameMap[raw] || raw;
      };

      const deriveMaterialCodeFromBarcode = (barcode) => {
        const normalized = String(barcode || '').trim().toUpperCase();
        if (!normalized) return '';
        const matched = [...materialMasterRows]
          .filter(row => !!String(row.barcode_prefix || row.material_code || '').trim())
          .sort((a, b) => String(b.barcode_prefix || b.material_code || '').length - String(a.barcode_prefix || a.material_code || '').length)
          .find(row => normalized.startsWith(String(row.barcode_prefix || row.material_code || '').trim().toUpperCase()));
        return String(matched?.material_code || '').trim() || String(normalized.split('-')[0] || '').trim();
      };

      const deriveSingleMaterialCodeFromBarcodes = (barcodes = []) => {
        const codes = [...new Set((barcodes || []).map(deriveMaterialCodeFromBarcode).filter(Boolean))];
        if (codes.length === 1) return codes[0];
        if (codes.length === 0) return '';
        return '__MIXED__';
      };

      const materialNeedsExternalCleaning = (materialCode) => getMaterialProcessCodes(materialCode).includes('external_cleaning');

      const getMaterialProcessCodes = (materialCode) => {
        const code = String(materialCode || '').trim();
        const configured = materialProcessRows
          .filter(row => String(row.material_code || '').trim() === code)
          .sort((a, b) => Number(a.step_order || 0) - Number(b.step_order || 0))
          .map(row => normalizeStationCode(row.station_code || row.process_code || row.station_name || row.step_name || ''))
          .filter(Boolean)
          .filter((value, index, arr) => arr.indexOf(value) === index);
        if (configured.length > 0) return configured;
        return ['external_cleaning', 'int_cleaning', 'filling', 'dump_test', 'packaging'];
      };

      const getMesProcessCodes = (materialCode) => getMaterialProcessCodes(materialCode).filter(code => MES_PROCESS_CODES.includes(code));

      const getFirstMesStatus = (materialCode) => {
        const firstCode = getMesProcessCodes(materialCode)[0];
        return PROCESS_STATUS_MAP[firstCode] || 'step2';
      };

      const getNextMesStatus = (materialCode, currentStatus) => {
        const steps = getMesProcessCodes(materialCode).map(code => PROCESS_STATUS_MAP[code]).filter(Boolean);
        const current = String(currentStatus || '').trim();
        const idx = steps.indexOf(current);
        if (idx === -1) return 'completed';
        return steps[idx + 1] || 'completed';
      };

      const getPersistedBatchStatus = (wizardStepOrStatus) => {
        const normalized = String(wizardStepOrStatus || '').trim().toLowerCase();
        if (!normalized) return 'created';
        if (normalized === 'completed' || normalized === 'transferred') return 'completed';
        if (['step2', 'step3', 'step4', 'step5', 'external_cleaning', 'in_progress'].includes(normalized)) return 'in_progress';
        if (['created', 'released', 'hold', 'cancelled'].includes(normalized)) return normalized;
        return 'in_progress';
      };

      const getResumeWizardStep = (batch, containers = []) => {
        const batchStatus = normalizeBatchStatus(batch?.status);
        if (['step2', 'step3', 'step4', 'step5'].includes(batchStatus)) return batchStatus;
        const containerStatuses = [...new Set((containers || [])
          .map(c => String(c?.mes_status || '').trim().toLowerCase())
          .filter(s => ['step2', 'step3', 'step4', 'step5'].includes(s)))];
        if (containerStatuses.length > 0) return containerStatuses[0];
        return getFirstMesStatus(batch?.material_code);
      };

      const getEnabledProcessMeta = (materialCode) => {
        const baseMap = {
          external_cleaning: { en: 'External Cleaning', zh: 'External Cleaning' },
          int_cleaning: { en: 'Int. Cleaning', zh: '內部清洗' },
          filling: { en: 'Filling', zh: '充填作業' },
          dump_test: { en: 'Dump Test', zh: '傾倒測試' },
          packaging: { en: 'Packaging', zh: '最終包裝' }
        };
        const processCodes = getMaterialProcessCodes(materialCode);
        const mesCodes = processCodes.filter(code => MES_PROCESS_CODES.includes(code));
        return processCodes.map(code => {
          const mesIndex = mesCodes.indexOf(code);
          const baseLabel = lang === 'zh' ? baseMap[code]?.zh : baseMap[code]?.en;
          const label = code === 'external_cleaning'
            ? baseLabel
            : `${lang === 'zh' ? 'Step ' : 'Step '}${mesIndex + 1}${lang === 'zh' ? '：' : ': '}${baseLabel}`;
          return {
            code,
            status: PROCESS_STATUS_MAP[code],
            label
          };
        }).filter(row => row.status);
      };

      const getBatchStageLabel = (status, materialCode, mesStarted = true) => {
        const normalized = String(status || '').trim().toLowerCase();
        const processMeta = getEnabledProcessMeta(materialCode);
        const currentMeta = processMeta.find(item => item.status === normalized);
        if (!mesStarted && currentMeta) {
          return lang === 'zh' ? `待開始 ${currentMeta.label}` : `Pending ${currentMeta.label}`;
        }
        if (currentMeta) return currentMeta.label;
        if (normalized === 'completed') return lang === 'zh' ? '待出貨' : 'Completed / Ready to Ship';
        if (normalized === 'transferred') return lang === 'zh' ? '已轉入出貨' : 'Transferred to Outbound';
        return status || '-';
      };

      const getMesStepLabel = (status, materialCode, mesStarted = true) => {
        return getBatchStageLabel(status, materialCode, mesStarted);
      };

      const getBatchDisplayStepStatus = (batch, containers = []) => {
        const containerStatuses = [...new Set((containers || []).map(c => String(c?.mes_status || '').trim().toLowerCase()).filter(Boolean))];
        const ordered = ['step2', 'step3', 'step4', 'step5'];
        for (const s of ordered) {
          if (containerStatuses.includes(s)) return s;
        }
        const batchStatus = normalizeBatchStatus(batch?.status);
        if (batchStatus === 'released') return getFirstMesStatus(batch?.material_code);
        return batchStatus;
      };

      const getWizardDisplayMeta = (source, stepNo, materialCode) => {
        if (source === 'turnover_step1') {
          return { title: lang === 'zh' ? 'External Cleaning' : 'External Cleaning', progressPercent: 0, pills: [{ key: 1, label: lang === 'zh' ? 'External Cleaning' : 'External Cleaning', state: 'active' }] };
        }
        const steps = getEnabledProcessMeta(materialCode).filter(item => item.code !== 'external_cleaning');
        const currentStatus = String(stepNo || '').trim();
        const fallbackLabels = {
          step2: lang === 'zh' ? 'Step 1：內部清洗' : 'Step 1: Int. Cleaning',
          step3: lang === 'zh' ? 'Step 2：充填作業' : 'Step 2: Filling',
          step4: lang === 'zh' ? 'Step 3：傾倒測試' : 'Step 3: Dump Test',
          step5: lang === 'zh' ? 'Step 4：最終包裝' : 'Step 4: Packaging'
        };
        const matched = steps.find(item => item.status === currentStatus);
        const currentIdx = Math.max(steps.findIndex(item => item.status === currentStatus), 0);
        return {
          title: matched?.label || fallbackLabels[currentStatus] || currentStatus || '',
          progressPercent: steps.length <= 1 ? 0 : (currentIdx / (steps.length - 1)) * 100,
          pills: steps.map((item, idx) => ({
            key: item.status,
            label: item.label,
            state: idx < currentIdx ? 'done' : idx === currentIdx ? 'active' : ''
          }))
        };
      };

      const normalizeBatchStatus = (status) => String(status || '').trim().toLowerCase();

      const getBatchProgressMeta = (batch, containers) => {
        const processMeta = getEnabledProcessMeta(batch.material_code).filter(item => item.code !== 'external_cleaning');
        const total = Number(batch.total_containers || containers.length || 0);
        const safeTotal = total > 0 ? total : 1;

        const stepDoneCount = {
          step2: containers.filter(c => c.step2_verified).length,
          step3: containers.filter(c => c.empty_weight && c.setting_weight && c.filling_weight).length,
          step4: containers.filter(c => c.step4_verified).length,
          step5: containers.filter(c => c.step5_verified).length,
        };

        const currentStatus = normalizeBatchStatus(batch.status);
        const currentIdx = processMeta.findIndex(item => item.status === currentStatus);
        let percent = 0;

        if (currentStatus === 'completed' || currentStatus === 'transferred') {
          percent = 100;
        } else if (currentIdx >= 0 && processMeta.length > 0) {
          const finishedBefore = currentIdx;
          const currentStepProgress = Math.round(((stepDoneCount[currentStatus] || 0) / safeTotal) * (100 / processMeta.length));
          percent = Math.round((finishedBefore / processMeta.length) * 100) + currentStepProgress;
        }

        const detail = `${stepDoneCount[currentStatus] || 0} / ${safeTotal}`;
        return { percent: Math.max(0, Math.min(100, percent)), detail, total };
      };

      const viewRef = React.useRef(currentView);
      const shelvesRef = React.useRef(shelves);
      const turnoverRef = React.useRef(turnoverItems);
      const pendingItemsRef = React.useRef(pendingItems);
      const outPendingRef = React.useRef(outboundPending);
      const outAssignRef = React.useRef(outboundAssignItems);
      const wizardRef = React.useRef(wizard);
      const wizardSourceRef = React.useRef(wizardSource);
      const wizFormRef = React.useRef(wizForm);
      const wizContainersRef = React.useRef(wizContainers);
      const step3ActiveBarcodeRef = React.useRef(step3ActiveBarcode);
      const step1SplitStateRef = React.useRef(step1SplitState);
      const workQueueHydratedRef = React.useRef(false);
      const recycleUsageHydratedRef = React.useRef(false);
      const lastPendingSyncRef = React.useRef('');
      const lastOutboundAssignSyncRef = React.useRef('');
      const lastRecycleUsageSyncRef = React.useRef('');
      
      React.useEffect(() => { viewRef.current = currentView; }, [currentView]);
      React.useEffect(() => { shelvesRef.current = shelves; }, [shelves]);
      React.useEffect(() => { turnoverRef.current = turnoverItems; }, [turnoverItems]);
      React.useEffect(() => { pendingItemsRef.current = pendingItems; }, [pendingItems]);
      React.useEffect(() => { outPendingRef.current = outboundPending; }, [outboundPending]);
      React.useEffect(() => { outAssignRef.current = outboundAssignItems; }, [outboundAssignItems]);
      React.useEffect(() => { wizardRef.current = wizard; }, [wizard]);
      React.useEffect(() => { wizardSourceRef.current = wizardSource; }, [wizardSource]);
      React.useEffect(() => { wizFormRef.current = wizForm; }, [wizForm]);
      React.useEffect(() => { wizContainersRef.current = wizContainers; }, [wizContainers]);
      React.useEffect(() => { step3ActiveBarcodeRef.current = step3ActiveBarcode; }, [step3ActiveBarcode]);
      React.useEffect(() => { step1SplitStateRef.current = step1SplitState; }, [step1SplitState]);

      const hydrateAuthenticatedUser = React.useCallback(async (sessionUser) => {
        if (!sessionUser?.id) {
          setAuthUser(null);
          setCurrentUser(null);
          setCurrentRole(null);
          return;
        }

        const [{ data: profileData, error: profileError }, { data: rolesData, error: rolesError }] = await Promise.all([
          supabase
            .from('user_profiles')
            .select('display_name, email, locale, is_active')
            .eq('user_id', sessionUser.id)
            .maybeSingle(),
          supabase
            .from('user_roles')
            .select('role, is_active, created_at')
            .eq('user_id', sessionUser.id)
            .eq('is_active', true)
            .order('created_at', { ascending: false })
        ]);

        if (profileError) console.error('Load user profile failed:', profileError);
        if (rolesError) console.error('Load user roles failed:', rolesError);

        const profile = profileData || null;
        const activeRole = Array.isArray(rolesData) && rolesData.length > 0 ? normalizeAppRole(rolesData[0].role) : 'viewer';
        const displayName = profile?.display_name || sessionUser.email || 'User';

        setAuthUser(sessionUser);
        setCurrentUser(displayName);
        setCurrentRole(activeRole);
        if (profile?.locale === 'zh' || profile?.locale === 'en') setLang(profile.locale);
        setCurrentView(prev => {
          const allowed = getAllowedViews(activeRole);
          return allowed.includes(prev) ? prev : getDefaultViewForRole(activeRole);
        });
      }, []);

      React.useEffect(() => {
        let mounted = true;

        const clearAuthState = () => {
          setAuthUser(null);
          setCurrentUser(null);
          setCurrentRole(null);
        };

        const applySession = async (sessionUser) => {
          try {
            if (!mounted) return;
            if (sessionUser?.id) {
              await hydrateAuthenticatedUser(sessionUser);
            } else {
              clearAuthState();
            }
          } catch (error) {
            console.error('Apply session failed:', error);
            clearAuthState();
          } finally {
            if (mounted) setAuthReady(true);
          }
        };

        const initializeAuth = async () => {
          try {
            const { data, error } = await supabase.auth.getSession();
            if (error) console.error('Get session failed:', error);
            await applySession(data?.session?.user || null);
          } catch (error) {
            console.error('Initialize auth failed:', error);
            clearAuthState();
            if (mounted) setAuthReady(true);
          }
        };

        initializeAuth();

        const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
          window.setTimeout(() => {
            if (!mounted) return;
            applySession(session?.user || null);
          }, 0);
        });

        return () => {
          mounted = false;
          listener?.subscription?.unsubscribe?.();
        };
      }, [hydrateAuthenticatedUser]);

      React.useEffect(() => {
        if (!currentRole) return;
        const allowed = getAllowedViews(currentRole);
        if (!allowed.includes(currentView)) {
          const nextView = getDefaultViewForRole(currentRole);
          setCurrentView(nextView);
          if (nextView === 'inbound') setActiveWarehouse('North Warehouse');
          if (nextView === 'outbound') setActiveWarehouse('South Warehouse');
        }
      }, [currentRole, currentView]);

      React.useEffect(() => {
        if (shelves.length > 0) {
          const currentWhZones = Array.from(new Set(shelves.filter(s => s.warehouse === activeWarehouse).map(s => s.zone))).sort();
          if (currentWhZones.length > 0 && !currentWhZones.includes(activeZone)) setActiveZone(currentWhZones[0]);
        }
      }, [shelves, activeWarehouse, activeZone]);

      React.useEffect(() => {
        if (shelves.length > 0) {
          const northZones = Array.from(new Set(shelves.filter(s => s.warehouse === 'North Warehouse').map(s => s.zone))).sort();
          if (northZones.length > 0 && !northZones.includes(autoAssignZone)) setAutoAssignZone(northZones[0]);
        }
      }, [shelves, autoAssignZone]);

      React.useEffect(() => {
        if (shelves.length > 0) {
          const southZones = Array.from(new Set(shelves.filter(s => s.warehouse === 'South Warehouse').map(s => s.zone))).sort();
          if (southZones.length > 0 && !southZones.includes(autoAssignZoneOutbound)) setAutoAssignZoneOutbound(southZones[0]);
        }
      }, [shelves, autoAssignZoneOutbound]);


      const activeRecycleRules = [...recycleRules]
        .filter(rule => !!String(rule?.barcode_prefix || '').trim())
        .map(rule => ({
          ...rule,
          barcode_prefix: String(rule.barcode_prefix || '').trim().toUpperCase()
        }))
        .sort((a, b) => String(b.barcode_prefix || '').length - String(a.barcode_prefix || '').length);

      const getRecycleRuleForBarcode = (barcode) => {
        const normalized = String(barcode || '').trim().toUpperCase();
        if (!normalized) return null;
        return activeRecycleRules.find(rule => normalized.startsWith(rule.barcode_prefix)) || null;
      };

      const getRecycleStatusMeta = (usageCount, rule) => {
        if (!rule) return { key: 'unknown', label: t.recycleStatusUnknown, className: 'status-unknown' };
        if (usageCount >= Number(rule.max_uses || 0)) return { key: 'limit', label: t.recycleStatusLimit, className: 'status-limit' };
        if (usageCount >= Number(rule.warning_uses || 0)) return { key: 'warning', label: t.recycleStatusWarning, className: 'status-warning' };
        return { key: 'normal', label: t.recycleStatusNormal, className: 'status-normal' };
      };

      const upsertReusableContainerRecords = (barcodes = [], updater) => {
        if (!Array.isArray(barcodes) || barcodes.length === 0) return;
        setRecycleUsageMap(prev => {
          const next = { ...prev };
          barcodes.forEach(rawBarcode => {
            const barcode = String(rawBarcode || '').trim().toUpperCase();
            if (!barcode) return;
            const rule = getRecycleRuleForBarcode(barcode);
            const prevRecord = next[barcode] || { barcode, usage_count: 0, first_used_at: new Date().toISOString(), lifecycle_status: 'in_plant' };
            const baseRecord = {
              ...prevRecord,
              barcode,
              type_name: rule?.type_name || prevRecord.type_name || 'Unconfigured',
              barcode_prefix: rule?.barcode_prefix || prevRecord.barcode_prefix || '',
              max_uses: Number(rule?.max_uses || prevRecord.max_uses || 0),
              warning_uses: Number(rule?.warning_uses || prevRecord.warning_uses || 0),
            };
            next[barcode] = typeof updater === 'function' ? updater(baseRecord, rule) : baseRecord;
          });
          return next;
        });
      };

      const markReusableContainersInPlant = (barcodes = []) => {
        const now = new Date().toISOString();
        upsertReusableContainerRecords(barcodes, (baseRecord) => ({
          ...baseRecord,
          lifecycle_status: 'in_plant',
          last_returned_at: now,
        }));
      };

      const markReusableContainersReadyToShip = (barcodes = [], batchNo = '') => {
        const now = new Date().toISOString();
        upsertReusableContainerRecords(barcodes, (baseRecord) => ({
          ...baseRecord,
          lifecycle_status: 'ready_to_ship',
          current_batch_no: batchNo || baseRecord.current_batch_no || '',
          last_step5_completed_at: now,
        }));
      };

      const recordReusableContainerShipment = (items = []) => {
        if (!Array.isArray(items) || items.length === 0) return;
        const now = new Date().toISOString();
        upsertReusableContainerRecords(items.map(item => item?.barcode || item?.product_barcode || item), (baseRecord) => {
          const item = items.find(entry => String(entry?.barcode || entry?.product_barcode || entry).trim().toUpperCase() === String(baseRecord.barcode || '').trim().toUpperCase()) || {};
          return {
            ...baseRecord,
            usage_count: Number(baseRecord.usage_count || 0) + 1,
            lifecycle_status: 'at_customer',
            current_batch_no: item.batch_no || baseRecord.current_batch_no || '',
            last_shipped_at: now,
            last_used_at: now,
          };
        });
      };

      const getRecycleFlowMeta = (flowKey) => {
        switch (flowKey) {
          case 'ready_to_ship':
            return { key: 'ready_to_ship', label: t.recycleFlowReady, className: 'flow-ready' };
          case 'at_customer':
            return { key: 'at_customer', label: t.recycleFlowCustomer, className: 'flow-customer' };
          case 'in_plant':
            return { key: 'in_plant', label: t.recycleFlowPlant, className: 'flow-plant' };
          default:
            return { key: 'unknown', label: t.recycleFlowUnknown, className: 'flow-unknown' };
        }
      };

      const recycleRows = Object.values(recycleUsageMap)
        .map(record => {
          const rule = getRecycleRuleForBarcode(record.barcode);
          if (!rule) return null;
          const effectiveRule = { ...rule };
          const status = getRecycleStatusMeta(Number(record.usage_count || 0), effectiveRule);
          const remaining = Math.max(Number(effectiveRule.max_uses || 0) - Number(record.usage_count || 0), 0);
          return {
            ...record,
            type_name: effectiveRule?.type_name || record.type_name || 'Unconfigured',
            barcode_prefix: effectiveRule?.barcode_prefix || record.barcode_prefix || '-',
            max_uses: effectiveRule?.max_uses || '-',
            warning_uses: effectiveRule?.warning_uses || '-',
            remaining,
            status,
            flow: getRecycleFlowMeta(record.lifecycle_status)
          };
        })
        .filter(Boolean)
        .filter(row => {
          const q = recycleSearch.trim().toUpperCase();
          if (!q) return true;
          return String(row.barcode || '').toUpperCase().includes(q) || String(row.type_name || '').toUpperCase().includes(q);
        })
        .sort((a, b) => {
          const order = { limit: 0, warning: 1, normal: 2 };
          const byStatus = (order[a.status.key] ?? 9) - (order[b.status.key] ?? 9);
          if (byStatus !== 0) return byStatus;
          return String(b.last_used_at || '').localeCompare(String(a.last_used_at || ''));
        });

      const hasLifecycleRules = activeRecycleRules.length > 0;

      const recycleSummary = {
        tracked: recycleRows.length,
        warning: recycleRows.filter(row => row.status.key === 'warning').length,
        limit: recycleRows.filter(row => row.status.key === 'limit').length,
      };

      const getContainerCycleMeta = (barcode) => {
        const code = String(barcode || '').trim().toUpperCase();
        if (!code) return null;
        const record = recycleUsageMap[code];
        const rule = getRecycleRuleForBarcode(code) || (record?.max_uses ? record : null);
        if (!rule && !record) return null;
        const usage = Number(record?.usage_count || 0);
        const maxUses = Number(rule?.max_uses || record?.max_uses || 0);
        const status = getRecycleStatusMeta(usage, rule || record);
        return { usage, maxUses, status, remaining: maxUses ? Math.max(maxUses - usage, 0) : null };
      };

      const getStep3WeightSafetyMeta = (container, batchForm) => {
        if (!container) return null;
        const empty = Number(container.empty_weight || 0);
        const filling = Number(container.filling_weight || 0);
        if (!empty || !filling) return null;
        const net = Number((filling - empty).toFixed(3));
        const target = Number(batchForm?.target_weight || container.setting_weight || 0);
        const tolerance = Number(batchForm?.weight_tolerance || 0.15);
        const hasTarget = target > 0;
        const deviation = hasTarget ? Math.abs(net - target) : 0;
        const warning = hasTarget ? deviation > (target * tolerance) : false;
        return { net, target, tolerance, warning };
      };

      const handleSaveRecycleRule = async () => {
        const typeName = recycleRuleForm.type_name.trim();
        const prefix = recycleRuleForm.barcode_prefix.trim().toUpperCase();
        const maxUses = Number(recycleRuleForm.max_uses);
        const warningUses = Number(recycleRuleForm.warning_uses);
        if (!typeName || !prefix || maxUses < 1 || warningUses < 0 || warningUses > maxUses) {
          return showAlert(lang === 'zh' ? '請確認回收桶種類、前綴與使用次數設定是否正確。' : 'Please check the reusable container type, prefix, and usage limits.');
        }

        const { data: existing, error: lookupError } = await supabase
          .from('recycled_container_rules')
          .select('id')
          .eq('barcode_prefix', prefix)
          .limit(1);

        if (lookupError) {
          console.error('Lookup recycle rule failed:', lookupError);
          return showAlert((lang === 'zh' ? '儲存規則失敗：' : 'Save rule failed: ') + lookupError.message);
        }

        let writeError = null;
        if (Array.isArray(existing) && existing.length > 0) {
          const { error } = await supabase
            .from('recycled_container_rules')
            .update({
              container_type: typeName,
              barcode_prefix: prefix,
              max_use_limit: maxUses,
              warning_threshold: warningUses,
              is_active: true
            })
            .eq('id', existing[0].id);
          writeError = error;
        } else {
          const { error } = await supabase
            .from('recycled_container_rules')
            .insert([{
              container_type: typeName,
              barcode_prefix: prefix,
              max_use_limit: maxUses,
              warning_threshold: warningUses,
              is_active: true
            }]);
          writeError = error;
        }

        if (writeError) {
          console.error('Save recycle rule failed:', writeError);
          return showAlert((lang === 'zh' ? '儲存規則失敗：' : 'Save rule failed: ') + writeError.message);
        }

        await fetchRecycleRules();
        setRecycleRuleForm({ type_name: '', barcode_prefix: '', max_uses: 10, warning_uses: 8 });
      };

      const handleDeleteRecycleRule = async (prefix) => {
        const normalizedPrefix = String(prefix || '').trim().toUpperCase();
        if (!normalizedPrefix) return;
        const { error } = await supabase
          .from('recycled_container_rules')
          .delete()
          .eq('barcode_prefix', normalizedPrefix);
        if (error) {
          console.error('Delete recycle rule failed:', error);
          return showAlert((lang === 'zh' ? '刪除規則失敗：' : 'Delete rule failed: ') + error.message);
        }
        await fetchRecycleRules();
      };

      const renderRecyclePage = () => (
        <div>
          <div className="card">
            <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:'12px', flexWrap:'wrap', marginBottom:'15px'}}>
              <h2 style={{margin:0}}>♻️ {t.recycleTitle}</h2>
              <div style={{display:'flex', gap:'10px', flexWrap:'wrap'}}>
                <div className="user-badge" style={{background:'#e8f5e9', color:'#2e7d32'}}>📦 {t.recycleSummaryTracked}: {recycleSummary.tracked}</div>
                <div className="user-badge" style={{background:'#fff3e0', color:'#ef6c00'}}>⚠️ {t.recycleSummaryWarning}: {recycleSummary.warning}</div>
                <div className="user-badge" style={{background:'#ffebee', color:'#c62828'}}>⛔ {t.recycleSummaryLimit}: {recycleSummary.limit}</div>
              </div>
            </div>
            <div className="mini-help">{t.recycleManageHint}</div>
          </div>

          <div className="recycle-grid">
            <div className="card recycle-card">
              <h3 style={{marginTop:0, color:'#0071e3'}}>{t.recycleSettings}</h3>
              <div className="mini-help">{t.recycleRuleHint}</div>
              <div style={{marginTop:'15px'}}>
                <label><strong>{t.recycleType}</strong></label>
                <input value={recycleRuleForm.type_name} onChange={e => setRecycleRuleForm(prev => ({...prev, type_name: e.target.value}))} placeholder={lang==='zh' ? '例如：AZT 回收桶' : 'e.g. AZT recycle drum'} />
                <label><strong>{t.recyclePrefix}</strong></label>
                <input value={recycleRuleForm.barcode_prefix} onChange={e => setRecycleRuleForm(prev => ({...prev, barcode_prefix: e.target.value.toUpperCase()}))} placeholder="AZT-" />
                <div className="form-grid">
                  <div>
                    <label><strong>{t.recycleMax}</strong></label>
                    <input type="number" min="1" value={recycleRuleForm.max_uses} onChange={e => setRecycleRuleForm(prev => ({...prev, max_uses: e.target.value}))} />
                  </div>
                  <div>
                    <label><strong>{t.recycleWarn}</strong></label>
                    <input type="number" min="0" value={recycleRuleForm.warning_uses} onChange={e => setRecycleRuleForm(prev => ({...prev, warning_uses: e.target.value}))} />
                  </div>
                </div>
                <button className="btn" style={{width:'100%', marginTop:'8px'}} onClick={handleSaveRecycleRule}>{t.recycleSaveRule}</button>
              </div>

              <div style={{marginTop:'20px'}}>
                {recycleRules.map(rule => (
                  <div key={rule.id} style={{padding:'12px', border:'1px solid #e0e0e0', borderRadius:'10px', marginBottom:'10px', background:'#fff'}}>
                    <div style={{display:'flex', justifyContent:'space-between', gap:'10px', alignItems:'center'}}>
                      <div>
                        <div style={{fontWeight:'bold', color:'#0071e3'}}>{rule.type_name}</div>
                        <div style={{fontSize:'13px', color:'#666'}}>{rule.barcode_prefix} · {t.recycleMax}: {rule.max_uses} · {t.recycleWarn}: {rule.warning_uses}</div>
                      </div>
                      <button className="btn btn-danger" style={{padding:'8px 12px'}} onClick={() => handleDeleteRecycleRule(rule.barcode_prefix)}>{t.recycleDeleteRule}</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {hasLifecycleRules && (
              <div className="card recycle-card">
                <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', gap:'12px', flexWrap:'wrap', marginBottom:'15px'}}>
                  <h3 style={{margin:0, color:'#0071e3'}}>{t.recycleTracked}</h3>
                  <input value={recycleSearch} onChange={e => setRecycleSearch(e.target.value)} placeholder={t.recycleSearch} style={{maxWidth:'280px', margin:0}} />
                </div>
                <div className="recycle-table-wrap history-table-container">
                  {recycleRows.length === 0 ? (
                    <div style={{padding:'40px', textAlign:'center', color:'#999'}}>{t.recycleNoData}</div>
                  ) : (
                    <table className="history-table" style={{minWidth:'980px'}}>
                      <thead>
                        <tr>
                          <th>{t.colBarcode}</th>
                          <th>{t.recycleType}</th>
                          <th>{t.recycleUsage}</th>
                          <th>{t.recycleMax}</th>
                          <th>{t.recycleRemaining}</th>
                          <th>{t.recycleStatus}</th>
                          <th>{t.recycleFlow}</th>
                          <th>{t.recycleLast}</th>
                          <th>{t.recycleShippedAt}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {recycleRows.map(row => (
                          <tr key={row.barcode}>
                            <td style={{fontWeight:'bold'}}>{row.barcode}</td>
                            <td>{row.type_name}</td>
                            <td>{row.usage_count}</td>
                            <td>{row.max_uses}</td>
                            <td>{row.remaining}</td>
                            <td><span className={`status-badge ${row.status.className}`}>{row.status.label}</span></td>
                            <td><span className={`flow-badge ${row.flow.className}`}>{row.flow.label}</span></td>
                            <td>{row.last_used_at ? new Date(row.last_used_at).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-US', {year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'}) : '-'}</td>
                            <td>{row.last_shipped_at ? new Date(row.last_shipped_at).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-US', {year:'numeric', month:'short', day:'numeric', hour:'2-digit', minute:'2-digit'}) : '-'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      );

      const handleLogin = async (e) => {
        e.preventDefault();
        const email = String(loginEmail || '').trim().toLowerCase();
        const password = String(loginPassword || '');
        if (!email || !password) return;

        const { error } = await supabase.auth.signInWithPassword({ email, password });

        if (error) {
          showAlert(`${t.msgInvalidUser}
${error.message}`);
          return;
        }

        setLoginPassword('');
      };

      const handleLogout = async () => {
         const { error } = await supabase.auth.signOut();
         if (error) console.error('Logout failed:', error);
         setAuthUser(null);
         setCurrentUser(null);
         setCurrentRole(null);
         setLoginEmail('');
         setLoginPassword('');
         localStorage.removeItem('wms_pendingItems'); localStorage.removeItem('wms_outboundAssignItems');
         setPendingItems([]); setOutboundAssignItems([]);
      };

      const writeHistory = async (records) => {
        try {
          const shelfMap = new Map((shelvesRef.current || []).map(s => [String(s.id || ''), s]));
          const payload = (Array.isArray(records) ? records : []).map((record) => {
            const shelfRow = record?.shelf_id ? shelfMap.get(String(record.shelf_id)) : null;
            const shelfCode = String(record?.shelf_code || getShelfCode(shelfRow || {}) || '').trim();
            const barcode = String(record?.barcode || record?.product_barcode || getShelfBarcode(shelfRow || {}) || '').trim().toUpperCase();
            const rawAction = String(record?.action || '').trim();
            const action = rawAction === 'inbound' ? 'assign' : rawAction || 'assign';
            return {
              shelf_code: shelfCode || null,
              barcode: barcode || null,
              action,
              operator_user_id: authUser?.id || null,
            };
          }).filter(row => row.shelf_code && row.barcode && row.action);

          if (payload.length === 0) return { error: null };
          const { error } = await supabase.from('shelf_history').insert(payload);
          if (error) console.error('History Log Error:', error);
          return { error };
        } catch (err) {
          console.error('History Log Error:', err);
          return { error: err };
        }
      };

      const assignBarcodeToShelf = async ({ shelf, barcode, batchNo = null, batchDate = null }) => {
        const payload = buildShelfOccupyPayload({
          barcode,
          batchNo,
          batchDate,
          materialCode: deriveMaterialCodeFromBarcode(barcode),
          operator: currentUser,
        });
        const { error } = await supabase.from('shelves').update(payload).eq('id', shelf.id);
        if (error) return { error };
        const historyResult = await writeHistory([{ shelf_id: shelf.id, action: 'assign', barcode }]);
        return { error: historyResult?.error || null };
      };

      const clearShelfAndWriteHistory = async ({ shelf, action, barcode, batchNo = null }) => {
        const { error } = await supabase.from('shelves').update(buildShelfClearPayload({ operator: currentUser })).eq('id', shelf.id);
        if (error) return { error };
        const historyResult = await writeHistory([{ shelf_id: shelf.id, action, barcode, batch_no: batchNo }]);
        return { error: historyResult?.error || null };
      };

      React.useEffect(() => {
        const ids = [...new Set([
          ...turnoverItems.map(item => String(item?.updated_by || '').trim()),
          ...prodBatches.flatMap(batch => [String(batch?.created_by || '').trim(), String(batch?.updated_by || '').trim()])
        ].filter(Boolean))];
        if (ids.length === 0) {
          setUserNameMap({});
          return;
        }
        let cancelled = false;
        (async () => {
          const { data, error } = await supabase
            .from('user_profiles')
            .select('user_id, display_name, email')
            .in('user_id', ids);
          if (cancelled) return;
          if (error) {
            console.error('Fetch user profiles failed:', error);
            return;
          }
          const next = {};
          for (const row of (data || [])) {
            const id = String(row?.user_id || '').trim();
            if (!id) continue;
            next[id] = String(row?.display_name || row?.email || id).trim();
          }
          setUserNameMap(prev => ({ ...prev, ...next }));
        })();
        return () => { cancelled = true; };
      }, [turnoverItems, prodBatches]);

      const fetchShelves = async () => {
        const { data, error } = await supabase.from('shelves').select('*').limit(10000).order('id', { ascending: true });
        if (error) {
          console.error('Fetch shelves failed:', error);
          return;
        }
        if (data) {
          setShelves(sortShelvesBySchema(data.map(normalizeShelfRow)));
        }
      };

      const fetchTurnover = async () => {
        const { data, error } = await supabase
          .from('turnover_inventory')
          .select('*')
          .order('created_at', { ascending: false });
        if (error) {
          console.error('Fetch turnover failed:', error);
          return;
        }
        const normalized = (data || []).map(normalizeTurnoverRow);
        setTurnoverItems(normalized);
        setSelectedTurnover(prev => prev.filter(id => normalized.some(item => item.id === id)));
      };

      const fetchMesData = async () => {
         const resBatches = await supabase.from('production_batches').select('*').order('created_at', { ascending: false });
         if (resBatches.data) setProdBatches(resBatches.data);
         const resContainers = await supabase.from('production_containers').select('*');
         const resMappings = await supabase.from('pallet_container_map').select('batch_no, container_barcode, created_at').eq('relation_stage', 'mes_batch');
         if (resContainers.data) {
           const mappingByBatch = new Map();
           for (const row of (resMappings.data || [])) {
             const batchNo = String(row?.batch_no || '').trim().toUpperCase();
             if (!batchNo) continue;
             if (!mappingByBatch.has(batchNo)) mappingByBatch.set(batchNo, []);
             mappingByBatch.get(batchNo).push(String(row?.container_barcode || '').trim().toUpperCase());
           }
           const hydrated = (resContainers.data || []).map((row, idx, arr) => {
             const batchNo = String(row?.batch_no || '').trim().toUpperCase();
             const batchRows = arr.filter(item => String(item?.batch_no || '').trim().toUpperCase() === batchNo);
             const position = batchRows.findIndex(item => item.id === row.id);
             const mappedCodes = mappingByBatch.get(batchNo) || [];
             const code = String(row?.container_barcode || row?.barcode || mappedCodes[position] || '').trim().toUpperCase();
             return mergeContainerProgress({ ...row, container_barcode: code }, batchNo);
           });
           setProdContainers(hydrated);
         }
      };

      const fetchDropdownOptions = async () => {
         const { data, error } = await supabase
           .from('app_dropdown_options')
           .select('*')
           .eq('is_active', true)
           .order('category', { ascending: true })
           .order('option_value', { ascending: true });
         if (error) {
           console.error('Fetch dropdown options failed:', error);
           return;
         }
         if (data) {
           setDropdownOptions((data || []).map(option => ({
             ...option,
             value: option.value || option.option_value || '',
             label_en: option.label_en || option.option_label_en || option.option_value || '',
             label_zh: option.label_zh || option.option_label_zh || option.option_value || ''
           })));
         }
      };

      function normalizePalletRulesRows(rows = []) {
         const normalizedRows = (Array.isArray(rows) ? rows : [])
           .map(rule => ({
             ...rule,
             barcode_prefix: String(rule?.barcode_prefix || '').replace(/[‐‑–—−]/g, '-').trim().toUpperCase(),
             child_count: Math.max(1, Number(rule?.child_count || 4) || 4),
             sort_order: Number(rule?.sort_order || 0)
           }))
           .filter(rule => !!rule.barcode_prefix)
           .sort((a, b) => String(b.barcode_prefix || '').length - String(a.barcode_prefix || '').length || Number(a.sort_order || 0) - Number(b.sort_order || 0));
         return normalizedRows.length > 0 ? normalizedRows : DEFAULT_PALLET_RULES;
      }

      const fetchPalletRules = async () => {
         const { data, error } = await supabase
           .from('pallet_barcode_rules')
           .select('*')
           .eq('is_active', true)
           .order('barcode_prefix', { ascending: true });
         if (error) {
           console.error('Fetch pallet rules failed:', error);
           setPalletRules(DEFAULT_PALLET_RULES);
           return DEFAULT_PALLET_RULES;
         }
         const nextRules = normalizePalletRulesRows((data || []).map((rule, index) => ({
           ...rule,
           child_count: rule.child_count || 4,
           sort_order: rule.sort_order || index + 1
         })));
         setPalletRules(nextRules);
         return nextRules;
      };

      const fetchMaterialMaster = async () => {
         const { data, error } = await supabase
           .from('material_master')
           .select('*')
           .eq('is_active', true)
           .order('material_code', { ascending: true });
         if (error) {
           console.error('Fetch material master failed:', error);
           return;
         }
         setMaterialMasterRows(data || []);
      };

      const fetchMaterialProcessSteps = async () => {
         const { data, error } = await supabase
           .from('material_process_steps')
           .select('*')
           .eq('is_active', true)
           .order('material_code', { ascending: true })
           .order('step_order', { ascending: true });
         if (error) {
           console.error('Fetch material process steps failed:', error);
           return;
         }
         setMaterialProcessRows(data || []);
      };

      const fetchRecycleRules = async () => {
        const { data, error } = await supabase
          .from('recycled_container_rules')
          .select('*')
          .eq('is_active', true)
          .order('container_type', { ascending: true });
        if (error) {
          console.error('Fetch recycle rules failed:', error);
          return;
        }
        const mapped = (data || []).map(rule => ({
          id: rule.id,
          type_name: rule.container_type,
          barcode_prefix: rule.barcode_prefix,
          max_uses: Number(rule.max_use_limit || 0),
          warning_uses: Number(rule.warning_threshold || 0)
        }));
        setRecycleRules(mapped);
      };

      const fetchWorkQueues = async () => {
        const { data, error } = await supabase
          .from('app_work_queue_items')
          .select('*')
          .in('status', ['active', 'pending'])
          .order('updated_at', { ascending: false });

        if (error) {
          console.error('Fetch work queues failed:', error);
          return;
        }

        const inbound = (data || [])
          .filter(row => row.queue_name === 'inbound_pending')
          .map(row => String(row.item_key || row.payload?.barcode || '').trim())
          .filter(Boolean);

        const outbound = (data || [])
          .filter(row => row.queue_name === 'outbound_assign')
          .map(row => {
            const payload = row.payload || {};
            return {
              id: payload.id || row.item_key,
              barcode: payload.barcode || row.item_key,
              batch_no: payload.batch_no || ''
            };
          })
          .filter(row => row.barcode);

        const inboundJson = JSON.stringify(inbound);
        const outboundJson = JSON.stringify(outbound);
        lastPendingSyncRef.current = inboundJson;
        lastOutboundAssignSyncRef.current = outboundJson;
        workQueueHydratedRef.current = true;
        setPendingItems(inbound);
        setOutboundAssignItems(outbound);
      };

      const fetchRecycleUsage = async () => {
        const { data, error } = await supabase
          .from('recycled_container_usage')
          .select('*')
          .order('updated_at', { ascending: false });

        if (error) {
          console.error('Fetch recycle usage failed:', error);
          return;
        }

        const mapped = {};
        (data || []).forEach(row => {
          const barcode = String(row.container_barcode || '').trim().toUpperCase();
          if (!barcode) return;
          mapped[barcode] = {
            barcode,
            usage_count: Number(row.use_count || 0),
            lifecycle_status: row.flow_status || 'in_plant',
            current_batch_no: row.batch_no || '',
            last_step5_completed_at: row.last_step5_at || '',
            last_shipped_at: row.last_shipped_at || '',
            last_used_at: row.last_shipped_at || row.last_step5_at || row.updated_at || row.created_at || '',
            first_used_at: row.created_at || '',
            last_returned_at: row.updated_at || ''
          };
        });

        const recycleJson = JSON.stringify(mapped);
        lastRecycleUsageSyncRef.current = recycleJson;
        recycleUsageHydratedRef.current = true;
        setRecycleUsageMap(mapped);
      };

      const upsertFinishedBatchToTurnover = async (batchNo, outboundBarcode, palletQtyMap = {}) => {
        const cleanBatchNo = String(batchNo || '').trim();
        if (!cleanBatchNo) return;
        const outboundBarcodes = Array.isArray(outboundBarcode)
          ? [...new Set(outboundBarcode.map(code => String(code || '').trim().toUpperCase()).filter(Boolean))]
          : [String(outboundBarcode || cleanBatchNo || '').trim().toUpperCase()].filter(Boolean);
        const effectiveBarcodes = outboundBarcodes.length > 0 ? outboundBarcodes : [cleanBatchNo.toUpperCase()];

        await supabase
          .from('turnover_inventory')
          .delete()
          .eq('batch_no', cleanBatchNo)
          .eq('item_type', 'batch');

        const payload = effectiveBarcodes.map(code => {
          const palletQty = Number(palletQtyMap?.[code] || 0);
          return buildTurnoverPayload({
            barcode: code,
            batchNo: cleanBatchNo,
            itemType: 'batch',
            flowStatus: 'assigned',
            notes: palletQty > 0 ? `MES Step 5 completed / qty=${palletQty}` : 'MES Step 5 completed',
            operatorUserId: authUser?.id || null,
          });
        });

        if (payload.length > 0) {
          await supabase.from('turnover_inventory').insert(payload);
        }
      };

      const getAvailableCategories = () => {
          const northOccupied = shelves.filter(s => getShelfWarehouse(s) === 'North Warehouse' && s.status === 'occupied' && getShelfBarcode(s));
          const counts = {};
          northOccupied.forEach(s => {
              const prefix = String(getShelfBarcode(s)).split('-')[0];
              counts[prefix] = (counts[prefix] || 0) + 1;
          });
          return counts;
      };

      const categoryCounts = getAvailableCategories();
      const availableCategories = Object.keys(categoryCounts).sort();
      
      // 🛡️ 無限迴圈防護：將陣列轉為字串作為依賴，防止 React 一直觸發 useEffect
      const availableCategoriesStr = JSON.stringify(availableCategories);

      React.useEffect(() => {
          if (availableCategories.length > 0 && !availableCategories.includes(transferCategory)) {
              setTransferCategory(availableCategories[0]);
          }
      }, [shelves, transferCategory, availableCategoriesStr]);

      const handleSmartSelectForTurnover = () => {
          if (!transferCategory || transferQty < 1) return;
          const alreadySelectedIds = inboundTransferSelected.map(s => s.id);
          const candidates = shelves.filter(s => getShelfWarehouse(s) === 'North Warehouse' && s.status === 'occupied' && getShelfBarcode(s) && String(getShelfBarcode(s)).startsWith(transferCategory + '-') && !alreadySelectedIds.includes(s.id));
          
          if (candidates.length === 0) return showAlert(lang === 'zh' ? `目前北邊倉庫沒有可用的 ${transferCategory} 了！` : `No available ${transferCategory} left in North Warehouse.`);
          
          candidates.sort((a, b) => {
              const dateA = a.batch_date ? new Date(a.batch_date) : new Date('9999-12-31');
              const dateB = b.batch_date ? new Date(b.batch_date) : new Date('9999-12-31');
              return dateA - dateB;
          });
          
          const toSelect = candidates.slice(0, parseInt(transferQty, 10));
          if (toSelect.length < parseInt(transferQty, 10)) showAlert(t.msgInsufficientStock.replace('{n}', toSelect.length));
          
          setInboundTransferSelected(prev => [...prev, ...toSelect]);
          setTransferQty(1);
      };

      const showWizardToast = (msg) => {
          setWizardToast(msg);
          if (wizardToastTimerRef.current) clearTimeout(wizardToastTimerRef.current);
          wizardToastTimerRef.current = setTimeout(() => setWizardToast(''), 3000);
      };

      const getCurrentContainerIndex = (step, containers = wizContainersRef.current) => {
         if (!containers || containers.length === 0) return -1;
         if (step === 'step2') return containers.findIndex(c => !c.step2_verified);
         if (step === 'step3') return containers.findIndex(c => !c.step3_saved);
         if (step === 'step4') return containers.findIndex(c => !c.step4_verified);
         if (step === 'step5') return containers.findIndex(c => !c.step5_verified);
         return 0;
      };

      const resetStep1SplitState = () => setStep1SplitState({ active: false, pallets: [], singles: [], current_pallet_barcode: '' });

      const getIncompleteSplitPallets = (splitState = step1SplitStateRef.current || { pallets: [] }) => (splitState.pallets || []).filter(p => (p.children || []).length < getRequiredChildCountForPallet(p));

      const getSelectedSplitPallet = (splitState = step1SplitStateRef.current || { pallets: [], current_pallet_barcode: '' }) => {
         const selectedCode = String(splitState.current_pallet_barcode || '').trim().toUpperCase();
         if (!selectedCode) return null;
         return (splitState.pallets || []).find(p => String(p.pallet_barcode || '').trim().toUpperCase() === selectedCode) || null;
      };

      const getActiveSplitPallet = (splitState = step1SplitStateRef.current || { pallets: [], current_pallet_barcode: '' }) => {
         const selected = getSelectedSplitPallet(splitState);
         if (selected && (selected.children || []).length < getRequiredChildCountForPallet(selected)) return selected;
         return null;
      };

      const processStep1PalletSplitScan = async (barcode) => {
         const normalized = String(barcode || '').trim().toUpperCase();
         if (!normalized) return;
         const splitState = step1SplitStateRef.current || { active: false, pallets: [], singles: [], current_pallet_barcode: '' };
         const incompletePallets = getIncompleteSplitPallets(splitState);
         if (incompletePallets.length === 0) {
            showWizardToast(lang === 'zh' ? '所有棧板都已拆分完成。' : 'All pallet splits are complete.');
            return;
         }

         if (isPalletBarcode(normalized)) {
            const matchedPallet = (splitState.pallets || []).find(p => String(p.pallet_barcode || '').trim().toUpperCase() === normalized);
            if (!matchedPallet) {
              showWizardToast(lang === 'zh' ? `❌ 這個棧板不在本次轉入清單：${normalized}` : `❌ This pallet is not in the current turnover list: ${normalized}`);
              return;
            }
            const required = getRequiredChildCountForPallet(matchedPallet);
            const currentCount = (matchedPallet.children || []).length;
            if (currentCount >= required) {
              showWizardToast(lang === 'zh' ? `⚠️ 棧板 ${normalized} 已完成拆分。請掃描下一個棧板。` : `⚠️ Pallet ${normalized} is already completed. Scan the next pallet.`);
              return;
            }
            setStep1SplitState(prev => ({ ...prev, current_pallet_barcode: normalized }));
            showWizardToast(lang === 'zh' ? `✅ 已選擇棧板 ${normalized}，請繼續掃描 ${required - currentCount} 個子包材。` : `✅ Pallet ${normalized} selected. Please scan ${required - currentCount} more child containers.`);
            return;
         }

         const activePallet = getActiveSplitPallet(splitState);
         if (!activePallet) {
            showWizardToast(lang === 'zh' ? '請先掃描棧板條碼，再掃描子包材。' : 'Scan a pallet barcode first, then scan child containers.');
            return;
         }

         const existingContainerCodes = new Set((wizContainersRef.current || []).map(c => String(c.container_barcode || '').trim().toUpperCase()).filter(Boolean));
         const scannedInOtherPallets = new Set((splitState.pallets || []).flatMap(p => p.children || []).map(code => String(code || '').trim().toUpperCase()).filter(Boolean));
         if (existingContainerCodes.has(normalized) || scannedInOtherPallets.has(normalized)) {
            showWizardToast(lang === 'zh' ? `⚠️ 此子包材已存在：${normalized}` : `⚠️ This child container is already added: ${normalized}`);
            return;
         }

         let nextCompletedPallet = null;
         const nextState = {
           ...splitState,
           pallets: (splitState.pallets || []).map(pallet => {
             if (pallet.pallet_barcode !== activePallet.pallet_barcode) return pallet;
             const nextChildren = [...(pallet.children || []), normalized];
             const updated = { ...pallet, children: nextChildren };
             if (nextChildren.length >= getRequiredChildCountForPallet(updated)) nextCompletedPallet = updated;
             return updated;
           })
         };

         if (nextCompletedPallet) {
           nextState.current_pallet_barcode = '';
         }

         const nextContainer = {
           turnover_id: activePallet.turnover_id,
           source_pallet_barcode: activePallet.pallet_barcode,
           container_barcode: normalized,
           ext_verified: true,
           step2_verified: false,
           step4_verified: false,
           step5_verified: false,
           empty_weight: '',
           setting_weight: '',
           filling_weight: '',
           step3_saved: false
         };

         setStep1SplitState(nextState);
         const updatedWizardContainers = [...(wizContainersRef.current || []), nextContainer];
         wizContainersRef.current = updatedWizardContainers;
         setWizContainers(updatedWizardContainers);
         markReusableContainersInPlant([normalized]);

         if (nextCompletedPallet) {
           try {
             await persistPalletContainerMap({ palletBarcode: nextCompletedPallet.pallet_barcode, containerBarcodes: nextCompletedPallet.children, relationStage: 'inbound_bundle' });
           } catch (error) {
             showAlert(error.message || (lang === 'zh' ? '棧板對應儲存失敗。' : 'Failed to save pallet mapping.'));
             return;
           }
         }

         const requiredCount = getRequiredChildCountForPallet(activePallet);
         const count = ((nextCompletedPallet && nextCompletedPallet.children.length) || ((activePallet.children || []).length + 1));
         if (nextCompletedPallet) {
            showWizardToast(lang === 'zh'
              ? `✅ 棧板 ${nextCompletedPallet.pallet_barcode} 已完成，共 ${requiredCount} 個子包材。請掃描下一個棧板條碼。`
              : `✅ Pallet ${nextCompletedPallet.pallet_barcode} completed with ${requiredCount} child containers. Scan the next pallet barcode.`);
         } else {
            showWizardToast(lang === 'zh'
              ? `✅ 已加入子包材 ${normalized} 至棧板 ${activePallet.pallet_barcode} (${count}/${requiredCount})`
              : `✅ Added child container ${normalized} to pallet ${activePallet.pallet_barcode} (${count}/${requiredCount})`);
         }
      };

      const processWizardScan = async (barcode) => {
         if (!barcode) return;
         const currentStep = wizardRef.current.step;
         const updatedContainers = [...wizContainersRef.current];
         const upperBarcode = String(barcode).trim().toUpperCase();
         const isTurnoverExternalCleaning = wizardSourceRef.current === 'turnover_step1' && currentStep === 1;
         const isMesVerifyStep = ['step2', 'step4', 'step5', 2, 4, 5].includes(currentStep);

         if (!isTurnoverExternalCleaning && !isMesVerifyStep) return;

         const matchedIdx = updatedContainers.findIndex(c => String(c.container_barcode || '').trim().toUpperCase() === upperBarcode);
         if (matchedIdx === -1) {
             showWizardToast(lang === 'zh' ? `❌ 查無此桶號: ${barcode}` : `❌ Container not found: ${barcode}`);
             return;
         }

         const matchedContainer = updatedContainers[matchedIdx];
         const stepField = (wizardSourceRef.current === 'turnover_step1' && currentStep === 1)
           ? 'ext_verified'
           : (currentStep === 'step2' || currentStep === 2) ? 'step2_verified'
           : (currentStep === 'step4' || currentStep === 4) ? 'step4_verified'
           : 'step5_verified';
         const stepLabel = (wizardSourceRef.current === 'turnover_step1' && currentStep === 1)
           ? (lang === 'zh' ? 'External Cleaning 驗證' : 'External Cleaning Verification')
           : (currentStep === 'step2' || currentStep === 2) ? (lang === 'zh' ? '內部清洗驗證' : 'Int. Cleaning Verification')
           : (currentStep === 'step4' || currentStep === 4) ? 'Dump Test' : 'Packaging';

         if (matchedContainer[stepField]) {
             showWizardToast(lang === 'zh' ? `⚠️ ${stepLabel} 已完成: ${barcode}` : `⚠️ ${stepLabel} already completed: ${barcode}`);
             return;
         }

         if (stepField === 'step5_verified') {
             const currentPackagingPallet = String(wizFormRef.current?.packaging_pallet_barcode || '').trim().toUpperCase();
             if (!currentPackagingPallet) {
               showWizardToast(lang === 'zh' ? '⚠️ 請先輸入新的棧板號碼。' : '⚠️ Please enter a new pallet barcode first.');
               return;
             }
             const currentAssignments = { ...(wizFormRef.current?.packaging_pallet_assignments || {}) };
             const currentAssignedPallet = String(currentAssignments[matchedContainer.container_barcode] || '').trim().toUpperCase();
             const currentPalletCount = Object.values(currentAssignments).filter(code => String(code || '').trim().toUpperCase() === currentPackagingPallet).length;
             if (!currentAssignedPallet && currentPalletCount >= 4) {
               showWizardToast(lang === 'zh' ? `⚠️ 棧板 ${currentPackagingPallet} 已滿 4 桶，請更換下一個新棧板。` : `⚠️ Pallet ${currentPackagingPallet} is full (4 containers). Please switch to the next pallet.`);
               return;
             }
             currentAssignments[matchedContainer.container_barcode] = currentPackagingPallet;
             const nextPalletCount = Object.values(currentAssignments).filter(code => String(code || '').trim().toUpperCase() === currentPackagingPallet).length;
             setWizForm(prev => ({
               ...prev,
               packaging_pallet_assignments: currentAssignments,
               packaging_pallet_barcode: nextPalletCount >= 4 ? '' : currentPackagingPallet
             }));
             wizFormRef.current = {
               ...(wizFormRef.current || {}),
               packaging_pallet_assignments: currentAssignments,
               packaging_pallet_barcode: nextPalletCount >= 4 ? '' : currentPackagingPallet
             };
         }

         updatedContainers[matchedIdx][stepField] = true;
         if (matchedContainer.id && stepField !== 'ext_verified') {
             upsertMesProgress({ batchNo: wizardRef.current.batchNo, containerBarcode: matchedContainer.container_barcode, patch: { [stepField]: true } });
         }

         setWizContainers(updatedContainers);
         if (stepField === 'step5_verified') {
           const assignedPallet = String((wizFormRef.current?.packaging_pallet_assignments || {})[matchedContainer.container_barcode] || '').trim().toUpperCase();
           const assignedCount = Object.values(wizFormRef.current?.packaging_pallet_assignments || {}).filter(code => String(code || '').trim().toUpperCase() === assignedPallet).length;
           showWizardToast(assignedCount >= 4
             ? (lang === 'zh' ? `✅ Packaging 驗證成功: ${barcode}，棧板 ${assignedPallet} 已滿 4 桶，請掃描下一個新棧板。` : `✅ Packaging verified: ${barcode}. Pallet ${assignedPallet} reached 4 containers. Please scan the next pallet.`)
             : (lang === 'zh' ? `✅ ${stepLabel} 驗證成功: ${barcode}` : `✅ ${stepLabel} verified: ${barcode}`));
         } else {
           showWizardToast(lang === 'zh' ? `✅ ${stepLabel} 驗證成功: ${barcode}` : `✅ ${stepLabel} verified: ${barcode}`);
         }
         if (stepField !== 'ext_verified') fetchMesData();
      };

      const processStep3Scan = (barcode) => {
         if (!barcode) return;
         const upperBarcode = String(barcode).toUpperCase();
         const matched = wizContainersRef.current.find(c => String(c.container_barcode).toUpperCase() === upperBarcode);
         if (!matched) {
            showWizardToast(lang === 'zh' ? `❌ 查無此桶號: ${barcode}` : `❌ Container not found: ${barcode}`);
            return;
         }
         setStep3ActiveBarcode(matched.container_barcode);
         if (matched.step3_saved) showWizardToast(lang === 'zh' ? `⚠️ 已填寫: ${barcode}` : `⚠️ Already saved: ${barcode}`);
         else showWizardToast(lang === 'zh' ? `✅ 已選取桶號: ${barcode}` : `✅ Container selected: ${barcode}`);
      };

      const getWizardStepBlockReason = (step = wizardRef.current.step, form = wizFormRef.current || {}) => {
         const formData = form || {};
         if (step === 1) {
            const required = ['batch_no', 'specific_customer'];
            if (required.some(key => !String(formData[key] || '').trim())) return lang === 'zh' ? '請先完成本步所有必填欄位。' : 'Please complete all required fields in this step first.';
         }
         if (step === 2) {
            if (!String(formData.cleaning_line || '').trim()) return lang === 'zh' ? '請先選擇 Cleaning Line，才能掃描桶號。' : 'Please select the cleaning line before scanning containers.';
         }
         if (step === 3) {
            if (!String(formData.work_order || '').trim() || !String(formData.gun_number || '').trim()) return lang === 'zh' ? '請先輸入 Work Order 與 Gun Number，才能掃描桶號。' : 'Please enter the work order and gun number before scanning containers.';
         }
         return '';
      };

      const handleIncomingWizardBarcode = async (barcode) => {
         const scanned = String(barcode || '').trim();
         if (!scanned) return;
         const blockReason = getWizardStepBlockReason(wizardRef.current.step, wizFormRef.current);
         if (blockReason) {
            showAlert(blockReason);
            return;
         }
         const splitState = step1SplitStateRef.current || { active: false, pallets: [], current_pallet_barcode: '' };
         const hasPendingPalletSplit = wizardSourceRef.current === 'turnover_step1' && wizardRef.current.step === 1 && getIncompleteSplitPallets(splitState).length > 0;
         if (hasPendingPalletSplit) await processStep1PalletSplitScan(scanned);
         else if (wizardRef.current.step === 'step3') processStep3Scan(scanned);
         else await processWizardScan(scanned);
      };

      const handleWizardFormSubmit = async (e) => {
         e.preventDefault();
         await handleIncomingWizardBarcode(wizardScanInput);
         setWizardScanInput('');
      };

      const handleSmartScan = (barcodeToSearch) => {
        const queryBarcode = String(barcodeToSearch).trim();
        if (viewRef.current === 'outbound') {
           let availableShelves = shelvesRef.current.filter(s => s.status === 'occupied' && !outPendingRef.current.find(p => p.id === s.id) && s.warehouse === 'South Warehouse');
           let matching = availableShelves.filter(s => String(s.batch_no) === queryBarcode || String(s.product_barcode) === queryBarcode);
           
           if (matching.length > 0) {
               setOutboundPending(prev => {
                   const newArr = [...prev, ...matching];
                   newArr.sort((a, b) => {
                       const za = a.zone || ''; const zb = b.zone || '';
                       if(za !== zb) return za.localeCompare(zb);
                       const ra = parseInt(a.row_idx, 10) || 0; const rb = parseInt(b.row_idx, 10) || 0;
                       if(ra !== rb) return ra - rb;
                       const ca = parseInt(a.col_idx, 10) || 0; const cb = parseInt(b.col_idx, 10) || 0;
                       return ca - cb;
                   });
                   return newArr;
               });
               setActiveZone(matching[0].zone);
           } else {
               const alreadySelected = outPendingRef.current.some(p => String(p.batch_no) === queryBarcode || String(p.product_barcode) === queryBarcode);
               if (!alreadySelected) setOutboundNotFound(prev => prev.includes(queryBarcode) ? prev : [...prev, queryBarcode]);
           }
        } else {
           const existingBarcodes = [
             ...shelvesRef.current.filter(s => s.status === 'occupied' && s.product_barcode).map(s => String(s.product_barcode)),
             ...turnoverRef.current.map(t => String(t.product_barcode)),
             ...pendingItemsRef.current,
             ...outAssignRef.current.map(i => String(i.barcode)) 
           ];
           
           if (existingBarcodes.includes(queryBarcode)) return showAlert(t.msgDupSingle.replace('{bc}', queryBarcode)); 
           
           setPendingItems(prev => prev.includes(queryBarcode) ? prev : [...prev, queryBarcode]);
           setSelectedPending(queryBarcode);
           if (viewRef.current !== 'inbound') { setCurrentView('inbound'); setActiveWarehouse('North Warehouse'); }
        }
      };

      React.useEffect(() => {
        if (!currentUser) return; // 💡 防呆：登入後才掛載監聽
        fetchShelves(); fetchTurnover(); fetchMesData(); fetchDropdownOptions(); fetchPalletRules(); fetchMaterialMaster(); fetchMaterialProcessSteps(); fetchRecycleRules(); fetchWorkQueues(); fetchRecycleUsage();
        const channel = supabase.channel('custom-all-channel')
          .on('postgres_changes', { event: '*', schema: 'public', table: 'shelves' }, () => { fetchShelves(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'turnover_inventory' }, () => { fetchTurnover(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'production_batches' }, () => { fetchMesData(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'production_containers' }, () => { fetchMesData(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'app_dropdown_options' }, () => { fetchDropdownOptions(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'pallet_barcode_rules' }, () => { fetchPalletRules(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'material_master' }, () => { fetchMaterialMaster(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'material_process_steps' }, () => { fetchMaterialProcessSteps(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'recycled_container_rules' }, () => { fetchRecycleRules(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'app_work_queue_items' }, () => { fetchWorkQueues(); })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'recycled_container_usage' }, () => { fetchRecycleUsage(); })
          .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cloud_scanner' }, (payload) => {
             if (payload.new.operator === currentUser && viewRef.current !== 'zebra') {
                if (wizardRef.current.isOpen) handleIncomingWizardBarcode(payload.new.barcode);
                else handleSmartScan(payload.new.barcode);
                supabase.from('cloud_scanner').delete().eq('id', payload.new.id).then();
             }
          }).subscribe();
        return () => supabase.removeChannel(channel);
      }, [currentUser]); 

      const handleZebraSubmit = async (e) => {
         e.preventDefault(); const bc = zebraInput.trim(); if (!bc) return;
         await supabase.from('cloud_scanner').insert([{ barcode: bc, operator: currentUser }]);
         setZebraToast(t.zebraSent.replace('{bc}', bc)); setZebraInput('');
         setTimeout(() => setZebraToast(''), 2000);
      };

      React.useEffect(() => {
        if (!currentUser || currentView === 'zebra') return; 
        let buffer = ''; let timer;
        const handleKeyDown = (e) => {
          if (e.ctrlKey || e.altKey || e.metaKey) return;
          if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return; 
          if (modal.isOpen) return;
          
          if (e.key === 'Enter') {
            const bc = buffer.trim();
            if (bc) {
               e.preventDefault(); 
               if (wizardRef.current.isOpen) handleIncomingWizardBarcode(bc);
               else handleSmartScan(bc);
            }
            buffer = ''; return;
          }
          if (e.key.length === 1 && /[a-zA-Z0-9\-\_]/.test(e.key)) {
            buffer += e.key; 
            clearTimeout(timer); 
            timer = setTimeout(() => { buffer = ''; }, 500); 
          }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
      }, [currentView, currentUser, modal.isOpen]);


      const handleWarehouseReturnToInbound = () => {
         if (selectedWarehouseRaw.length === 0) return;
         const count = selectedWarehouseRaw.length;
         const msg = lang === 'zh'
           ? (lang === 'zh' ? `確定將 ${count} 個周轉倉空包材退回 Inbound 待上架清單嗎？` : `Return ${count} turnover empty containers back to the Inbound pending list?`)
           : `Return ${count} turnover item(s) back to the Inbound pending list?`;
         showConfirm(msg, async () => {
            const ids = selectedWarehouseRaw.map(row => row.id);
            const barcodes = selectedWarehouseRaw.map(row => row.code).filter(Boolean);
            if (ids.length > 0) {
              await supabase.from('turnover_inventory').delete().in('id', ids);
            }
            setPendingItems(prev => Array.from(new Set([...barcodes, ...prev])));
            setSelectedWarehouseTurnover(prev => prev.filter(key => !selectedWarehouseRaw.some(row => row.rowKey === key)));
            fetchTurnover();
            setCurrentView('inbound');
            setActiveWarehouse('North Warehouse');
            showAlert(t.msgAutoSuccess);
         });
      };

      const handleWarehouseCompleteStep1 = async () => {
         if (selectedWarehouseStep1.length === 0) return;
         const items = selectedWarehouseStep1;
         const freshPalletRules = await fetchPalletRules();
         const rawCodes = items.map(i => normalizeBarcodeForRuleMatch(i.code)).filter(Boolean);
         const palletItems = items.filter(i => isPalletBarcode(i.code, freshPalletRules));
         const singleItems = items.filter(i => !isPalletBarcode(i.code, freshPalletRules));
         const expandedCodes = singleItems.map(i => normalizeBarcodeForRuleMatch(i.code)).filter(Boolean);

         const selectedMaterialCodes = [...new Set(items.map(i => String(i.material_code || '').trim()).filter(Boolean))];
         if (selectedMaterialCodes.length > 1) {
           showAlert(lang === 'zh' ? '不能同時選取不同包材代號的桶。請一次只處理同一種包材。' : 'You cannot process mixed material codes together. Please select only one material type at a time.');
           return;
         }

         if (singleItems.length > 0) {
           const derivedMaterialCode = deriveSingleMaterialCodeFromBarcodes(expandedCodes);
           if (derivedMaterialCode === '__MIXED__') {
             showAlert(lang === 'zh' ? '不能同時選取不同包材代號的桶。請一次只處理同一種包材。' : 'You cannot process mixed material codes together. Please select only one material type at a time.');
             return;
           }
         }

         if (expandedCodes.length > 0) markReusableContainersInPlant(expandedCodes);
         resetStep1SplitState();
         setWizardSource('turnover_step1');
         const defaultMaterialCode = selectedMaterialCodes[0] || deriveSingleMaterialCodeFromBarcodes(expandedCodes) || (materialMasterRows[0]?.material_code) || 'AED';
         setWizForm({ batch_no: '', manufacturer: '', material_style: '', specific_customer: '', others: '', material_code: defaultMaterialCode, source_pallet_barcode: palletItems.length === 1 ? String(palletItems[0].code || '').trim().toUpperCase() : '', packaging_pallet_barcode: '' });
         setWizContainers(expandedCodes.map((code, idx) => ({
           turnover_id: singleItems[idx]?.id || items[0]?.id,
           source_pallet_barcode: '',
           container_barcode: code,
           ext_verified: false,
           step2_verified: false,
           step4_verified: false,
           step5_verified: false,
           empty_weight: '',
           setting_weight: '',
           filling_weight: '',
           step3_saved: false
         })));
         setStep1SplitState({
           active: palletItems.length > 0,
           singles: expandedCodes,
           current_pallet_barcode: '',
           pallets: palletItems.map(item => ({
             turnover_id: item.id,
             pallet_barcode: normalizeBarcodeForRuleMatch(item.code),
             children: [],
             required_child_count: getPalletChildCount(item.code, freshPalletRules)
           }))
         });
         setWizard({ isOpen: true, batchNo: null, step: 1 });
         setStep3ActiveBarcode('');
         setWizardScanInput('');
         setWizardToast(palletItems.length > 0
           ? (lang === 'zh' ? `已偵測到棧板代號，請先拆分棧板內包材。系統會依資料庫規則判斷每個棧板需要掃描幾個子包材。` : `Pallet barcode detected. Please split the pallet first. Required child count is controlled by database rules.`)
           : '');
      };

      const handleWarehouseAdvanceToOutbound = () => {
         if (selectedWarehouseCompleted.length === 0) return;
         const count = selectedWarehouseCompleted.length;
         const msg = lang === 'zh'
           ? (lang === 'zh' ? `確定將 ${count} 個已完成批號轉入 Outbound 待上架清單嗎？` : `Move ${count} completed items into the Outbound pending list?`)
           : `Advance ${count} completed batch(es) to the Outbound staging list?`;
         showConfirm(msg, async () => {
            let assigns = [];
            for (const row of selectedWarehouseCompleted) {
              const cList = prodContainers.filter(c => c.batch_no === row.batch_no);
              if (row.outboundBarcode && row.outboundBarcode !== row.batch_no) {
                assigns.push({ id: `${Date.now()}-${Math.floor(Math.random() * 100000)}-${row.outboundBarcode}`, barcode: row.outboundBarcode, batch_no: row.batch_no, unit_type: 'pallet' });
              } else {
                assigns.push(...cList.map(c => ({ id: `${Date.now()}-${Math.floor(Math.random() * 100000)}-${c.container_barcode}`, barcode: c.container_barcode, batch_no: row.batch_no, unit_type: 'container' })));
              }
              await supabase.from('production_batches').update({ status: 'completed', updated_by: (authUser?.id || null) }).eq('batch_no', row.batch_no);
              if (row.turnoverId) {
                await supabase.from('turnover_inventory').update({ flow_status: 'assigned', notes: 'Advanced to outbound by warehouse' }).eq('id', row.turnoverId);
              } else {
                await supabase.from('turnover_inventory').update({ flow_status: 'assigned', notes: 'Advanced to outbound by warehouse' }).eq('batch_no', row.batch_no).eq('item_type', 'batch');
              }
            }
            setOutboundAssignItems(prev => [...prev, ...assigns]);
            setSelectedWarehouseTurnover(prev => prev.filter(key => !selectedWarehouseCompleted.some(row => row.rowKey === key)));
            await fetchMesData();
            await fetchTurnover();
            setCurrentView('outbound');
            setActiveWarehouse('South Warehouse');
            showAlert(t.msgAutoSuccess);
         });
      };

      const handleCreateBatch = () => {
         if (selectedTurnover.length === 0) return showAlert(t.msgSelectFirst);
         const items = turnoverItems.filter(i => selectedTurnover.includes(i.id));
         markReusableContainersInPlant(items.map(i => i.product_barcode));
         setWizardSource('mes');
         setWizForm({ batch_no: '', manufacturer: '', material_style: '', specific_customer: '', others: '', material_code: (materialMasterRows[0]?.material_code) || 'AED', source_pallet_barcode: '', packaging_pallet_barcode: '' });
         setWizContainers(items.map(i => ({ 
             container_barcode: i.product_barcode, step2_verified: false, step4_verified: false, step5_verified: false,
             empty_weight: '', setting_weight: '', filling_weight: '', step3_saved: false
         })));
         setWizard({ isOpen: true, batchNo: null, step: 1 });
         setStep3ActiveBarcode('');
         setWizardScanInput(''); setWizardToast('');
      };

      const handleStartMesFromPending = async () => {
         if (selectedMesPending.length === 0) return showAlert(t.msgSelectFirst);
         const { error } = await supabase
           .from('production_batches')
           .update({ status: 'in_progress', updated_by: (authUser?.id || null) })
           .in('batch_no', selectedMesPending);
         if (error) {
           console.error('Start MES failed:', error);
           showAlert(error.message || 'Start MES failed');
           return;
         }
         setSelectedMesPending([]);
         await fetchMesData();
      };

      const handleOpenEbr = (batch) => {
         const cList = prodContainers.filter(c => c.batch_no === batch.batch_no);
         setWizardSource('mes');
         setWizForm({ ...batch, material_code: batch.material_code || (materialMasterRows[0]?.material_code) || 'AED', packaging_pallet_barcode: batch.product_barcode && batch.product_barcode !== batch.batch_no ? batch.product_barcode : (batch.packaging_pallet_barcode || '') });
         setWizContainers(cList.map(c => { const merged = mergeContainerProgress(c, batch.batch_no); return { ...merged, step3_saved: !!(merged.empty_weight && merged.setting_weight && merged.filling_weight) }; }));
         let resumeStep = getResumeWizardStep(batch, cList);
         setWizard({ isOpen: true, batchNo: batch.batch_no, step: resumeStep });
         setStep3ActiveBarcode('');
         setWizardScanInput(''); setWizardToast('');
      };

      const handleWizardSaveNext = async () => {
         const step = wizard.step;
         const bNo = wizForm.batch_no?.trim();
         const currentWizContainers = [...(wizContainersRef.current || [])];
         const derivedContainersMaterialCode = deriveSingleMaterialCodeFromBarcodes(currentWizContainers.map(c => c.container_barcode));
         const activeMaterialCode = (wizardSource === 'turnover_step1' && derivedContainersMaterialCode && derivedContainersMaterialCode !== '__MIXED__')
           ? derivedContainersMaterialCode
           : ((wizForm.material_code || wizard.batchNo) ? (wizForm.material_code || prodBatches.find(b => b.batch_no === wizard.batchNo)?.material_code) : wizForm.material_code);
         const currentMaterialCode = activeMaterialCode || (materialMasterRows[0]?.material_code) || 'AED';

         if (step === 1) {
             if (!bNo) return showAlert(t.msgEnterBatch);
             if (!String(wizForm.material_code || '').trim()) return showAlert(lang === 'zh' ? '請先選擇包材類型。' : 'Please select a material type first.');
                          if (!wizard.batchNo) {
                 if (currentWizContainers.length === 0) {
                     return showAlert(lang === 'zh' ? '目前沒有可帶入 MES 的包材，請先完成棧板拆分或確認包材清單。' : 'There are no containers ready for MES yet. Please complete pallet splitting or verify the container list first.');
                 }
                 const firstMesStatus = getFirstMesStatus(currentMaterialCode);
                 const actorUserId = authUser?.id || null;
                 const batchPayload = {
                     batch_no: bNo,
                     material_code: currentMaterialCode,
                     status: 'released',
                     planned_qty: currentWizContainers.length,
                     actual_qty: 0,
                     unit: 'ea',
                     created_by: actorUserId,
                     updated_by: actorUserId,
                     version: 1
                 };
                 const { data: createdBatchRow, error: batchInsertError } = await supabase
                  .from('production_batches')
                  .insert([batchPayload])
                  .select('id, batch_no')
                  .single();
                 if (batchInsertError || !createdBatchRow?.id) {
                   console.error('Create production batch failed:', batchInsertError, batchPayload, createdBatchRow);
                   showAlert(batchInsertError?.message || (lang === 'zh' ? '建立 production batch 失敗。' : 'Failed to create production batch.'));
                   return;
                 }

                 const createdBatchId = createdBatchRow.id;
                 const cRecords = currentWizContainers.map(c => ({
                   batch_id: createdBatchId,
                   batch_no: bNo,
                   barcode: String(c.container_barcode || c.barcode || '').trim().toUpperCase(),
                   material_code: currentMaterialCode,
                   mes_status: firstMesStatus,
                   quantity: Number(c.quantity || 1),
                   unit: String(c.unit || 'ea').trim() || 'ea',
                   is_active: true,
                   created_by: actorUserId,
                   updated_by: actorUserId,
                   version: 1
                 })).filter(row => row.barcode);
                 const { error: containerInsertError } = await supabase.from('production_containers').insert(cRecords);
                 if (containerInsertError) {
                   console.error('Create production containers failed:', containerInsertError, cRecords);
                   await supabase.from('production_batches').delete().eq('batch_no', bNo);
                   showAlert(containerInsertError.message || (lang === 'zh' ? '建立 production containers 失敗。' : 'Failed to create production containers.'));
                   return;
                 }
                 try {
                   await persistPalletContainerMap({ palletBarcode: bNo, batchNo: bNo, relationStage: 'mes_batch', containerBarcodes: currentWizContainers.map(c => c.container_barcode) });
                   currentWizContainers.forEach(c => upsertMesProgress({ batchNo: bNo, containerBarcode: c.container_barcode, patch: { mes_status: firstMesStatus } }));
                 } catch (mappingError) {
                   console.error('Persist MES batch mapping failed:', mappingError);
                 }

                 const turnoverIds = wizardSource === 'turnover_step1'
                   ? [...new Set(currentWizContainers.map(c => c.turnover_id).filter(Boolean))]
                   : selectedTurnover;

                 if (turnoverIds.length > 0) {
                   await supabase.from('turnover_inventory').update({ flow_status: 'assigned', batch_no: bNo, notes: wizardSource === 'turnover_step1' ? 'External Cleaning completed / waiting MES start' : 'MES batch created / waiting process start' }).in('id', turnoverIds);
                 }

                 if (wizardSource === 'turnover_step1') {
                   setSelectedWarehouseTurnover(prev => prev.filter(key => !selectedWarehouseStep1.some(row => row.rowKey === key)));
                   await fetchTurnover();
                   await fetchMesData();
                   setTimeout(() => { fetchMesData(); }, 250);
                   setWizardSource('mes');
                   setWizard({ isOpen: false, batchNo: null, step: 1 }); resetStep1SplitState();
                   showAlert(lang === 'zh' ? 'External Cleaning 已完成，該批次已建立完成，會依包材流程進入 MES Pending。若仍未看到，請確認 production_batches / production_containers 是否成功寫入。' : 'External Cleaning completed. The batch was created and moved into MES Pending. If it is still not visible, please verify production_batches / production_containers inserts succeeded.');
                   return;
                 }

                 setSelectedTurnover([]);
                 fetchTurnover();
             } else {
                 await supabase.from('production_batches').update({ material_code: currentMaterialCode }).eq('batch_no', bNo);
             }
             setWizard({ ...wizard, batchNo: bNo, step: getFirstMesStatus(currentMaterialCode) });
         } 
         else if (step === 'step2') {
             if (!String(wizForm.cleaning_line || '').trim()) return showAlert(lang === 'zh' ? '請先選擇 Cleaning Line。' : 'Please select the cleaning line first.');
             const allChecked = currentWizContainers.every(c => c.step2_verified);
             if (!allChecked) return showAlert(t.msgAllScanned);
             const nextStatus = getNextMesStatus(currentMaterialCode, 'step2');
             await supabase.from('production_batches').update({ status: 'in_progress', updated_by: (authUser?.id || null) }).eq('batch_no', wizard.batchNo);
             for (let c of currentWizContainers) { upsertMesProgress({ batchNo: wizard.batchNo, containerBarcode: c.container_barcode, patch: { step2_verified: true, mes_status: nextStatus } }); await supabase.from('production_containers').update({ mes_status: nextStatus, updated_by: (authUser?.id || null) }).eq('id', c.id); }
             if (nextStatus === 'completed') {
               await upsertFinishedBatchToTurnover(wizard.batchNo, String(wizForm.packaging_pallet_barcode || '').trim().toUpperCase() || wizard.batchNo);
               markReusableContainersReadyToShip(currentWizContainers.map(c => c.container_barcode), wizard.batchNo);
               await fetchMesData(); await fetchTurnover();
               setWizard({ isOpen: false, batchNo: null, step: 1 }); resetStep1SplitState();
               showAlert(lang === 'zh' ? '該批次已完成全部流程。' : 'The batch has completed all configured steps.');
               return;
             }
             setWizard({ ...wizard, step: nextStatus });
         }
         else if (step === 'step3') {
             if (!String(wizForm.work_order || '').trim() || !String(wizForm.gun_number || '').trim()) return showAlert(lang === 'zh' ? '請先輸入 Work Order 與 Gun Number。' : 'Please enter the work order and gun number first.');
             const allFilled = currentWizContainers.every(c => c.step3_saved && c.empty_weight && c.setting_weight && c.filling_weight);
             if (!allFilled) return showAlert(lang === 'zh' ? '請先逐桶完成三個重量欄位並按下「儲存目前桶號」，才能進到下一步！' : 'Please complete all three weight fields and save each container before moving to the next step.');
             const nextStatus = getNextMesStatus(currentMaterialCode, 'step3');
             await supabase.from('production_batches').update({ status: 'in_progress', updated_by: (authUser?.id || null) }).eq('batch_no', wizard.batchNo);
             for (let c of currentWizContainers) { upsertMesProgress({ batchNo: wizard.batchNo, containerBarcode: c.container_barcode, patch: { empty_weight: c.empty_weight, setting_weight: c.setting_weight, filling_weight: c.filling_weight, mes_status: nextStatus } }); await supabase.from('production_containers').update({ mes_status: nextStatus, updated_by: (authUser?.id || null) }).eq('id', c.id); }
             if (nextStatus === 'completed') {
               await supabase.from('production_batches').update({ updated_by: (authUser?.id || null) }).eq('batch_no', wizard.batchNo);
               await supabase.from('turnover_inventory').update({ flow_status: 'completed', notes: 'Production completed' }).eq('batch_no', wizard.batchNo).eq('item_type', 'material');
               await upsertFinishedBatchToTurnover(wizard.batchNo, String(wizForm.packaging_pallet_barcode || '').trim().toUpperCase() || wizard.batchNo);
               markReusableContainersReadyToShip(currentWizContainers.map(c => c.container_barcode), wizard.batchNo);
               await fetchMesData(); await fetchTurnover();
               setWizard({ isOpen: false, batchNo: null, step: 1 }); resetStep1SplitState();
               showAlert(lang === 'zh' ? '該批次已完成全部流程。' : 'The batch has completed all configured steps.');
               return;
             }
             setWizard({ ...wizard, step: nextStatus });
         }
         else if (step === 'step4') {
             const allChecked = wizContainers.every(c => c.step4_verified);
             if (!allChecked) return showAlert(t.msgAllScanned);
             const nextStatus = getNextMesStatus(currentMaterialCode, 'step4');
             await supabase.from('production_batches').update({ status: 'in_progress', updated_by: (authUser?.id || null) }).eq('batch_no', wizard.batchNo);
             for (let c of currentWizContainers) { upsertMesProgress({ batchNo: wizard.batchNo, containerBarcode: c.container_barcode, patch: { step4_verified: true, mes_status: nextStatus } }); await supabase.from('production_containers').update({ mes_status: nextStatus, updated_by: (authUser?.id || null) }).eq('id', c.id); }
             if (nextStatus === 'completed') {
               await supabase.from('production_batches').update({ updated_by: (authUser?.id || null) }).eq('batch_no', wizard.batchNo);
               await supabase.from('turnover_inventory').update({ flow_status: 'completed', notes: 'Production completed' }).eq('batch_no', wizard.batchNo).eq('item_type', 'material');
               await upsertFinishedBatchToTurnover(wizard.batchNo, String(wizForm.packaging_pallet_barcode || '').trim().toUpperCase() || wizard.batchNo);
               markReusableContainersReadyToShip(currentWizContainers.map(c => c.container_barcode), wizard.batchNo);
               await fetchMesData(); await fetchTurnover();
               setWizard({ isOpen: false, batchNo: null, step: 1 }); resetStep1SplitState();
               showAlert(lang === 'zh' ? '該批次已完成全部流程。' : 'The batch has completed all configured steps.');
               return;
             }
             setWizard({ ...wizard, step: nextStatus });
         }
         else if (step === 'step5') {
             const allChecked = currentWizContainers.every(c => c.step5_verified);
             if (!allChecked) return showAlert(t.msgAllScanned);
             const packagingAssignments = { ...(wizFormRef.current?.packaging_pallet_assignments || {}) };
             const assignedPallets = [...new Set(currentWizContainers.map(c => String(packagingAssignments[c.container_barcode] || '').trim().toUpperCase()).filter(Boolean))];
             if (currentWizContainers.length > 1) {
               if (assignedPallets.length === 0) {
                 return showAlert(lang === 'zh' ? '請先輸入新棧板號碼並完成 Packaging 驗證。' : 'Please enter new pallet barcodes and complete packaging verification first.');
               }
               const missingAssigned = currentWizContainers.filter(c => !String(packagingAssignments[c.container_barcode] || '').trim());
               if (missingAssigned.length > 0) {
                 return showAlert(lang === 'zh' ? '仍有桶號尚未綁定新棧板，請先完成 Packaging 驗證。' : 'Some containers are not assigned to a new pallet yet. Please finish packaging verification first.');
               }
               const overLimitPallet = assignedPallets.find(pallet => currentWizContainers.filter(c => String(packagingAssignments[c.container_barcode] || '').trim().toUpperCase() === pallet).length > 4);
               if (overLimitPallet) {
                 return showAlert(lang === 'zh' ? `棧板 ${overLimitPallet} 超過 4 桶，請更換下一個新棧板。` : `Pallet ${overLimitPallet} exceeds 4 containers. Please switch to a new pallet.`);
               }
             }
             for (let c of currentWizContainers) {
               upsertMesProgress({ batchNo: wizard.batchNo, containerBarcode: c.container_barcode, patch: { step5_verified: true, mes_status: 'completed' } }); await supabase.from('production_containers').update({ mes_status: 'completed', updated_by: (authUser?.id || null) }).eq('id', c.id);
             }
             const packagingPalletQtyMap = assignedPallets.reduce((acc, palletBarcode) => {
               acc[palletBarcode] = currentWizContainers.filter(c => String(packagingAssignments[c.container_barcode] || '').trim().toUpperCase() === palletBarcode).length;
               return acc;
             }, {});
             if (assignedPallets.length > 0) {
               try {
                 for (const palletBarcode of assignedPallets) {
                   const groupedContainers = currentWizContainers
                     .filter(c => String(packagingAssignments[c.container_barcode] || '').trim().toUpperCase() === palletBarcode)
                     .map(c => c.container_barcode);
                   if (groupedContainers.length === 0) continue;
                   await persistPalletContainerMap({
                     palletBarcode,
                     containerBarcodes: groupedContainers,
                     relationStage: 'packaging_bundle',
                     batchNo: wizard.batchNo
                   });
                 }
               } catch (error) {
                 showAlert(error.message || (lang === 'zh' ? '新棧板與包材對應儲存失敗。' : 'Failed to save the new pallet mapping.'));
                 return;
               }
             }
             await supabase.from('production_batches').update({ status: 'completed', updated_by: (authUser?.id || null) }).eq('batch_no', wizard.batchNo);
             await supabase.from('turnover_inventory').update({ flow_status: 'completed', notes: assignedPallets.length > 0 ? `Production completed / pallets ${assignedPallets.join(', ')}` : 'Production completed' }).eq('batch_no', wizard.batchNo).eq('item_type', 'material');
             await upsertFinishedBatchToTurnover(wizard.batchNo, assignedPallets.length > 0 ? assignedPallets : wizard.batchNo, packagingPalletQtyMap);
             markReusableContainersReadyToShip(currentWizContainers.map(c => c.container_barcode), wizard.batchNo);
             await fetchMesData();
             await fetchTurnover();
             setWizard({ isOpen: false, batchNo: null, step: 1 }); resetStep1SplitState();
             showAlert(assignedPallets.length > 0
               ? (lang === 'zh' ? `🎉 批次已完成，並已綁定 ${assignedPallets.length} 個新棧板：${assignedPallets.join('、')}。倉庫可直接以棧板號碼進行 Outbound。` : `🎉 The batch is complete and linked to ${assignedPallets.length} new pallets: ${assignedPallets.join(', ')}. Warehouse can outbound by pallet barcode.`)
               : (lang === 'zh' ? "🎉 該批次已完成所有設定流程，會保留在 MES 的『已完成』，也會同步出現在 Turnover List，等待倉庫轉入 Outbound。" : "🎉 The batch has completed all configured steps. It will remain under Completed in MES and also appear in the Turnover List for warehouse outbound transfer."));
             return;
         }

         setWizardScanInput('');
         setWizardToast('');
         fetchMesData();
      };

      const handleSendToOutbound = async (batch) => {
         const cList = prodContainers.filter(c => c.batch_no === batch.batch_no);
         const turnoverFinished = turnoverItems.find(item => normalizeTurnoverItemType(item.item_type || '') === 'batch' && String(item.batch_no || item.product_barcode || '') === String(batch.batch_no || ''));
         const packagedBarcode = String(turnoverFinished?.product_barcode || '').trim().toUpperCase();
         const newAssigns = packagedBarcode && packagedBarcode !== String(batch.batch_no || '').trim().toUpperCase()
           ? [{ id: Date.now().toString() + '-' + Math.floor(Math.random() * 10000), barcode: packagedBarcode, batch_no: batch.batch_no, unit_type: 'pallet' }]
           : cList.map(c => ({ id: Date.now().toString() + '-' + Math.floor(Math.random() * 10000), barcode: c.container_barcode, batch_no: batch.batch_no, unit_type: 'container' }));
         await supabase.from('production_batches').update({ status: 'completed', updated_by: (authUser?.id || null) }).eq('batch_no', batch.batch_no);
         await supabase.from('turnover_inventory').update({ flow_status: 'assigned', notes: 'Advanced to outbound from MES/admin' }).eq('batch_no', batch.batch_no).eq('item_type', 'batch');
         setOutboundAssignItems(prev => [...prev, ...newAssigns]);
         await fetchMesData();
         await fetchTurnover();
         setCurrentView('outbound');
         setActiveWarehouse('South Warehouse');
      };

      const handleRequestRemovePending = (e, itemToRemove) => {
         if (e) e.stopPropagation();
         const items = itemToRemove ? [itemToRemove] : pendingItems;
         if (items.length === 0) return;
         setModal({
           isOpen: true, type: 'three-way', title: t.modalAlert, msg: t.msgRemovePendingControl.replace('{n}', items.length),
           btnConfirm: t.btnReturnToTurnover, btnAlt: t.btnDiscard, btnCancel: t.btnCancel,
           onConfirm: async () => {
              const todayDate = new Date().toISOString().split('T')[0];
              const records = items.map(bc => buildTurnoverPayload({
                barcode: bc,
                itemType: 'material',
                flowStatus: 'pending_production',
                operatorUserId: authUser?.id || null,
                notes: 'Returned from inbound pending list',
              }));
              await supabase.from('turnover_inventory').insert(records);
              fetchTurnover();
              setPendingItems(prev => prev.filter(p => !items.includes(p)));
              if (itemToRemove && selectedPending === itemToRemove) setSelectedPending(null);
              if (!itemToRemove) setSelectedPending(null);
              showAlert(t.msgAutoSuccess);
           },
           onAltConfirm: () => {
              setPendingItems(prev => prev.filter(p => !items.includes(p)));
              if (itemToRemove && selectedPending === itemToRemove) setSelectedPending(null);
              if (!itemToRemove) setSelectedPending(null);
           }
         });
      };

      const handleRequestRemoveOutboundAssign = (e, itemObjToRemove) => {
         if (e) e.stopPropagation();
         const items = itemObjToRemove ? [itemObjToRemove] : outboundAssignItems;
         if (items.length === 0) return;
         showConfirm(t.msgRemoveOutboundAssignControl.replace('{n}', items.length), async () => {
             const records = items.map(obj => buildTurnoverPayload({
               barcode: obj.barcode,
               itemType: 'material',
               flowStatus: 'pending_production',
               operatorUserId: authUser?.id || null,
               notes: 'Returned from outbound assign list',
             }));
             await supabase.from('turnover_inventory').insert(records);
             fetchTurnover();
             setOutboundAssignItems(prev => prev.filter(p => !items.find(i => i.id === p.id)));
             if (itemObjToRemove && selectedOutboundAssign === itemObjToRemove.id) setSelectedOutboundAssign(null);
             if (!itemObjToRemove) setSelectedOutboundAssign(null);
             showAlert(t.msgAutoSuccess);
         });
      };

      const handleAddPendingInbound = () => {
        const items = batchInput.split('\n').map(s => s.trim()).filter(Boolean);
        const existingBarcodes = [
          ...shelves.filter(s => s.status === 'occupied' && s.product_barcode).map(s => String(s.product_barcode)),
          ...turnoverItems
            .filter(t => {
              const bc = String(t.product_barcode || '').trim().toUpperCase();
              const recycleRecord = recycleUsageMap[bc];
              return !recycleRecord || recycleRecord.lifecycle_status !== 'at_customer';
            })
            .map(t => String(t.product_barcode)),
          ...pendingItems,
          ...outboundAssignItems.map(i => String(i.barcode))
        ];
        const newItems = []; const duplicates = [];
        items.forEach(item => { if (existingBarcodes.includes(item) || newItems.includes(item)) { duplicates.push(item); } else { newItems.push(item); } });
        if (duplicates.length > 0) { const listStr = duplicates.slice(0, 3).join(', ') + (duplicates.length > 3 ? '...' : ''); showAlert(t.msgDupFilter.replace('{n}', duplicates.length).replace('{list}', listStr)); }
        if (newItems.length > 0) { setPendingItems([...pendingItems, ...newItems]); setBatchInput(''); }
      };

      const handleAutoAssign = async () => {
        const emptyShelves = shelves.filter(s => s.zone === autoAssignZone && s.status === 'empty');
        if (emptyShelves.length === 0) return showAlert(t.msgNoSpace);
        const assignCount = Math.min(pendingItems.length, emptyShelves.length);
        const itemsToAssign = pendingItems.slice(0, assignCount);
        const todayDate = new Date().toISOString().split('T')[0];
        showConfirm(t.msgAutoConfirm.replace('{n}', assignCount).replace('{z}', autoAssignZone), async () => {
          const successful = [];
          const failed = [];
          for (let idx = 0; idx < itemsToAssign.length; idx += 1) {
            const barcode = itemsToAssign[idx];
            const result = await assignBarcodeToShelf({ shelf: emptyShelves[idx], barcode, batchDate: todayDate });
            if (result.error) {
              console.error('Auto assign inbound failed:', result.error);
              failed.push(barcode);
            } else {
              successful.push(barcode);
            }
          }
          if (successful.length > 0) {
            setPendingItems(prev => prev.filter(item => !successful.includes(item)));
            setSelectedPending(prev => (successful.includes(prev) ? null : prev));
            fetchShelves();
          }
          if (failed.length > 0) showAlert(`${t.msgFail}
${failed.slice(0,3).join(', ')}${failed.length > 3 ? '...' : ''}`);
          else showAlert(t.msgAutoSuccess);
        });
      };

      const handleAutoAssignOutbound = async () => {
        const emptyShelves = shelves.filter(s => s.warehouse === 'South Warehouse' && s.zone === autoAssignZoneOutbound && s.status === 'empty');
        if (emptyShelves.length === 0) return showAlert(t.msgNoSpace);
        const assignCount = Math.min(outboundAssignItems.length, emptyShelves.length);
        const itemsToAssign = outboundAssignItems.slice(0, assignCount);
        const todayDate = new Date().toISOString().split('T')[0];
        showConfirm(t.msgAutoConfirm.replace('{n}', assignCount).replace('{z}', autoAssignZoneOutbound), async () => {
          const successfulIds = [];
          const failedBarcodes = [];
          for (let idx = 0; idx < itemsToAssign.length; idx += 1) {
            const itemObj = itemsToAssign[idx];
            const result = await assignBarcodeToShelf({ shelf: emptyShelves[idx], barcode: itemObj.barcode, batchNo: itemObj.batch_no, batchDate: todayDate });
            if (result.error) {
              console.error('Auto assign outbound staging failed:', result.error);
              failedBarcodes.push(itemObj.barcode);
            } else {
              successfulIds.push(itemObj.id);
            }
          }
          if (successfulIds.length > 0) {
            setOutboundAssignItems(prev => prev.filter(item => !successfulIds.includes(item.id)));
            setSelectedOutboundAssign(prev => (successfulIds.includes(prev) ? null : prev));
            fetchShelves();
          }
          if (failedBarcodes.length > 0) showAlert(`${t.msgFail}
${failedBarcodes.slice(0,3).join(', ')}${failedBarcodes.length > 3 ? '...' : ''}`);
          else showAlert(t.msgAutoSuccess);
        });
      };

      const handleAddOutboundList = () => {
        const barcodes = outboundInput.split('\n').map(s => s.trim()).filter(Boolean); const uniqueBarcodes = [...new Set(barcodes)]; 
        let tempFound = []; let tempNotFound = [];
        let availableShelves = shelves.filter(s => s.status === 'occupied' && !outboundPending.find(p => p.id === s.id) && getShelfWarehouse(s) === 'South Warehouse');
        uniqueBarcodes.forEach(bc => {
          let matching = availableShelves.filter(s => String(getShelfBatchNo(s)) === bc || String(getShelfBarcode(s)) === bc);
          if (matching.length > 0) { tempFound.push(...matching); const matchingIds = matching.map(m => m.id); availableShelves = availableShelves.filter(s => !matchingIds.includes(s.id)); } 
          else { const alreadySelected = outboundPending.some(p => String(getShelfBatchNo(p)) === bc || String(getShelfBarcode(p)) === bc); if (!alreadySelected) tempNotFound.push(bc); }
        });
        let newPending = [...outboundPending, ...tempFound];
        newPending.sort((a, b) => { 
            const za = a.zone || ''; const zb = b.zone || '';
            if(za !== zb) return za.localeCompare(zb); 
            const ra = parseInt(a.row_idx, 10) || 0; const rb = parseInt(b.row_idx, 10) || 0;
            if(ra !== rb) return ra - rb; 
            const ca = parseInt(a.col_idx, 10) || 0; const cb = parseInt(b.col_idx, 10) || 0;
            return ca - cb; 
        });
        setOutboundPending(newPending); setOutboundNotFound([...outboundNotFound, ...tempNotFound]); setOutboundInput('');
        if (newPending.length > 0) setActiveZone(newPending[0].zone); 
      };

      const handlePickAllFound = () => {
        if(outboundPending.length === 0) return;
        showConfirm(t.msgShipConfirm.replace('{n}', outboundPending.length), async () => {
          const shippedItems = outboundPending.map(shelf => ({ barcode: getShelfBarcode(shelf), batch_no: getShelfBatchNo(shelf) }));
          for (const shelf of outboundPending) {
            const result = await clearShelfAndWriteHistory({ shelf, action: 'outbound_customer', barcode: getShelfBarcode(shelf), batchNo: getShelfBatchNo(shelf) });
            if (result.error) {
              console.error('Outbound ship failed:', result.error);
              showAlert(`Outbound failed: ${result.error.message || result.error}`);
              return;
            }
          }
          recordReusableContainerShipment(shippedItems);
          setOutboundPending([]); showAlert(t.msgAutoSuccess); fetchShelves();
        });
      };

      const handleReturnSouthToTurnover = () => {
        if(outboundPending.length === 0) return;
        showConfirm(t.msgReturnSouthToTurnoverConfirm.replace('{n}', outboundPending.length), async () => {
          for (const shelf of outboundPending) {
            const barcode = getShelfBarcode(shelf);
            const insertPayload = buildTurnoverPayload({
              barcode,
              materialCode: deriveMaterialCodeFromBarcode(barcode),
              batchNo: getShelfBatchNo(shelf),
              itemType: 'material',
              flowStatus: 'pending_production',
              locationCode: getShelfCode(shelf),
              operatorUserId: authUser?.id || null,
              notes: 'Returned from south warehouse to turnover',
            });
            const { data: insertedRows, error: turnoverInsertError } = await supabase.from('turnover_inventory').insert(insertPayload).select('id');
            if (turnoverInsertError) {
              console.error('Return to turnover failed:', turnoverInsertError);
              showAlert(`Return to Turnover failed: ${turnoverInsertError.message}`);
              return;
            }
            const result = await clearShelfAndWriteHistory({ shelf, action: 'outbound_return_turnover', barcode, batchNo: getShelfBatchNo(shelf) });
            if (result.error) {
              if (insertedRows?.[0]?.id) {
                await supabase.from('turnover_inventory').delete().eq('id', insertedRows[0].id);
              }
              console.error('Return to turnover failed:', result.error);
              showAlert(`Return to Turnover failed: ${result.error.message || result.error}`);
              return;
            }
          }
          fetchTurnover(); setOutboundPending([]); showAlert(t.msgAutoSuccess); fetchShelves();
        });
      };

      const handleTransferInboundToTurnover = () => {
        if(inboundTransferSelected.length === 0) return;
        showConfirm(t.msgTransferTurnoverConfirm.replace('{n}', inboundTransferSelected.length), async () => {
          const freshPalletRules = await fetchPalletRules();
          for (const shelf of inboundTransferSelected) {
            const barcode = getShelfBarcode(shelf);
            const materialCode = deriveMaterialCodeFromBarcode(barcode);
            const isPallet = isPalletBarcode(barcode, freshPalletRules);
            const itemType = isPallet ? 'pallet' : 'material';
            const insertPayload = buildTurnoverPayload({
              barcode,
              materialCode: materialCode || null,
              batchNo: getShelfBatchNo(shelf),
              itemType,
              flowStatus: 'pending',
              locationCode: getShelfCode(shelf),
              operatorUserId: authUser?.id || null,
              notes: isPallet
                ? 'Waiting in Turnover / ready to start External Cleaning pallet split'
                : 'Waiting in Turnover / ready to start External Cleaning'
            });
            const { data: insertedRows, error: turnoverInsertError } = await supabase.from('turnover_inventory').insert(insertPayload).select('id');
            if (turnoverInsertError) {
              console.error('Transfer to turnover failed:', turnoverInsertError);
              showAlert(`Transfer to Turnover failed: ${turnoverInsertError.message}`);
              return;
            }
            const result = await clearShelfAndWriteHistory({ shelf, action: 'outbound_turnover', barcode, batchNo: getShelfBatchNo(shelf) });
            if (result.error) {
              if (insertedRows?.[0]?.id) {
                await supabase.from('turnover_inventory').delete().eq('id', insertedRows[0].id);
              }
              console.error('Transfer inbound to turnover failed:', result.error);
              showAlert(`Transfer to Turnover failed: ${result.error.message || result.error}`);
              return;
            }
          }
          await fetchTurnover();
          setInboundTransferSelected([]);
          showAlert(t.msgAutoSuccess);
          fetchShelves();
        });
      };

      const handleExportCSV = () => {
        const headers = ['Warehouse Area', 'Zone', 'Shelf ID', 'Status', 'Batch No.', 'Original UID (Drum No.)', 'Batch Date', 'Operator', 'Action Time'];
        const northRows = shelves.filter(s => s.warehouse === 'North Warehouse').map(s => [
            'North Warehouse', s.zone || '-', getShelfLabel(s), s.status === 'occupied' ? 'Occupied' : 'Empty', '-', getShelfBarcode(s) || '-', getShelfBatchDate(s) || '-', s.last_updated_by || '-', '-'
        ]);
        const southRows = shelves.filter(s => s.warehouse === 'South Warehouse').map(s => [
            'South Warehouse', s.zone || '-', getShelfLabel(s), s.status === 'occupied' ? 'Occupied' : 'Empty', getShelfBatchNo(s) || '-', getShelfBarcode(s) || '-', getShelfBatchDate(s) || '-', s.last_updated_by || '-', '-'
        ]);
        const turnoverRows = turnoverItems.map(t => [
          'Turnover Area', '-', '-', 'Processing', '-', t.product_barcode || '-', t.batch_date || '-', t.added_by || '-', new Date(t.added_at).toLocaleString(lang === 'zh' ? 'zh-TW' : 'en-US', { hour12: false })
        ]);
        const allRows = [...northRows, ...southRows, ...turnoverRows];
        const csvContent = [headers.join(','), ...allRows.map(row => row.map(item => `"${item}"`).join(','))].join('\n');
        const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement("a"); const url = URL.createObjectURL(blob);
        link.setAttribute("href", url); link.setAttribute("download", `WMS_Inventory_Export_${new Date().toISOString().split('T')[0]}.csv`);
        document.body.appendChild(link); link.click(); document.body.removeChild(link);
        showAlert(t.exportSuccess);
      };

      // 🛡️ 點擊崩潰免疫防護網：全面 Try-Catch
      const handleShelfClick = async (shelf) => {
        try {
          if (currentView === 'map') {
            const shelfCode = getShelfCode(shelf);
            const { data, error } = await supabase.from('shelf_history').select('*').eq('shelf_code', shelfCode);
            if (error) console.error('Load shelf history failed:', error);
            const rows = Array.isArray(data) ? data : [];
            setHistoryModal({ isOpen: true, shelfId: shelfCode, data: rows }); return;
          }
          if (currentView === 'outbound') {
            if (shelf.status === 'empty' && selectedOutboundAssign) {
              const targetObj = outboundAssignItems.find(i => i.id === selectedOutboundAssign);
              if (!targetObj) return;
              const barcode = targetObj.barcode; const batchNo = targetObj.batch_no; const todayDate = new Date().toISOString().split('T')[0];
              const result = await assignBarcodeToShelf({ shelf, barcode, batchNo, batchDate: todayDate });
              if (!result.error) {
                setOutboundAssignItems(outboundAssignItems.filter(item => item.id !== selectedOutboundAssign));
                setSelectedOutboundAssign(null); fetchShelves();
              } else showAlert(`${t.msgFail}
${result.error.message || result.error}`);
              return;
            }
            if (shelf.status === 'occupied') {
               const isTarget = outboundPending.find(p => p.id === shelf.id);
               if (isTarget) setOutboundPending(outboundPending.filter(p => p.id !== shelf.id));
               else setOutboundPending([...outboundPending, shelf]);
            } else {
               if (outboundAssignItems.length > 0) showAlert(t.msgSelectFirst); else showAlert(t.msgEmptyPick);
            }
            return;
          }
          if (currentView === 'inbound') {
            if (shelf.status === 'occupied') {
               const isTarget = inboundTransferSelected.find(p => p.id === shelf.id);
               if (isTarget) setInboundTransferSelected(inboundTransferSelected.filter(p => p.id !== shelf.id));
               else setInboundTransferSelected([...inboundTransferSelected, shelf]);
               return; 
            }
            const todayDate = new Date().toISOString().split('T')[0];
            if (selectedPending) {
              const barcode = selectedPending;
              const result = await assignBarcodeToShelf({ shelf, barcode, batchDate: todayDate });
              if (!result.error) {
                setPendingItems(pendingItems.filter(item => item !== selectedPending));
                setSelectedPending(null); fetchShelves();
              } else showAlert(`${t.msgFail}
${result.error.message || result.error}`);
              return;
            }
            showAlert(t.msgSelectFirst);
          }
        } catch(err) {
          console.error("Shelf Click Exception:", err);
        }
      };

      function getShelfWarehouse(shelf) { return getShelfWarehouseCompat(shelf); }
      const getShelfLabel = (shelf) => getShelfCode(shelf);
      const getShelfDisplayCode = (shelf) => {
        const barcode = getShelfBarcode(shelf);
        const batch = getShelfBatchNo(shelf);
        const batchDate = getShelfBatchDate(shelf);
        const shelfWarehouse = getShelfWarehouseCompat(shelf);
        const preferBatch = currentView === 'outbound' || shelfWarehouse === 'South Warehouse';
        return preferBatch ? (batch || barcode || batchDate || '') : (barcode || batch || batchDate || '');
      };
      const parseGridPos = (value) => {
        const n = Number.parseInt(value, 10);
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      const sortShelvesForMap = (list) => sortShelvesBySchema((list || []).map(normalizeShelfRow));

      const renderMap = () => {
        const whShelves = shelves.filter(s => getShelfWarehouse(s) === activeWarehouse);
        const zones = Array.from(new Set(whShelves.map(s => String(s.zone || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const nextActiveZone = zones.includes(activeZone) ? activeZone : (zones[0] || '');
        const filteredShelves = sortShelvesForMap(whShelves.filter(s => String(s.zone || '').trim() === nextActiveZone));
        const shelvesByPosition = new Map();
        filteredShelves.forEach(shelf => {
          const col = parseGridPos(shelf.col_idx);
          const row = parseGridPos(shelf.row_idx);
          if (!col || !row) return;
          const posKey = `${col}:${row}`;
          if (!shelvesByPosition.has(posKey)) shelvesByPosition.set(posKey, shelf);
        });

        let maxCols = 1; let maxRows = 1;
        if (filteredShelves.length > 0) {
          maxCols = Math.max(...filteredShelves.map(s => parseGridPos(s.col_idx) || 1));
          maxRows = Math.max(...filteredShelves.map(s => parseGridPos(s.row_idx) || 1));
        }
        if (isNaN(maxCols) || maxCols < 1) maxCols = 1;
        if (isNaN(maxRows) || maxRows < 1) maxRows = 1;

        const isMapClickable = selectedPending || currentView === 'outbound' || currentView === 'inbound' || currentView === 'map';
        const baseW = isMobile ? 135 : 160; const baseH = isMobile ? 75 : 85;
        const cellGap = isMobile ? '6px 3px' : '8px 4px';
        const cellW = `${baseW * mapZoom}px`; const cellH = `${baseH * mapZoom}px`;
        const fontH2 = `${(isMobile ? 12 : 14) * mapZoom}px`; const fontP = `${(isMobile ? 12 : 13) * mapZoom}px`; const fontDate = `${(isMobile ? 9 : 10) * mapZoom}px`;

        return (
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', borderBottom: '2px solid #ccc', paddingBottom: '5px', marginBottom: '15px' }}>
              <div className="warehouse-tabs" style={{ borderBottom: 'none', margin: 0, padding: 0 }}>
                {currentView !== 'outbound' && <button className={`wh-btn ${activeWarehouse === 'North Warehouse' ? 'active' : ''}`} onClick={() => setActiveWarehouse('North Warehouse')}>🟦 {lang==='zh'?'北邊倉庫':'North WH'}</button>}
                {currentView !== 'inbound' && <button className={`wh-btn ${activeWarehouse === 'South Warehouse' ? 'active' : ''}`} onClick={() => setActiveWarehouse('South Warehouse')}>🟧 {lang==='zh'?'南邊倉庫':'South WH'}</button>}
              </div>
              <div style={{ display: 'flex', gap: '5px', alignItems: 'center', background: '#f5f5f5', padding: '5px 10px', borderRadius: '8px' }}>
                 <button className="btn btn-outline" style={{padding: '4px 10px', fontSize: '14px', border: '1px solid #ccc', color: '#555'}} onClick={() => setMapZoom(z => Math.max(0.6, z - 0.2))}>🔍 -</button>
                 <span style={{fontSize: '14px', fontWeight: 'bold', color: '#666', width: '45px', textAlign: 'center'}}>{Math.round(mapZoom * 100)}%</span>
                 <button className="btn btn-outline" style={{padding: '4px 10px', fontSize: '14px', border: '1px solid #ccc', color: '#555'}} onClick={() => setMapZoom(z => Math.min(2.5, z + 0.2))}>🔍 +</button>
              </div>
            </div>

            <div className="zone-tabs">
                {zones.map(z => <button key={z} className={`zone-btn ${nextActiveZone === z ? 'active' : ''}`} onClick={() => setActiveZone(z)}>{z} {lang==='zh'?'區':'Zone'}</button>)}
            </div>
            <div style={{color: '#666', fontSize: '14px', marginBottom: '10px', fontWeight: 'bold'}}>
               {currentView === 'inbound' && t.inboundInstruction} {currentView === 'outbound' && t.outboundInstruction}
            </div>

            {filteredShelves.length === 0 ? (
              <div style={{padding: '20px', border: '1px dashed #bbb', borderRadius: '10px', color: '#666', background: '#fafafa'}}>
                {lang === 'zh' ? '此倉庫 / 區域目前沒有可顯示的貨架資料。' : 'No shelf records available for this warehouse / zone.'}
              </div>
            ) : (
              <div className="warehouse-floor" style={{ display: 'grid', gridTemplateColumns: `repeat(${maxCols}, ${cellW})`, gridTemplateRows: `repeat(${maxRows}, ${cellH})`, gap: cellGap }}>
                {filteredShelves.map(shelf => {
                  const isEmpty = String(shelf.status || '').toLowerCase() === 'empty';
                  let isTarget = false; let isTransferTarget = false; let pickOrder = -1; let isReadyAssign = false; let opacity = 1;

                  if (currentView === 'outbound') {
                    pickOrder = outboundPending.findIndex(p => p.id === shelf.id); isTarget = pickOrder > -1;
                    if (selectedOutboundAssign) { isReadyAssign = isEmpty; opacity = isEmpty ? 1 : 0.4; } else { if (!isTarget && !isEmpty) opacity = 0.8; if (isEmpty) opacity = 0.5; }
                  } else if (currentView === 'inbound') {
                    isTransferTarget = inboundTransferSelected.find(p => p.id === shelf.id) !== undefined;
                    if (selectedPending) { isReadyAssign = isEmpty; opacity = isEmpty ? 1 : 0.4; } else { if (!isEmpty && !isTransferTarget) opacity = 0.8; }
                  }

                  const bgColor = isEmpty ? '#4caf50' : '#eeeeee';
                  const textColor = isEmpty ? '#ffffff' : '#333333';
                  let classNames = 'shelf ';
                  if (isTarget) classNames += 'target-flashing ';
                  if (isTransferTarget) classNames += 'transfer-selected ';
                  if (isReadyAssign) classNames += 'ready-to-assign ';
                  const displayCode = getShelfDisplayCode(shelf);
                  const displayShelfCode = getShelfLabel(shelf);
                  const gridColumn = parseGridPos(shelf.col_idx) || 'auto';
                  const gridRow = parseGridPos(shelf.row_idx) || 'auto';

                  return (
                    <div key={`${displayShelfCode}-${gridColumn}-${gridRow}`} className={classNames} onClick={() => handleShelfClick(shelf)}
                         style={{ gridColumn, gridRow, backgroundColor: bgColor, color: textColor, cursor: isMapClickable ? 'pointer' : 'default', opacity: opacity }}>
                      {isTarget && <div className="route-badge">{pickOrder + 1}</div>}
                      {isTransferTarget && <div className="route-badge" style={{background: '#ff9800'}}>🔄</div>}
                      <h2 style={{margin: '0 0 5px 0', fontSize: fontH2, wordBreak: 'break-all'}}>{displayShelfCode}</h2>
                      <p style={{margin: 0, fontSize: fontP, fontWeight: 'bold', wordBreak: 'break-word'}}>{isEmpty ? t.emptyShelf : `${t.occupied} ${displayCode}`}</p>
                      {!isEmpty && (shelf.batch_date || shelf.batch_no) && (<div className="date-tag" style={{fontSize: fontDate, color: '#1565c0', background: 'rgba(255,255,255,0.9)', padding: '2px 4px', borderRadius: '4px', marginTop: '2px'}}>📅 {shelf.batch_date || shelf.batch_no}</div>)}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      };

      const currentWizardContainerIdx = getCurrentContainerIndex(wizard.step, wizContainers);
      const currentWizardContainer = currentWizardContainerIdx > -1 ? wizContainers[currentWizardContainerIdx] : null;
      const step3ActiveContainer = step3ActiveBarcode ? wizContainers.find(c => c.container_barcode === step3ActiveBarcode) : null;
      const step3WeightSafety = getStep3WeightSafetyMeta(step3ActiveContainer, wizForm);
      const step3CycleMeta = getContainerCycleMeta(step3ActiveContainer?.container_barcode);
      const isStep3AllFilled = wizContainers.length > 0 && wizContainers.every(c => c.step3_saved && c.empty_weight && c.setting_weight && c.filling_weight);

      const updateCurrentStep3Field = (field, value) => {
         if (!step3ActiveBarcodeRef.current) return;
         setWizContainers(prev => prev.map(c => c.container_barcode === step3ActiveBarcodeRef.current ? { ...c, [field]: value, step3_saved: false } : c));
      };

      const saveCurrentStep3Container = async () => {
         if (!step3ActiveContainer) return false;
         if (!String(wizForm.work_order || '').trim() || !String(wizForm.gun_number || '').trim()) {
            showAlert(lang === 'zh' ? '請先輸入 Work Order 與 Gun Number。' : 'Please enter the work order and gun number first.');
            return false;
         }
         const { empty_weight, setting_weight, filling_weight, container_barcode, id } = step3ActiveContainer;
         if (!(empty_weight && setting_weight && filling_weight)) {
            showAlert(lang === 'zh' ? '請先完成目前桶子的三個重量欄位！' : 'Please complete all three weight fields for the current container first.');
            return false;
         }
         if (id) {
            await supabase.from('production_containers').update({
               empty_weight,
               setting_weight,
               filling_weight,
               updated_by: (authUser?.id || null)
            }).eq('id', id);
         }
         setWizContainers(prev => prev.map(c => c.container_barcode === container_barcode ? { ...c, step3_saved: true } : c));
         setStep3ActiveBarcode('');
         showWizardToast(lang === 'zh' ? `✅ 已儲存: ${container_barcode}` : `✅ Saved: ${container_barcode}`);
         fetchMesData();
         return true;
      };

      const renderWizard = () => {
         const s = wizard.step;
         const wizardMaterialCode = wizForm.material_code || prodBatches.find(b => b.batch_no === wizard.batchNo)?.material_code || (materialMasterRows[0]?.material_code) || 'AED';
         const displayMeta = getWizardDisplayMeta(wizardSource, s, wizardMaterialCode);
         const step1Ready = ['batch_no', 'material_code'].every(key => String(wizForm[key] || '').trim());
         const step2Ready = !!String(wizForm.cleaning_line || '').trim();
         const step3Ready = !!String(wizForm.work_order || '').trim() && !!String(wizForm.gun_number || '').trim();
         const scanBlocked = (s === 'step2' && !step2Ready) || (s === 'step3' && !step3Ready) || (s === 'step4' && false) || (s === 'step5' && false);
         const currentBlockReason = getWizardStepBlockReason(s === 'step2' ? 2 : s === 'step3' ? 3 : s === 'step4' ? 4 : s === 'step5' ? 5 : 1, wizForm);
         const activeSplitPallet = getActiveSplitPallet(step1SplitState);
         const pendingSplitPallets = getIncompleteSplitPallets(step1SplitState);
         const hasPendingPalletSplit = wizardSource === 'turnover_step1' && s === 1 && pendingSplitPallets.length > 0;
         const extCleaningVerified = wizContainers.length > 0 && wizContainers.every(c => c.ext_verified);
         const saveNextDisabled = ((s === 1 || s === 'step1') && (!step1Ready || hasPendingPalletSplit || (wizardSource === 'turnover_step1' && !extCleaningVerified))) || ((s === 2 || s === 'step2') && (!step2Ready || !wizContainers.every(c => c.step2_verified))) || ((s === 3 || s === 'step3') && (!step3Ready || !isStep3AllFilled)) || ((s === 4 || s === 'step4') && !wizContainers.every(c => c.step4_verified)) || ((s === 5 || s === 'step5') && !wizContainers.every(c => c.step5_verified));
         return (
            <div className="modal-overlay">
               <div className="modal-card wizard-modal">
                  <div className="wizard-step-header">
                     <h2 className="wizard-step-title">{displayMeta.title} {wizard.batchNo ? `[${wizard.batchNo}]` : ''}</h2>
                     <button className="btn btn-secondary" onClick={() => { setWizard({...wizard, isOpen: false}); setWizardSource('mes'); resetStep1SplitState(); }}>{t.btnClose}</button>
                  </div>
                  <div className="wizard-progress-wrap">
                     <div className="wizard-progress-track"><div className="wizard-progress-fill" style={{width: `${displayMeta.progressPercent}%`}}></div></div>
                     <div className="wizard-step-pills">
                       {displayMeta.pills.map(pill => <div key={pill.key} className={`wizard-step-pill ${pill.state}`}>{pill.label}</div>)}
                     </div>
                  </div>

                  {s === 1 && (
                     <div>
                       <div className="form-grid">
                          <div>
                             <label><strong>{t.lblBatchNo}</strong></label>
                             <input type="text" disabled={!!wizard.batchNo} value={wizForm.batch_no || ''} onChange={e=>setWizForm({...wizForm, batch_no: e.target.value})} placeholder="e.g. AZT-2603001" style={{borderColor: '#9c27b0'}}/>
                             <div style={{background:'#eef5ff', border:'1px solid #cfe3ff', padding:'10px', borderRadius:'8px', marginBottom:'8px'}}><strong>{lang==='zh' ? '包材代號' : 'Material Code'}:</strong> {wizForm.material_code || '-'}</div>
                             <div style={{background:'#f8fbff', border:'1px solid #dbeafe', padding:'10px', borderRadius:'8px', marginBottom:'10px', color:'#1e40af'}}><strong>{lang==='zh' ? '包材全名' : 'Material Name'}:</strong> {getMaterialLabel(wizForm.material_code || wizardMaterialCode) || '-'}</div>
                          </div>
                          <div>
                             <label><strong>{lang === 'zh' ? '客戶' : 'Customer'}</strong></label>
                             {customerOptions.length > 0 ? (
                               <select value={wizForm.specific_customer || ''} onChange={e=>setWizForm({...wizForm, specific_customer: e.target.value})}>
                                 <option value="">{lang === 'zh' ? '-- 選擇 Customer --' : '-- Select Customer --'}</option>
                                 {customerOptions.map(opt => (
                                   <option key={String(opt.id || opt.option_value)} value={opt.option_value}>{getDropdownLabel(opt)}</option>
                                 ))}
                               </select>
                             ) : (
                               <input type="text" value={wizForm.specific_customer || ''} onChange={e=>setWizForm({...wizForm, specific_customer: e.target.value})}/>
                             )}
                             <div style={{background:'#f8fbff', border:'1px solid #dbeafe', padding:'10px', borderRadius:'8px', marginTop:'10px', marginBottom:'10px', color:'#1e40af'}}><strong>{lang==='zh' ? '參與生產桶數' : 'Containers in Production'}:</strong> {lang==='zh' ? `${wizContainers.length} 桶` : wizContainers.length}</div>
                          </div>
                       </div>
                       {wizardSource === 'turnover_step1' && (
                         <div>
                           {hasPendingPalletSplit && (
                             <div style={{background: '#fff8e1', border: '2px solid #fb8c00', borderRadius: '12px', padding: '12px 15px', marginTop: '15px', marginBottom: '10px'}}>
                               <div style={{fontWeight: 'bold', color: '#ef6c00', fontSize: '18px'}}>{lang==='zh' ? '棧板拆分模式' : 'Pallet Split Mode'}</div>
                               <div style={{color: '#6d4c41', marginTop: '6px'}}>{activeSplitPallet ? (lang==='zh' ? `請先完成棧板 ${activeSplitPallet?.pallet_barcode || ''} 的子包材掃描，完成後再掃描下一個棧板。` : `Finish scanning child containers for pallet ${activeSplitPallet?.pallet_barcode || ''}, then scan the next pallet barcode.`) : (lang==='zh' ? '請先掃描任一棧板條碼，確認後再開始掃描子包材。' : 'Scan any pallet barcode first, then scan its child containers.')}</div>
                               <div style={{marginTop: '8px', fontWeight: 'bold', color: '#ef6c00'}}>{activeSplitPallet ? (lang==='zh' ? `目前棧板進度 ${(activeSplitPallet?.children || []).length} / ${getRequiredChildCountForPallet(activeSplitPallet)}` : `Current pallet progress ${(activeSplitPallet?.children || []).length} / ${getRequiredChildCountForPallet(activeSplitPallet)}`) : (lang==='zh' ? `待拆棧板數 ${pendingSplitPallets.length}` : `Pending pallets ${pendingSplitPallets.length}`)}</div>
                               <div style={{marginTop: '6px', color: '#6d4c41', fontWeight: 'bold'}}>{lang==='zh' ? `已完成棧板 ${step1SplitState.pallets.length - pendingSplitPallets.length} / ${step1SplitState.pallets.length}` : `Completed pallets ${step1SplitState.pallets.length - pendingSplitPallets.length} / ${step1SplitState.pallets.length}`}</div>
                               <div className="small-muted" style={{marginTop: '8px'}}>{lang==='zh' ? `棧板前綴偵測：${PALLET_BARCODE_PREFIXES.join(', ')}` : `Detected pallet prefixes: ${PALLET_BARCODE_PREFIXES.join(', ')}`}</div>
                             </div>
                           )}
                           <div style={{background: '#fff5f5', border: '2px solid #e53935', borderRadius: '12px', padding: '12px 15px', marginTop: '15px', marginBottom: '10px'}}>
                              <div style={{fontWeight: 'bold', color: '#e53935', fontSize: '18px'}}>{hasPendingPalletSplit ? (lang==='zh' ? '先掃棧板，再掃子包材' : 'Scan Pallet First, Then Child Containers') : (lang==='zh' ? '掃描桶號驗證' : 'Scan Containers to Verify')}</div>
                              <div style={{color: '#666', marginTop: '6px'}}>{hasPendingPalletSplit ? (activeSplitPallet ? (lang==='zh' ? `目前棧板 ${activeSplitPallet.pallet_barcode}：${(activeSplitPallet.children || []).length} / ${getRequiredChildCountForPallet(activeSplitPallet)}` : `Current pallet ${activeSplitPallet.pallet_barcode}: ${(activeSplitPallet.children || []).length} / ${getRequiredChildCountForPallet(activeSplitPallet)}`) : (lang==='zh' ? '請先掃描棧板條碼' : 'Please scan a pallet barcode first')) : (lang==='zh' ? `進度 ${wizContainers.filter(c => c.ext_verified).length} / ${wizContainers.length}` : `Progress ${wizContainers.filter(c => c.ext_verified).length} / ${wizContainers.length}`)}</div>
                           </div>
                           <div style={{color: '#e53935', fontWeight: 'bold', marginTop: '15px', marginBottom: '5px'}}>🔫 {hasPendingPalletSplit ? (activeSplitPallet ? (lang==='zh' ? `請掃描棧板 ${activeSplitPallet?.pallet_barcode || ''} 內的子包材：` : `Scan child containers for pallet ${activeSplitPallet?.pallet_barcode || ''}:`) : (lang==='zh' ? '請先掃描棧板條碼：' : 'Scan pallet barcode first:')) : (lang==='zh' ? '掃描桶號驗證：' : 'Scan container to verify:')}</div>
                           <form onSubmit={handleWizardFormSubmit} style={{display: 'flex', gap: '10px', marginBottom: '10px'}}>
                              <input type="text" autoFocus placeholder={hasPendingPalletSplit ? (activeSplitPallet ? (lang==='zh' ? '請掃描子包材號碼，不要掃棧板號' : 'Scan child container barcode, not pallet barcode') : (lang==='zh' ? '請先掃描棧板條碼' : 'Scan pallet barcode first')) : (lang==='zh' ? '請掃描任一桶號' : 'Scan any container barcode')} value={wizardScanInput} onChange={e => setWizardScanInput(e.target.value)} style={{ borderColor: '#e53935', borderWidth: '2px', fontSize: '18px', padding: '10px', flexGrow: 1, margin: 0 }}/>
                              <button type="submit" className="btn" style={{background: '#e53935', margin: 0}}>{hasPendingPalletSplit ? (lang==='zh' ? '加入' : 'Add') : t.btnVerify}</button>
                           </form>
                           {wizardToast && (<div style={{ padding: '10px', marginBottom: '10px', background: wizardToast.includes('✅') ? '#e8f5e9' : '#ffebee', color: wizardToast.includes('✅') ? '#2e7d32' : '#c62828', borderRadius: '8px', fontWeight: 'bold', textAlign: 'center', border: `2px solid ${wizardToast.includes('✅') ? '#4caf50' : '#e53935'}` }}>{wizardToast}</div>)}
                           {step1SplitState.active && step1SplitState.pallets.length > 0 && (
                             <div className="verify-list" style={{marginBottom: '12px'}}>
                               {step1SplitState.pallets.map((pallet) => (
                                 <div key={pallet.pallet_barcode} className={`verify-item ${(pallet.children || []).length >= getRequiredChildCountForPallet(pallet) ? 'verified' : ''}`} style={{display: 'block'}}>
                                   <div style={{display: 'flex', justifyContent: 'space-between', gap: '10px'}}>
                                     <span>🧱 {pallet.pallet_barcode}</span>
                                     <span>{(pallet.children || []).length >= getRequiredChildCountForPallet(pallet) ? (lang === 'zh' ? '拆分完成' : 'Split Complete') : `${(pallet.children || []).length} / ${getRequiredChildCountForPallet(pallet)}`}</span>
                                   </div>
                                   {(pallet.children || []).length > 0 && <div style={{marginTop: '6px', color: '#666', fontSize: '13px'}}>{pallet.children.join(', ')}</div>}
                                 </div>
                               ))}
                             </div>
                           )}
                           <div className="verify-list">
                              {wizContainers.map((c) => (
                                 <div key={c.container_barcode} className={`verify-item ${c.ext_verified ? 'verified' : ''}`}>
                                    <span>📦 {c.container_barcode}{c.source_pallet_barcode ? ` (${c.source_pallet_barcode})` : ''}</span><span>{c.ext_verified ? t.verified : t.pending}</span>
                                 </div>
                              ))}
                           </div>
                         </div>
                       )}
                     </div>
                  )}

                  {s === 'step2' && (
                     <div>
                        <label><strong>{t.lblCleanLine}</strong></label>
                        <select value={wizForm.cleaning_line || ''} onChange={e=>setWizForm({...wizForm, cleaning_line: e.target.value})}>
                           <option value="">{lang === 'zh' ? '-- 選擇線別 --' : '-- Select Line --'}</option>
                           {effectiveCleaningLineOptions.map(opt => (
                             <option key={String(opt.id || opt.value)} value={opt.value}>{getDropdownLabel(opt)}</option>
                           ))}
                        </select>
                        <div style={{background: '#fff5f5', border: '2px solid #e53935', borderRadius: '12px', padding: '12px 15px', marginTop: '15px', marginBottom: '10px'}}>
                           <div style={{fontWeight: 'bold', color: '#e53935', fontSize: '18px'}}>{lang==='zh' ? '掃描桶號驗證' : 'Scan Containers to Verify'}</div>
                           <div style={{color: '#666', marginTop: '6px'}}>{lang==='zh' ? `進度 ${wizContainers.filter(c => c.step2_verified).length} / ${wizContainers.length}` : `Progress ${wizContainers.filter(c => c.step2_verified).length} / ${wizContainers.length}`}</div>
                        </div>
                        <div style={{color: '#e53935', fontWeight: 'bold', marginTop: '15px', marginBottom: '5px'}}>🔫 {lang==='zh' ? '掃描桶號驗證：' : 'Scan container to verify:'}</div>
                        {currentBlockReason && s === 'step2' && <div style={{marginBottom: '10px', color: '#c62828', fontWeight: 'bold'}}>{currentBlockReason}</div>}<form onSubmit={handleWizardFormSubmit} style={{display: 'flex', gap: '10px', marginBottom: '10px'}}>
                           <input type="text" autoFocus disabled={!step2Ready} placeholder={lang==='zh' ? '請掃描任一桶號' : 'Scan any container barcode'} value={wizardScanInput} onChange={e => setWizardScanInput(e.target.value)} style={{ borderColor: '#e53935', borderWidth: '2px', fontSize: '18px', padding: '10px', flexGrow: 1, margin: 0, background: !step2Ready ? '#f1f1f1' : '#fff', cursor: !step2Ready ? 'not-allowed' : 'text' }}/>
                           <button type="submit" className="btn" disabled={!step2Ready} style={{background: '#e53935', margin: 0, opacity: !step2Ready ? 0.6 : 1, cursor: !step2Ready ? 'not-allowed' : 'pointer'}}>{t.btnVerify}</button>
                        </form>
                        {wizardToast && (<div style={{ padding: '10px', marginBottom: '10px', background: wizardToast.includes('✅') ? '#e8f5e9' : '#ffebee', color: wizardToast.includes('✅') ? '#2e7d32' : '#c62828', borderRadius: '8px', fontWeight: 'bold', textAlign: 'center', border: `2px solid ${wizardToast.includes('✅') ? '#4caf50' : '#e53935'}` }}>{wizardToast}</div>)}
                        <div className="verify-list">
                           {wizContainers.map((c) => (
                              <div key={c.container_barcode} className={`verify-item ${c.step2_verified ? 'verified' : ''}`}>
                                 <span>📦 {c.container_barcode}</span><span>{c.step2_verified ? t.verified : t.pending}</span>
                              </div>
                           ))}
                        </div>
                     </div>
                  )}

                  {s === 'step3' && (
                     <div>
                        <div className="form-grid">
                           <div><label><strong>{t.lblWO}</strong></label><input type="text" value={wizForm.work_order || ''} onChange={e=>setWizForm({...wizForm, work_order: e.target.value})}/></div>
                           <div>
                              <label><strong>{t.lblGun}</strong></label>
                              {gunNumberOptions.length > 0 ? (
                                <select value={wizForm.gun_number || ''} onChange={e=>setWizForm({...wizForm, gun_number: e.target.value})}>
                                  <option value="">{lang === 'zh' ? '-- 選擇 Gun Number --' : '-- Select Gun Number --'}</option>
                                  {gunNumberOptions.map(opt => (
                                    <option key={String(opt.id || opt.value)} value={opt.value}>{getDropdownLabel(opt)}</option>
                                  ))}
                                </select>
                              ) : (
                                <input type="text" value={wizForm.gun_number || ''} onChange={e=>setWizForm({...wizForm, gun_number: e.target.value})}/>
                              )}
                           </div>
                        </div>
                        <h3 style={{marginTop: '15px'}}>💧 {lang==='zh' ? '逐桶填寫重量' : 'Fill Weights One by One'}</h3>
                        <div style={{background: '#f5f9ff', border: '2px solid #0071e3', borderRadius: '12px', padding: '15px', marginBottom: '12px'}}>
                           <div style={{fontWeight: 'bold', color: '#0071e3', fontSize: '18px'}}>{lang==='zh' ? '先掃描桶號，再填寫重量' : 'Scan Container Before Filling'}</div>
                           <div style={{color: '#666', marginTop: '6px'}}>{lang==='zh' ? `已完成 ${wizContainers.filter(c => c.step3_saved).length} / ${wizContainers.length}` : `Completed ${wizContainers.filter(c => c.step3_saved).length} / ${wizContainers.length}`}</div>
                        </div>
                        <div style={{color: '#0071e3', fontWeight: 'bold', marginTop: '15px', marginBottom: '5px'}}>🔫 {lang==='zh' ? '掃描桶號開始填寫：' : 'Scan container to fill:'}</div>
                        {currentBlockReason && s === 'step3' && <div style={{marginBottom: '10px', color: '#c62828', fontWeight: 'bold'}}>{currentBlockReason}</div>}<form onSubmit={handleWizardFormSubmit} style={{display: 'flex', gap: '10px', marginBottom: '12px'}}>
                           <input type="text" autoFocus disabled={!step3Ready} placeholder={lang==='zh' ? '請掃描任一桶號' : 'Scan any container barcode'} value={wizardScanInput} onChange={e => setWizardScanInput(e.target.value)} style={{ borderColor: '#0071e3', borderWidth: '2px', fontSize: '18px', padding: '10px', flexGrow: 1, margin: 0, background: !step3Ready ? '#f1f1f1' : '#fff', cursor: !step3Ready ? 'not-allowed' : 'text' }}/>
                           <button type="submit" className="btn" disabled={!step3Ready} style={{background: '#0071e3', margin: 0, opacity: !step3Ready ? 0.6 : 1, cursor: !step3Ready ? 'not-allowed' : 'pointer'}}>{lang==='zh' ? '選取' : 'Select'}</button>
                        </form>
                        {step3ActiveContainer && (
                           <div style={{background: '#fff', border: '2px solid #0071e3', padding: '15px', borderRadius: '8px', marginBottom: '12px'}}>
                              <strong style={{fontSize: '20px', color: '#0071e3'}}>📦 {step3ActiveContainer.container_barcode}</strong>
                              <div className="weight-input-group">
                                 <div className="weight-box"><label>{lang==='zh' ? 'Empty Wt (空桶)' : 'Empty Wt'}</label><input type="number" value={step3ActiveContainer.empty_weight || ''} onChange={e => updateCurrentStep3Field('empty_weight', e.target.value)}/></div>
                                 <div className="weight-box"><label>{lang==='zh' ? 'Setting Wt (設定)' : 'Setting Wt'}</label><input type="number" value={step3ActiveContainer.setting_weight || ''} onChange={e => updateCurrentStep3Field('setting_weight', e.target.value)}/></div>
                                 <div className="weight-box"><label>{lang==='zh' ? 'Filling Wt (實際)' : 'Filling Wt'}</label><input type="number" value={step3ActiveContainer.filling_weight || ''} onChange={e => updateCurrentStep3Field('filling_weight', e.target.value)}/></div>
                              </div>
                              {step3WeightSafety && (
                                <div className={`weight-safety-box ${step3WeightSafety.warning ? 'weight-safety-warning' : 'weight-safety-normal'}`}>
                                  <div><strong>{lang==='zh' ? '淨重' : 'Net Weight'}:</strong> {step3WeightSafety.net}</div>
                                  <div><strong>{lang==='zh' ? '目標值' : 'Target'}:</strong> {step3WeightSafety.target || '-'} {step3WeightSafety.target ? `(${Math.round(step3WeightSafety.tolerance * 100)}% ${lang==='zh' ? '容差' : 'tolerance'})` : ''}</div>
                                  {step3WeightSafety.warning && <div style={{marginTop: '4px'}}>⚠ {lang==='zh' ? '重量偏差超出容差，請再次確認。' : 'Weight deviation exceeds tolerance. Please double-check.'}</div>}
                                </div>
                              )}
                              {step3CycleMeta && (
                                <div className="cycle-hint-box">
                                  <strong>{lang==='zh' ? '回收桶使用次數' : 'Reusable Cycle'}:</strong> {step3CycleMeta.usage} / {step3CycleMeta.maxUses || '-'}
                                  <span style={{marginLeft: '8px', fontWeight: 'bold', color: step3CycleMeta.status.key === 'warning' || step3CycleMeta.status.key === 'limit' ? '#ef6c00' : '#2e7d32'}}>{step3CycleMeta.status.label}</span>
                                </div>
                              )}
                              <div style={{display: 'flex', justifyContent: 'flex-end', marginTop: '10px'}}>
                                 <button className="btn" disabled={!step3Ready || !(step3ActiveContainer && step3ActiveContainer.empty_weight && step3ActiveContainer.setting_weight && step3ActiveContainer.filling_weight)} style={{background: '#0071e3', opacity: (!step3Ready || !(step3ActiveContainer && step3ActiveContainer.empty_weight && step3ActiveContainer.setting_weight && step3ActiveContainer.filling_weight)) ? 0.6 : 1, cursor: (!step3Ready || !(step3ActiveContainer && step3ActiveContainer.empty_weight && step3ActiveContainer.setting_weight && step3ActiveContainer.filling_weight)) ? 'not-allowed' : 'pointer'}} onClick={saveCurrentStep3Container}>{lang==='zh' ? '儲存目前桶號' : 'Save Current Container'}</button>
                              </div>
                           </div>
                        )}
                        <div className="verify-list">
                           {wizContainers.map((c) => {
                              const done = !!c.step3_saved;
                              const isActive = step3ActiveContainer && step3ActiveContainer.container_barcode === c.container_barcode;
                              return (
                                 <div key={c.container_barcode} className={`verify-item ${done ? 'verified' : ''}`} style={!done && isActive ? {borderLeft: '5px solid #0071e3', background: '#f5f9ff'} : {}}>
                                    <span>📦 {c.container_barcode}</span>
                                    <span>{done ? (lang==='zh' ? '✅ 已填寫' : '✅ Saved') : (isActive ? (lang==='zh' ? '填寫中' : 'In Progress') : (lang==='zh' ? '等待中' : 'Waiting...'))}</span>
                                 </div>
                              );
                           })}
                        </div>
                     </div>
                  )}

                  {((s === 4 || s === 'step4') || (s === 5 || s === 'step5')) && (
                     <div>
                        {(s === 5 || s === 'step5') && (
                          <div style={{background: '#f8fbff', border: '2px solid #90caf9', borderRadius: '12px', padding: '12px 15px', marginBottom: '12px'}}>
                            {(() => {
                              const packagingAssignments = wizForm.packaging_pallet_assignments || {};
                              const activePalletBarcode = String(wizForm.packaging_pallet_barcode || '').trim().toUpperCase();
                              const activePalletCount = activePalletBarcode ? wizContainers.filter(c => String(packagingAssignments[c.container_barcode] || '').trim().toUpperCase() === activePalletBarcode).length : 0;
                              const groupedPallets = Object.entries(packagingAssignments).reduce((acc, [containerBarcode, palletBarcode]) => {
                                const key = String(palletBarcode || '').trim().toUpperCase();
                                if (!key) return acc;
                                acc[key] = acc[key] || [];
                                acc[key].push(containerBarcode);
                                return acc;
                              }, {});
                              return (
                                <>
                                  <div style={{fontWeight: 'bold', color: '#1565c0', marginBottom: '8px'}}>{lang === 'zh' ? '目前新棧板號碼（每個新棧板最多 4 桶）' : 'Current outbound pallet barcode (max 4 containers per pallet)'}</div>
                                  <input type="text" placeholder={lang === 'zh' ? '請掃描或輸入新的棧板號碼；滿 4 桶後請換下一個' : 'Scan or enter a new pallet barcode; switch after 4 containers'} value={wizForm.packaging_pallet_barcode || ''} onChange={e=>setWizForm({...wizForm, packaging_pallet_barcode: e.target.value.toUpperCase()})} style={{marginBottom: '0', borderColor: '#1565c0'}} />
                                  <div className="small-muted" style={{marginTop: '8px'}}>
                                    {activePalletBarcode
                                      ? (lang === 'zh' ? `目前棧板 ${activePalletBarcode}：${activePalletCount} / 4 桶` : `Current pallet ${activePalletBarcode}: ${activePalletCount} / 4 containers`)
                                      : (lang === 'zh' ? '請先輸入新棧板號碼，再掃描對應桶號。' : 'Enter a new pallet barcode before scanning containers.')}
                                  </div>
                                  {Object.keys(groupedPallets).length > 0 && (
                                    <div style={{marginTop: '10px', background: '#ffffff', border: '1px solid #d9e8ff', borderRadius: '10px', padding: '10px 12px'}}>
                                      <div style={{fontWeight: 'bold', color: '#1565c0', marginBottom: '8px'}}>{lang === 'zh' ? '已建立的新棧板' : 'Created outbound pallets'}</div>
                                      {Object.entries(groupedPallets).map(([palletBarcode, containerBarcodes]) => (
                                        <div key={palletBarcode} style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #eef4ff'}}>
                                          <div>
                                            <div style={{fontWeight: 'bold'}}>{palletBarcode}</div>
                                            <div className="small-muted">{containerBarcodes.join(', ')}</div>
                                          </div>
                                          <div style={{fontWeight: 'bold', color: containerBarcodes.length >= 4 ? '#2e7d32' : '#ef6c00'}}>{containerBarcodes.length} / 4</div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        )}
                        <div style={{background: '#fff5f5', border: '2px solid #e53935', borderRadius: '12px', padding: '12px 15px', marginBottom: '10px'}}>
                           <div style={{fontWeight: 'bold', color: '#e53935', fontSize: '18px'}}>{lang==='zh' ? '掃描桶號完成驗證' : ((s === 4 || s === 'step4') ? 'Scan Containers for Dump Test' : 'Scan Containers for Packaging')}</div>
                           <div style={{color: '#666', marginTop: '6px'}}>{lang==='zh' ? `進度 ${wizContainers.filter(c => (s === 4 || s === 'step4') ? c.step4_verified : c.step5_verified).length} / ${wizContainers.length}` : `Progress ${wizContainers.filter(c => (s === 4 || s === 'step4') ? c.step4_verified : c.step5_verified).length} / ${wizContainers.length}`}</div>
                        </div>
                        <div style={{color: '#e53935', fontWeight: 'bold', fontSize: '18px', marginBottom: '5px'}}>🔫 {(s === 4 || s === 'step4') ? (lang==='zh' ? '掃描桶號驗證 Dump Test：' : 'Scan container to verify dump test:') : (lang==='zh' ? '掃描桶號驗證包裝：' : 'Scan container to verify packaging:')}</div>
                        <form onSubmit={handleWizardFormSubmit} style={{display: 'flex', gap: '10px', marginBottom: '10px'}}>
                           <input type="text" autoFocus placeholder={lang==='zh' ? '請掃描任一桶號' : 'Scan any container barcode'} value={wizardScanInput} onChange={e => setWizardScanInput(e.target.value)} style={{ borderColor: '#e53935', borderWidth: '2px', fontSize: '18px', padding: '10px', flexGrow: 1, margin: 0 }}/>
                           <button type="submit" className="btn" style={{background: '#e53935', margin: 0}}>{t.btnVerify}</button>
                        </form>
                        {wizardToast && (<div style={{ padding: '10px', marginBottom: '10px', background: wizardToast.includes('✅') ? '#e8f5e9' : '#ffebee', color: wizardToast.includes('✅') ? '#2e7d32' : '#c62828', borderRadius: '8px', fontWeight: 'bold', textAlign: 'center', border: `2px solid ${wizardToast.includes('✅') ? '#4caf50' : '#e53935'}` }}>{wizardToast}</div>)}
                        <div className="verify-list">
                           {wizContainers.map((c) => {
                              const isVerified = (s === 4 || s === 'step4') ? c.step4_verified : c.step5_verified;
                              const assignedPallet = (s === 5 || s === 'step5') ? String((wizForm.packaging_pallet_assignments || {})[c.container_barcode] || '').trim().toUpperCase() : '';
                              return (
                                 <div key={c.container_barcode} className={`verify-item ${isVerified ? 'verified' : ''}`}>
                                    <span style={{fontSize: '18px'}}>📦 {c.container_barcode}{assignedPallet ? ` → ${assignedPallet}` : ''}</span>
                                    <span style={{fontSize: '18px'}}>{isVerified ? t.verified : t.pending}</span>
                                 </div>
                              );
                           })}
                        </div>
                     </div>
                  )}

                  <div className="modal-actions" style={{marginTop: '30px'}}>
                     <button className={`btn ${s===5 ? 'btn-success' : ''}`} disabled={saveNextDisabled} style={s!==5 ? {background: '#9c27b0', padding: '15px', fontSize: '18px', width: '100%', opacity: saveNextDisabled ? 0.6 : 1, cursor: saveNextDisabled ? 'not-allowed' : 'pointer'} : {padding: '15px', fontSize: '18px', width: '100%', opacity: saveNextDisabled ? 0.6 : 1, cursor: saveNextDisabled ? 'not-allowed' : 'pointer'}} onClick={handleWizardSaveNext}>
                        {s === 'step5' ? t.btnFinish : t.btnSaveNext}
                     </button>
                  </div>
               </div>
            </div>
         );
      };

      const getDropdownLabel = (option) => {
        if (!option) return '';
        return lang === 'zh'
          ? String(option.label_zh || option.label_en || option.value || '')
          : String(option.label_en || option.label_zh || option.value || '');
      };
      const cleaningLineOptions = dropdownOptions.filter(opt => String(opt.category || '') === 'cleaning_line');
      const gunNumberOptions = dropdownOptions.filter(opt => String(opt.category || '') === 'gun_number');
      const customerOptions = dropdownOptions.filter(opt => ['customer', 'specific_customer'].includes(String(opt.category || '').trim()));
      const effectiveCleaningLineOptions = cleaningLineOptions.length > 0
        ? cleaningLineOptions
        : [
            { value: 'Line A', label_en: 'Line A', label_zh: 'Line A' },
            { value: 'Line B', label_en: 'Line B', label_zh: 'Line B' }
          ];

      const northShelves = shelves.filter(s => s.warehouse === 'North Warehouse'); const northTotal = northShelves.length; const northUsed = northShelves.filter(s => s.status === 'occupied').length; const northUsedRate = northTotal === 0 ? 0 : Math.round((northUsed / northTotal) * 100); const northEmptyRate = northTotal === 0 ? 0 : 100 - northUsedRate;
      const southShelves = shelves.filter(s => s.warehouse === 'South Warehouse'); const southTotal = southShelves.length; const southUsed = southShelves.filter(s => s.status === 'occupied').length; const southUsedRate = southTotal === 0 ? 0 : Math.round((southUsed / southTotal) * 100); const southEmptyRate = southTotal === 0 ? 0 : 100 - southUsedRate;
      const mesPendingRawItems = prodBatches.filter(b => normalizeBatchStatus(b.status) === 'released');
      const activeBatches = prodBatches.filter(b => normalizeBatchStatus(b.status) === 'in_progress');
      const completedBatches = prodBatches.filter(b => normalizeBatchStatus(b.status) === 'completed');
      const warehouseRawTurnoverItems = turnoverItems.filter(item => {
        const itemType = normalizeTurnoverItemType(item.item_type || 'material');
        const flowStatus = normalizeTurnoverFlowStatus(item.flow_status || 'pending');
        return ['material', 'container', 'pallet', 'reusable_container'].includes(itemType) && ['pending', 'in_production'].includes(flowStatus);
      });
      const finishedTurnoverItems = turnoverItems.filter(item => {
        const itemType = normalizeTurnoverItemType(item.item_type || 'material');
        const flowStatus = String(item.flow_status || '');
        return itemType === 'batch' && ['completed', 'assigned', 'shipped'].includes(flowStatus);
      });
      const warehouseTurnoverRows = [
        ...warehouseRawTurnoverItems.map(item => {
          const flowStatus = normalizeTurnoverFlowStatus(item.flow_status || 'pending');
          const isInProduction = flowStatus === 'in_production';
          const isStep1Pending = flowStatus === 'pending';
          const isPalletItem = normalizeTurnoverItemType(item.item_type || 'material') === 'pallet';
          return ({
          rowKey: `raw-${item.id}`,
          rowType: 'raw',
          id: item.id,
          code: item.product_barcode,
          flowStatus,
          statusLabel: isInProduction
            ? (lang === 'zh' ? '已開始 MES / 生產中' : 'MES Started / In Production')
            : isPalletItem
              ? (lang === 'zh' ? '等待 External Cleaning（棧板拆分）' : 'Waiting for External Cleaning (Pallet Split)')
              : (lang === 'zh' ? '等待 External Cleaning' : 'Waiting for External Cleaning'),
          opName: resolveUserName(item.updated_by),
          eventTime: item.updated_at || item.created_at,
          actionDate: item.batch_no || '',
          displayDate: item.updated_at || item.created_at ? String(item.updated_at || item.created_at).split('T')[0] : '',
          material_code: item.material_code || deriveMaterialCodeFromBarcode(item.product_barcode),
          item_type: normalizeTurnoverItemType(item.item_type || 'material'),
          canSelect: !isInProduction,
          canReturn: !isInProduction,
          canAdvance: false
        });
        }),
        ...finishedTurnoverItems.map(item => {
          const batch = prodBatches.find(b => String(b.batch_no) === String(item.batch_no || item.product_barcode || '')) || {};
          const qtyMatch = String(item.notes || '').match(/qty=(\d+)/i);
          return {
            rowKey: `batch-${item.batch_no || item.product_barcode}`,
            rowType: 'completed_batch',
            id: item.batch_no || item.product_barcode,
            turnoverId: item.id,
            batch_no: item.batch_no || item.product_barcode,
            outboundBarcode: String(item.product_barcode || item.batch_no || '').trim().toUpperCase(),
            code: String(item.product_barcode || item.batch_no || '').trim().toUpperCase(),
            flowStatus: normalizeTurnoverFlowStatus(item.flow_status || 'completed'),
            statusLabel: lang === 'zh' ? '已完成' : 'Completed',
            opName: resolveUserName(batch.created_by || item.updated_by),
            eventTime: item.updated_at || item.created_at || batch.updated_at || batch.created_at,
            displayDate: String(item.updated_at || item.created_at || batch.updated_at || batch.created_at || '').split('T')[0],
            canSelect: true,
            canReturn: false,
            canAdvance: true,
            totalContainers: Number((qtyMatch && qtyMatch[1]) || batch.total_containers || 0)
          };
        })
      ].sort((a, b) => String(b.eventTime || '').localeCompare(String(a.eventTime || '')));
      const selectedWarehouseTurnoverRows = warehouseTurnoverRows.filter(row => selectedWarehouseTurnover.includes(row.rowKey));
      const selectedWarehouseRaw = selectedWarehouseTurnoverRows.filter(row => row.rowType === 'raw' && row.canReturn);
      const selectedWarehouseStep1 = selectedWarehouseTurnoverRows.filter(row => row.rowType === 'raw' && row.flowStatus === 'pending');
      const selectedWarehouseCompleted = selectedWarehouseTurnoverRows.filter(row => row.rowType === 'completed_batch' && row.canAdvance);
      const allowedViews = getAllowedViews(currentRole);
      const roleLabel = getRoleLabel(currentRole);
      const roleBadgeClass = getRoleBadgeClass(currentRole);
      const dashboardBatchRows = prodBatches
        .filter(b => ['released', 'in_progress', 'completed'].includes(normalizeBatchStatus(b.status)))
        .map(batch => {
          const containers = prodContainers.filter(c => c.batch_no === batch.batch_no);
          const progress = getBatchProgressMeta(batch, containers);
          return {
            ...batch,
            progress_percent: progress.percent,
            progress_detail: progress.detail,
            total_containers_safe: progress.total || containers.length || Number(batch.total_containers || 0),
            stage_label: getBatchStageLabel(batch.status, batch.material_code, !!batch.mes_started)
          };
        })
        .sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) * -1);
      const todayKey = new Date().toISOString().split('T')[0];
      const dashboardKpis = {
        running: activeBatches.length,
        completedToday: prodBatches.filter(b => ['completed', 'transferred'].includes(normalizeBatchStatus(b.status)) && String(b.last_step5_completed_at || b.updated_at || b.created_at || '').startsWith(todayKey)).length,
        waitingOutbound: finishedTurnoverItems.length
      };

      // 💡 登入區塊完美補回
      if (!authReady) {
        return (
          <div className="login-container">
            <div className="login-card">
              <h1 style={{fontSize: '32px', margin: '0 0 10px 0'}}>{t.loginTitle}</h1>
              <p style={{color: '#666', marginBottom: '10px'}}>{t.authChecking || 'Checking session...'}</p>
            </div>
          </div>
        );
      }

      if (!currentUser) {
        return (
          <LoginPage
            t={t}
            lang={lang}
            loginEmail={loginEmail}
            setLoginEmail={setLoginEmail}
            loginPassword={loginPassword}
            setLoginPassword={setLoginPassword}
            handleLogin={handleLogin}
            setLang={setLang}
            modal={modal}
            closeModal={closeModal}
          />
        );
      }

      const safeHistoryData = Array.isArray(historyModal.data) ? historyModal.data : [];

      return (
        <div>
          {wizard.isOpen && renderWizard()}
          
          <ModalDialog modal={modal} closeModal={closeModal} />

          <HistoryModal
            historyModal={historyModal}
            setHistoryModal={setHistoryModal}
            safeHistoryData={safeHistoryData}
            t={t}
            lang={lang}
          />

          <AppShell
            t={t}
            lang={lang}
            currentUser={currentUser}
            authEmail={authUser?.email || ''}
            roleLabel={roleLabel}
            roleBadgeClass={roleBadgeClass}
            handleLogout={handleLogout}
            setLang={setLang}
            allowedViews={allowedViews}
            currentView={currentView}
            setCurrentView={(view) => {
              setCurrentView(view);
              if (view === 'inbound') setActiveWarehouse('North Warehouse');
              if (view === 'outbound') setActiveWarehouse('South Warehouse');
            }}
          >
            <MainViewRouter
              currentView={currentView}
              t={t}
              lang={lang}
              handleExportCSV={handleExportCSV}
              northUsed={northUsed}
              northTotal={northTotal}
              northUsedRate={northUsedRate}
              northEmptyRate={northEmptyRate}
              southUsed={southUsed}
              southTotal={southTotal}
              southUsedRate={southUsedRate}
              southEmptyRate={southEmptyRate}
              dashboardKpis={dashboardKpis}
              dashboardBatchRows={dashboardBatchRows}
              completedBatches={completedBatches}
              transferCategory={transferCategory}
              setTransferCategory={setTransferCategory}
              availableCategories={availableCategories}
              categoryCounts={categoryCounts}
              transferQty={transferQty}
              setTransferQty={setTransferQty}
              handleSmartSelectForTurnover={handleSmartSelectForTurnover}
              inboundTransferSelected={inboundTransferSelected}
              setInboundTransferSelected={setInboundTransferSelected}
              handleTransferInboundToTurnover={handleTransferInboundToTurnover}
              batchInput={batchInput}
              setBatchInput={setBatchInput}
              handleAddPendingInbound={handleAddPendingInbound}
              pendingItems={pendingItems}
              autoAssignZone={autoAssignZone}
              setAutoAssignZone={setAutoAssignZone}
              shelves={shelves}
              handleAutoAssign={handleAutoAssign}
              handleRequestRemovePending={handleRequestRemovePending}
              selectedPending={selectedPending}
              setSelectedPending={setSelectedPending}
              renderMap={renderMap}
              outboundAssignItems={outboundAssignItems}
              autoAssignZoneOutbound={autoAssignZoneOutbound}
              setAutoAssignZoneOutbound={setAutoAssignZoneOutbound}
              handleAutoAssignOutbound={handleAutoAssignOutbound}
              handleRequestRemoveOutboundAssign={handleRequestRemoveOutboundAssign}
              selectedOutboundAssign={selectedOutboundAssign}
              setSelectedOutboundAssign={setSelectedOutboundAssign}
              outboundInput={outboundInput}
              setOutboundInput={setOutboundInput}
              handleAddOutboundList={handleAddOutboundList}
              outboundPending={outboundPending}
              setOutboundPending={setOutboundPending}
              handlePickAllFound={handlePickAllFound}
              outboundNotFound={outboundNotFound}
              setOutboundNotFound={setOutboundNotFound}
              zebraInput={zebraInput}
              setZebraInput={setZebraInput}
              zebraToast={zebraToast}
              handleZebraSubmit={handleZebraSubmit}
              mesPendingRawItems={mesPendingRawItems}
              selectedMesPending={selectedMesPending}
              setSelectedMesPending={setSelectedMesPending}
              handleStartMesFromPending={handleStartMesFromPending}
              prodContainers={prodContainers}
              deriveSingleMaterialCodeFromBarcodes={deriveSingleMaterialCodeFromBarcodes}
              getBatchDisplayStepStatus={getBatchDisplayStepStatus}
              getMesStepLabel={getMesStepLabel}
              normalizeBatchStatus={normalizeBatchStatus}
              getMaterialDisplayText={getMaterialDisplayText}
              resolveUserName={resolveUserName}
              activeBatches={activeBatches}
              handleOpenEbr={handleOpenEbr}
              warehouseTurnoverRows={warehouseTurnoverRows}
              selectedWarehouseTurnover={selectedWarehouseTurnover}
              setSelectedWarehouseTurnover={setSelectedWarehouseTurnover}
              selectedWarehouseStep1={selectedWarehouseStep1}
              selectedWarehouseRaw={selectedWarehouseRaw}
              selectedWarehouseCompleted={selectedWarehouseCompleted}
              handleWarehouseCompleteStep1={handleWarehouseCompleteStep1}
              handleWarehouseReturnToInbound={handleWarehouseReturnToInbound}
              handleWarehouseAdvanceToOutbound={handleWarehouseAdvanceToOutbound}
              renderRecyclePage={renderRecyclePage}
            />
          </AppShell>
        </div>
      );
    }

export default App;
