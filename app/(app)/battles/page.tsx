import { Pattern } from "@/components/brand/pattern";
import Link from "next/link";

import { BattlesDashboard } from "@/components/battles/battles-dashboard";
import { JoinBattle } from "@/components/battles/join-battle";
import { Axo } from "@/components/brand/axo";
import { FeatureIcon } from "@/components/brand/feature-icon";

export const metadata = {
  title: "Brain Battles | Emby",
  description: "Compete with your classmates in real-time quiz challenges.",
};

export default function BattlesPage() {
  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6">
      <section className="overflow-hidden rounded-3xl bg-[#201944] text-white">
        <div className="flex items-center justify-between gap-3 p-5 sm:p-9">
          <div>
            <h1 className="font-display text-3xl font-bold sm:text-5xl">
              Brain Battles
            </h1>
            <p className="mt-3 text-sm sm:text-base text-white/90">
              Test your knowledge by competing with your classmates.
            </p>
          </div>
          <Axo pose="celebrate" size="lg" className="w-20 sm:w-32" />
        </div>
        <Pattern purpose="practical" scale={128} className="h-4" />
      </section>
      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_1.3fr]">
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
