import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import ProfileMenu from "@/components/ProfileMenu";
import WorkspaceMenu from "@/components/WorkspaceMenu";

export default function PlanDashboardHeader({
  displayName,
  username,
  avatarUrl,
  email,
}: {
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
}) {
  return (
    <header className="dashboard-header plan-dashboard-header">
      <Link className="auth-brand" href="/dashboard" aria-label="hiplah dashboard">
        <BrandMark />
        <span>hiplah</span>
      </Link>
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
