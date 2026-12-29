import { AccountGuide } from "@/components/auth/account-guide";

export const metadata = { title: "Using Emby" };

export default function UsingEmby() {
  return (
    <AccountGuide title="Using Emby">
      <h2>Study and revision</h2>
      <p>
        Use Emby to read course material, practise questions and review your
        progress. Axo can make mistakes. Check explanations against your course
        references and ask your tutor about anything uncertain. Do not use Emby
        to make patient care decisions.
      </p>
      <h2>Sharing with classmates</h2>
      <p>
        Only share material you have permission to distribute. Leave out patient
        names, photos, hospital numbers and other identifying details, including
        in screenshots and study questions.
      </p>
      <h2>Free and Premium</h2>
      <p>
        You can continue with Free after onboarding. If you choose Premium,
        review the price and billing period before you pay through Paystack. AI
        use draws from your credit balance on both plans.
      </p>
      <h2>After checkout</h2>
      <p>
        Use the same account you paid with. If confirmation takes time, keep
        your transaction reference and check the payment again before starting
        another checkout.
      </p>
    </AccountGuide>
  );
}
