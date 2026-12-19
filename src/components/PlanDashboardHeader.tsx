import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import WorkspaceMenu from "@/components/WorkspaceMenu";
import type { AccountQuotaUsage } from "@/lib/quotas";

export default function PlanDashboardHeader({
  displayName,
  username,
  avatarUrl,
  email,
  quota,
}: {
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  quota?: AccountQuotaUsage | null;
}) {
  return (
    <header className="dashboard-header plan-dashboard-header">
      <Link className="auth-brand" href="/dashboard" aria-label="hiplah dashboard">
        <BrandMark />
        <span>hiplah</span>
      </Link>
      <nav className="dashboard-nav-links" aria-label="Dashboard navigation">
        <WorkspaceMenu
          displayName={displayName}
          username={username}
          avatarUrl={avatarUrl}
          email={email}
          quota={quota}
        />
      </nav>
    </header>
  );
}
