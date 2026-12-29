export default function Beta() {
  return <div className="shell"><main className="flow"><a href="/workspace">← Workspace</a>
    <h1>Beta terms</h1>
    <small>SIMULATE · Version beta-1</small>
    <p>This free private beta is for invited adults aged 18 and older.
      Submit only ideas you have permission to share. Exclude personal data,
      trade secrets and confidential material. You retain ownership of your
      submission and authorize processing to provide the stress test.</p>
    <p>Results are experimental simulations. They can be wrong.
      Validate assumptions with actual customers before making business decisions.
      Run limits apply and availability may change during testing.</p>
    <h2>Privacy policy</h2>
    <p>Clerk handles Sapian sign-in. SIMULATE uses your Clerk ID to check
      your invitation, adult eligibility and remaining allowance. Supabase
      stores your idea, report, eligibility records and usage details for
      your history and beta administration, including text from failed runs.</p>
    <p>Vercel hosts the website. Our worker sends your idea and synthetic
      reactions to Anthropic for analysis. Anthropic processes requests
      under its API data policies. Your reports are private to your account
      and authorized operators administering the service.</p>
    <p>Records stay in the beta database until deleted by an administrator.
      Contact the organizer who invited you to request access, correction
      or deletion, or to withdraw from the beta.</p>
  </main></div>;
}
