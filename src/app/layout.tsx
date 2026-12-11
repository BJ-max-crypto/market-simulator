import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { isClerkConfigured } from "@/lib/env";
import { SAPIAN_AFTER_AUTH_PATH, SAPIAN_SIGN_IN_URL, SAPIAN_SIGN_UP_URL } from "@/lib/sapian-auth";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Market Simulator",
  description: "Test business ideas against synthetic customer populations.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const app = isClerkConfigured() ? (
    <ClerkProvider
      signInUrl={SAPIAN_SIGN_IN_URL}
      signUpUrl={SAPIAN_SIGN_UP_URL}
      signInFallbackRedirectUrl={SAPIAN_AFTER_AUTH_PATH}
      signUpFallbackRedirectUrl={SAPIAN_AFTER_AUTH_PATH}
    >
      {children}
    </ClerkProvider>
  ) : (
    children
  );
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{app}</body>
    </html>
  );
}
