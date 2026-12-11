import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isClerkConfigured } from "@/lib/env";
import { SAPIAN_AFTER_AUTH_PATH, SAPIAN_SIGN_UP_URL } from "@/lib/sapian-auth";

export default async function SignUpPage() {
  if (isClerkConfigured()) {
    const headerList = await headers();
    const host = headerList.get("x-forwarded-host") ?? headerList.get("host");
    const proto = headerList.get("x-forwarded-proto") ?? "https";
    const back = `${proto}://${host}${SAPIAN_AFTER_AUTH_PATH}`;
    redirect(`${SAPIAN_SIGN_UP_URL}?redirect_url=${encodeURIComponent(back)}`);
  }
  redirect("/login");
}
