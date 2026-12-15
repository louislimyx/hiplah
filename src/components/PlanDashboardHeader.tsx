import Link from "next/link";
import ProfileMenu from "@/components/ProfileMenu";
import WorkspaceMenu from "@/components/WorkspaceMenu";

export default function PlanDashboardHeader({
  displayName,
  username,
  avatarUrl,
  email,
  builderPlanId,
  onImport,
}: {
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  builderPlanId?: string;
  onImport?: () => void;
}) {
  return (
    <header className="dashboard-header plan-dashboard-header">
      <Link className="auth-brand" href="/dashboard" aria-label="hiplah dashboard">
        <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
          <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
          <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
        </svg>
        <span>hiplah</span>
      </Link>
      {builderPlanId && (
        <div className="plan-builder-header-actions">
          <Link href="/dashboard/plans">← Plans</Link>
          <button type="button" onClick={onImport}>Import from AI</button>
          <Link href={`/dashboard/plans/${builderPlanId}`}>View Plan</Link>
        </div>
      )}
      <nav className="dashboard-nav-links" aria-label="Dashboard account navigation">
        <ProfileMenu
          displayName={displayName}
          username={username}
          avatarUrl={avatarUrl}
          email={email}
        />
        <WorkspaceMenu />
      </nav>
    </header>
  );
}
