import { CreateBattle } from "@/components/battles/create-battle";

export const metadata = {
  title: "Create Brain Battle | Emby",
  description: "Configure and host a new Brain Battle",
};

export default function CreateBattlePage() {
  return (
    <div className="workspace-page">
      <CreateBattle />
    </div>
  );
}
