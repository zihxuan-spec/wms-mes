Smart WMS / MES V2 Final Full Split

What changed in this package:
- App shell routing extracted into src/views/MainViewRouter.jsx
- MES board extracted into src/views/MESView.jsx
- Turnover board extracted into src/views/TurnoverView.jsx
- Zebra scanner page extracted into src/views/ZebraView.jsx
- Global modal extracted into src/components/modals/ModalDialog.jsx
- History modal extracted into src/components/modals/HistoryModal.jsx
- localStorage-backed state unified with src/hooks/usePersistentState.js
- mobile detection unified with src/hooks/useResponsiveMobile.js
- Production build verified successfully with npm run build

Notes:
- This package is a large structural split of the uploaded V1 codebase.
- Core business logic is still in App.jsx, but the main render layer and repeated browser-state helpers are now modularized.
- This is intended as a stable "single-drop" refactor baseline you can continue from.

Verified:
- npm install
- npm run build
