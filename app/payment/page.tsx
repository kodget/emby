import { AccountFrame } from "@/components/auth/account-frame";
import { Checkout } from "@/components/premium/checkout";

export default function PaymentPage() {
  return (
    <AccountFrame size="payment">
      <h1 className="mb-6 text-center font-display text-3xl font-bold">
        Emby Premium
      </h1>
      <Checkout />
    </AccountFrame>
  );
}
