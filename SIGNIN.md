# One invited founder

1. In Clerk select the shared Sapian application and Production. In Domains verify clerk.sapian.io and accounts.sapian.io using the DNS values Clerk displays. Enable the hosted Account Portal and confirm its sign-in page at https://accounts.sapian.io/sign-in. If redirect restrictions are enabled, allow https://simulate.sapian.io/workspace/account and the same URL with ?review=1. Keep shared defaults for other products.
2. In Vercel open sapian-proxy → Settings → Domains. Assign simulate.sapian.io to Production, follow its DNS instructions and wait for Valid Configuration. In market-simulator → Settings → Domains verify market-simulator-green.vercel.app belongs to that production project. If different, replace the hostname in both SIMULATE rewrites in sapian-proxy/vercel.json with the verified production hostname before using the site.
3. In market-simulator → Settings → Environment Variables → Production copy the matching Production pair from Clerk → API Keys into NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and CLERK_SECRET_KEY. Mark the secret sensitive. Set SUPABASE_URL and SUPABASE_SECRET_KEY for the same project as the worker. Redeploy Production after saving.
4. A trusted operator must independently verify an invited founder is 18+ before provisioning. Copy their actual Production Clerk user ID from Users. In Supabase SQL Editor, replace the placeholder below with that ID. Use the actual verification and invitation dates if recorded earlier.

```sql
insert into public.founders(owner_id, invited_at, adult_confirmed_at, run_limit)
select id, now(), now(), 1 from (values ('REPLACE_WITH_CLERK_ID')) as candidate(id)
where id ~ '^user_[a-zA-Z0-9]+$' on conflict (owner_id) do nothing;
```

5. With the worker online, have that eligible tester open https://simulate.sapian.io/workspace, complete the draft in one tab, sign in, confirm consent and submit once. Verify the report survives reload and signing out blocks private history.

## Review from a private Cloud preview

For production onboarding, start on https://simulate.sapian.io/workspace.
The signed-out review button opens the shared portal in the same tab.
An active session goes to confirmation. Consent is still required.

When production Clerk is enabled, a fresh intake on a Vercel hostname moves
to the Sapian workspace before any answers are entered. An existing draft
stays in its original tab. Production accepts reviewed drafts from the exact
market-simulator-green.vercel.app alias, current deployment and branch hosts
provided by Vercel. The receiving tab checks the origin and opener and removes
the transfer flag before the normal access check. Sending a draft grants no
account access.

To allow one private preview to send a reviewed draft, set
SIMULATE_PREVIEW_ORIGIN on market-simulator in Vercel Production to the
exact HTTPS preview origin you control, excluding the path and trailing slash.
Redeploy after setting or removing it. Leave it unset to disable Cloud preview
transfers. The source tab keeps its copy. A second tab must load the updated
account page, confirm the sender and save the draft before sign-in. Blocked
popups or isolated browser windows can prevent the exchange. Keep the original
tab open until confirmation. No answer text goes in a URL or to Clerk.
