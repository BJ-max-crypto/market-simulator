import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isClerkConfigured } from "@/lib/env";
import { SAPIAN_SIGN_IN_URL } from "@/lib/sapian-auth";
import { LoginForm } from "../login-form";

export default function LoginPage() {
  if (isClerkConfigured()) redirect(SAPIAN_SIGN_IN_URL);
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-1 text-center">
          <p className="text-sm font-semibold tracking-tight">Market Simulator</p>
          <h1 className="text-xl font-semibold tracking-tight">Test ideas on synthetic customers</h1>
        </div>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
