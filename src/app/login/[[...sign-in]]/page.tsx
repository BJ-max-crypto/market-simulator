import { Suspense } from "react";
import { isClerkConfigured } from "@/lib/env";
import { LoginForm } from "../login-form";

async function ClerkSignIn() {
  const { SignIn } = await import("@clerk/nextjs");
  return (
    <SignIn
      routing="path"
      path="/login"
      signUpUrl="/sign-up"
      fallbackRedirectUrl="/dashboard"
    />
  );
}

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1 text-center">
          <p className="text-sm font-semibold tracking-tight">Market Simulator</p>
          <h1 className="text-xl font-semibold tracking-tight">Test ideas on synthetic customers</h1>
        </div>
        {isClerkConfigured() ? (
          <Suspense>
            <ClerkSignIn />
          </Suspense>
        ) : (
          <Suspense>
            <LoginForm />
          </Suspense>
        )}
      </div>
    </main>
  );
}
