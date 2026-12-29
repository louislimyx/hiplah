export default function WorkspaceRouteSkeleton({
  variant = "workspace",
}: {
  variant?: "hub" | "workspace" | "viewer";
}) {
  return (
    <div
      className="route-skeleton-page"
      role="status"
      aria-live="polite"
      aria-label="Loading workspace"
    >
      <div className="route-skeleton-bar">
        <span className="route-skeleton-pill route-skeleton-pill-sm" />
        {variant === "workspace" && (
          <div className="route-skeleton-tabs" aria-hidden="true">
            <span className="route-skeleton-pill route-skeleton-pill-tab" />
            <span className="route-skeleton-pill route-skeleton-pill-tab" />
            <span className="route-skeleton-pill route-skeleton-pill-tab" />
            <span className="route-skeleton-pill route-skeleton-pill-tab" />
          </div>
        )}
        <span className="route-skeleton-pill route-skeleton-pill-icon" />
      </div>

      <main className="route-skeleton-main">
        {variant === "hub" ? (
          <>
            <div className="route-skeleton-head">
              <span className="route-skeleton-line route-skeleton-line-title" />
              <span className="route-skeleton-line route-skeleton-line-sub" />
            </div>
            <div className="route-skeleton-grid">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <div key={idx} className="route-skeleton-card">
                  <div className="route-skeleton-media" />
                  <div className="route-skeleton-card-body">
                    <span className="route-skeleton-line route-skeleton-line-md" />
                    <span className="route-skeleton-line route-skeleton-line-sm" />
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : variant === "viewer" ? (
          <div className="route-skeleton-viewer">
            <div className="route-skeleton-stage" />
            <div className="route-skeleton-strip">
              {[0, 1, 2, 3, 4, 5].map((idx) => (
                <span key={idx} className="route-skeleton-thumb" />
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="route-skeleton-head">
              <span className="route-skeleton-line route-skeleton-line-title" />
              <span className="route-skeleton-line route-skeleton-line-sub" />
            </div>
            <div className="route-skeleton-stack">
              <div className="route-skeleton-panel route-skeleton-panel-tall" />
              <div className="route-skeleton-panel" />
              <div className="route-skeleton-panel" />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
