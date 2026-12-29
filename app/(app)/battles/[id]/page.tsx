import { BattleArena } from "@/components/battles/battle-arena";

export const metadata = {
  title: "Battle Arena | Emby",
  description: "Live Brain Battle Arena",
};

export default async function BattleArenaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <div className="workspace-page">
      <BattleArena battleId={id} />
    </div>
  );
}
