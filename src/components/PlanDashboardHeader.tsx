"use client";

import Link from "next/link";
import BrandMark from "@/components/BrandMark";
import { useOnlineStatus } from "@/components/OfflineProvider";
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
  const online = useOnlineStatus();

  return (
    <header className="dashboard-header plan-dashboard-header">
      <Link
        className="auth-brand"
        href={online ? "/dashboard" : "/offline"}
        aria-label={online ? "hiplah dashboard" : "hiplah Offline Packs"}
      >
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
