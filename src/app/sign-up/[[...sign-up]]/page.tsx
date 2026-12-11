import { redirect } from "next/navigation";
import { isClerkConfigured } from "@/lib/env";
import { SAPIAN_SIGN_UP_URL } from "@/lib/sapian-auth";

export default function SignUpPage() {
  if (isClerkConfigured()) redirect(SAPIAN_SIGN_UP_URL);
  redirect("/login");
}
