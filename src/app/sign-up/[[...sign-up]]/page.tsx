import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isClerkConfigured } from "@/lib/env";

async function ClerkSignUp() {
  const { SignUp } = await import("@clerk/nextjs");
  return <SignUp routing="path" path="/sign-up" signInUrl="/login" fallbackRedirectUrl="/dashboard" />;
}

export default function SignUpPage() {
  if (!isClerkConfigured()) redirect("/login");
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <Suspense>
        <ClerkSignUp />
      </Suspense>
    </main>
  );
}
