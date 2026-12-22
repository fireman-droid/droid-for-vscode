const placeholderRows = [0, 1, 2, 3];

function LoadingTile() {
  return <span className="management-row-tile" data-tone="idle" aria-hidden="true" />;
}

function LoadingTitle() {
  return <div className="management-rich-main"><div className="management-loading-title"><span className="management-loading-line" /><span className="management-loading-line management-loading-detail" /></div></div>;
}

export function SessionListLoading() {
  return <>{placeholderRows.map(row => <div key={row} className="management-rich-row" aria-hidden="true">
    <LoadingTile /><LoadingTitle /><span className="management-loading-line w-16" />
  </div>)}</>;
}

export function MissionListLoading() {
  return <>{placeholderRows.map(row => <div key={row} className="management-rich-row" aria-hidden="true">
    <LoadingTile /><LoadingTitle /><span className="management-loading-line w-24" />
  </div>)}</>;
}
