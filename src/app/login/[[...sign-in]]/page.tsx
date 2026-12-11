import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isClerkConfigured } from "@/lib/env";
import { SAPIAN_AFTER_AUTH_PATH, SAPIAN_SIGN_IN_URL } from "@/lib/sapian-auth";
import { LoginForm } from "../login-form";

export default async function LoginPage() {
  if (isClerkConfigured()) {
    const headerList = await headers();
    const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
    const proto = headerList.get("x-forwarded-proto") ?? "https";
    const back = `${proto}://${host}${SAPIAN_AFTER_AUTH_PATH}`;
    redirect(`${SAPIAN_SIGN_IN_URL}?redirect_url=${encodeURIComponent(back)}`);
  }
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
