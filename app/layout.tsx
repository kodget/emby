import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { ReduxProvider } from "@/store/redux-provider";
import { GoogleAuthProvider } from "@/components/auth/google-auth-provider";
import { PwaRegister } from "@/components/pwa/pwa-register";
import { AppInitializer } from "@/components/app/app-initializer";
import { NotificationProvider } from "@/components/app/notification-provider";
import { Toaster } from "@/components/ui/toaster";

import "./globals.css";
import "./studio.css";

const inter = localFont({
  src: [
    { path: "./fonts/Inter_400Regular.woff2", weight: "400" },
    { path: "./fonts/Inter_700Bold.woff2", weight: "700" },
  ],
  variable: "--font-inter",
  display: "swap",
});

const fraunces = localFont({
  src: "./fonts/Fraunces_400Regular_Italic.woff2",
  weight: "400",
  style: "italic",
  variable: "--font-fraunces",
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  title: "Emby | Study tools for medical students",
  description:
    "Study your class slides, ask the AI tutor, make flashcards and practise for quizzes, histology and steeplechase exams with Emby.",
  icons: {
    icon: [{ url: "/favicon.ico" }, { url: "/icon.svg", type: "image/svg+xml" }],
    apple: "/apple-icon.png",
  },
  manifest: "/manifest.json",
};

// Next requires themeColor on the viewport export, not metadata. It also carries the
// viewport-fit setting the app shell's safe-area padding depends on.
export const viewport: Viewport = {
  themeColor: "#594EDA",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${fraunces.variable} bg-background`}
    >
      <head>
        <script src="https://accounts.google.com/gsi/client" async defer></script>
      </head>
      <body className="font-sans antialiased">
        <ReduxProvider>
          <AppInitializer>
            <GoogleAuthProvider>
              <NotificationProvider>
                {children}
                <PwaRegister />
                <Toaster />
              </NotificationProvider>
            </GoogleAuthProvider>
          </AppInitializer>
        </ReduxProvider>
      </body>
    </html>
  );
}
