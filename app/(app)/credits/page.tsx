"use client";

import { WorkspaceHeader, WorkspaceEmpty } from "@/components/ui/workspace-header";
import { checkoutUrl, creditReceiptKey } from "@/lib/paystack";
import { creditsApi } from "@/lib/api";
import { Coins, History, CreditCard, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useState, useEffect } from "react";
import { useCredits } from "@/hooks/use-credits";
import type { CreditPackage, CreditHistoryItem } from "@/lib/api";

export default function CreditsPage() {
  const { balance, error, isLoading, refetch } = useCredits();
  const [isPurchasing, setIsPurchasing] = useState<number | null>(null);

  const [packagesData, setPackagesData] = useState<{ packages: CreditPackage[] } | null>(null);
  const [isLoadingPackages, setIsLoadingPackages] = useState(true);

  const [historyData, setHistoryData] = useState<{ history: CreditHistoryItem[] } | null>(null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(true);

  useEffect(() => {
    function resume(event: PageTransitionEvent) {
      if (event.persisted) setIsPurchasing(null);
    }
    window.addEventListener("pageshow", resume);
    creditsApi.getPackages().then(setPackagesData).catch(() => setPackagesData(null)).finally(() => setIsLoadingPackages(false));
    creditsApi.getHistory(20).then(setHistoryData).catch(() => setHistoryData(null)).finally(() => setIsLoadingHistory(false));
    return () => window.removeEventListener("pageshow", resume);
  }, []);

  const handlePurchase = async (packageId: number) => {
    try {
      setIsPurchasing(packageId);
      const { authorization_url, reference } = await creditsApi.initPurchase(packageId);
      const url = checkoutUrl(authorization_url);
      sessionStorage.setItem(creditReceiptKey, reference);
      window.location.assign(url);
    } catch (err: any) {
      toast.error(err.response?.data?.error || "Failed to initialize purchase");
      setIsPurchasing(null);
    }
  };

  return (
    <div className="workspace-page space-y-5">
      <WorkspaceHeader symbol={Coins} title="AI credits" description="Check your balance, top up or see how you’ve used your credits." />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Balance Card */}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 right-0 p-6 opacity-10">
            <Coins className="w-32 h-32 text-amber-500" />
          </div>
          <div className="relative z-10">
            <h2 className="text-lg font-medium">Available Balance</h2>
            <div className="mt-4 flex flex-wrap items-baseline gap-2">
              {error ? <button className="min-h-11 text-sm text-primary underline" onClick={refetch}>Balance unavailable. Try again</button> :
                isLoading ? <span role="status">Loading balance…</span> : <>
              <span className="text-5xl font-bold text-foreground wrap-anywhere">
                {balance.toLocaleString()}
              </span>
              <span className="text-lg font-medium text-muted-foreground">
                credits
              </span>
              </>}
            </div>
            <p className="mt-4 text-sm text-muted-foreground max-w-xs">
              Your daily allowance and monthly limit depend on your plan and class role.
            </p>
          </div>
        </div>

        {/* Packages */}
        <div className="space-y-4">
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <CreditCard className="size-5" /> Buy Credits
          </h2>
          {isLoadingPackages ? (
            <div className="flex justify-center p-8">
              <Loader2 className="size-6 animate-spin text-muted-foreground" />
            </div>
          ) : !Array.isArray(packagesData?.packages) ? (
            <p role="alert">We couldn’t load the credit packages. Refresh this page to try again.</p>
          ) : packagesData.packages.length === 0 ? (
            <WorkspaceEmpty icon={CreditCard} title="No packages available" description="You can still use your remaining credits." />
          ) : (
            <div className="grid gap-4">
              {packagesData?.packages.map((pkg) => (
                <div
                  key={pkg.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-sm"
                >
                  <div>
                    <div className="font-semibold text-lg flex items-center gap-1.5">
                      <Sparkles className="size-4 text-amber-500" />
                      {pkg.credits.toLocaleString()} Credits
                    </div>
                  </div>
                  <button
                    onClick={() => handlePurchase(pkg.id)}
                    disabled={isPurchasing !== null}
                    className="min-h-11 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
                  >
                    {isPurchasing === pkg.id ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      `Buy ₦${pkg.total_price.toLocaleString()}`
                    )}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* History */}
      <div className="space-y-4 pt-8 border-t border-border">
        <h2 className="text-xl font-semibold flex items-center gap-2">
          <History className="size-5" /> Transaction History
        </h2>
        
        {isLoadingHistory ? (
          <div className="flex justify-center p-8">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : !Array.isArray(historyData?.history) ? (
          <p role="alert">We couldn’t load your credit history. Refresh this page to try again.</p>
        ) : historyData.history.length === 0 ? (
          <WorkspaceEmpty icon={History} title="No transactions yet" description="Your purchases and credit use will appear here." />
        ) : (
          <div className="rounded-xl border border-border overflow-x-auto bg-card">
            <table className="w-full text-sm text-left">
              <thead className="bg-muted/50 text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                  <th className="px-4 py-3 font-medium text-right">Amount</th>
                  <th className="px-4 py-3 font-medium text-right">Balance</th>
                  <th className="px-4 py-3 font-medium text-right">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {historyData?.history.map((tx) => (
                  <tr key={tx.id} className="hover:bg-muted/30">
                    <td className="px-4 py-3 font-medium">{tx.action}</td>
                    <td className="px-4 py-3 text-muted-foreground">{tx.description}</td>
                    <td className={`px-4 py-3 text-right font-medium ${tx.amount > 0 ? 'text-green-500' : 'text-foreground'}`}>
                      {tx.amount > 0 ? '+' : ''}{tx.amount.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">{tx.balance_after.toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-muted-foreground">
                      {new Date(tx.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
