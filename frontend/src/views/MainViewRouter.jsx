import React from "react";
import DashboardPage from "../pages/DashboardPage.jsx";
import InboundPage from "../pages/InboundPage.jsx";
import OutboundPage from "../pages/OutboundPage.jsx";
import ZebraView from "./ZebraView.jsx";
import MESView from "./MESView.jsx";
import TurnoverView from "./TurnoverView.jsx";

export default function MainViewRouter(props) {
  const { currentView, renderRecyclePage, renderMap } = props;
  switch (currentView) {
    case 'zebra': return <ZebraView {...props} />;
    case 'dashboard': return <DashboardPage {...props} />;
    case 'inbound': return <InboundPage {...props} />;
    case 'outbound': return <OutboundPage {...props} />;
    case 'mes': return <MESView {...props} />;
    case 'turnover': return <TurnoverView {...props} />;
    case 'recycle': return renderRecyclePage();
    case 'map': return renderMap();
    default: return null;
  }
}
