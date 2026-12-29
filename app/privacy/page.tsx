import { AccountGuide } from "@/components/auth/account-guide";

export const metadata = { title: "Privacy and data" };

export default function Privacy() {
  return (
    <AccountGuide title="Privacy and data">
      <h2>Your study account</h2>
      <p>
        Emby uses your account details, class, study preferences and activity to
        show your materials, recommendations and progress. Your browser also
        stores sign-in information and some study data. Sign out on shared
        devices.
      </p>
      <h2>Who can see what you share?</h2>
      <p>
        Your personal curriculum and documents stay private when you join a class. Class materials are shared with your class. Students outside your class
        can see posts in the global feed. Keep patient information out of
        documents, messages and questions.
      </p>
      <h2>Other services</h2>
      <p>
        Google handles Google sign-in if you choose it. Paystack receives your
        billing email and payment details at checkout. AI providers may process
        questions, study text and slide images from account uploads to read diagrams
        and prepare study tools. Browser-only files and personal notes stay on
        your device. Resource searches may send search terms to YouTube and
        external medical libraries.
      </p>
      <h2>Managing your information</h2>
      <p>
        You can edit your profile, change study preferences and find the account
        deletion option in Settings.
      </p>
    </AccountGuide>
  );
}
