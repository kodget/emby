import { WorkspaceHeader } from "@/components/ui/workspace-header";
import Link from "next/link";

import { BattlesDashboard } from "@/components/battles/battles-dashboard";
import { JoinBattle } from "@/components/battles/join-battle";
import { FeatureIcon } from "@/components/brand/feature-icon";

export const metadata = {
  title: "Brain Battles | Emby",
  description: "Compete with your classmates in real-time quiz challenges.",
};

export default function BattlesPage() {
  return (
    <div className="workspace-page">
      <WorkspaceHeader mascot="celebrate" symbol="battle" title="Brain Battles"
        description="Test your knowledge by competing with your classmates." />
      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_1.3fr]">
        <div className="space-y-4">
          <JoinBattle />
          <Link
            href="/battles/create"
            className="press card-3d card-3d-hover flex items-center gap-3 p-4"
          >
            <FeatureIcon name="battle" size="md" />
            <span className="min-w-0 flex-1">
              <span className="block font-display text-[15px] font-semibold">
                Host a battle
              </span>
              <span className="block text-xs text-muted-foreground">
                Create a quiz for your class
              </span>
            </span>
          </Link>
        </div>

        <BattlesDashboard />
      </div>
    </div>
  );
}
