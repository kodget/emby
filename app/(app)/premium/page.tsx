"use client";
import { Crown } from "lucide-react";
import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { Checkout } from "@/components/premium/checkout";

export default function PremiumPage() {
  return (
    <div className="workspace-page">
      <WorkspaceHeader
        className="mb-5"
        symbol={Crown}
        title="Emby Premium"
        description="Compare monthly and yearly prices for the same study tools."
      />
      <Checkout />
    </div>
  );
}
