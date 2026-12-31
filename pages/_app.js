import { ClerkProvider } from '@clerk/nextjs';
import './style.css';
import './baseline.css';

export default function App({ Component, pageProps }) {
  const { clerk, ...props } = pageProps;
  if (!clerk?.publishableKey) {
    if (!props.privateWorkspace) return <Component {...props} />;
    return <div className="shell accountPage"><main className="flow centerStatus">
      <a href="/workspace">← Workspace</a>
      <h1>Sign-in unavailable</h1>
      <p role="alert">Sapian sign-in needs configuration. You can still edit your draft and explore the sample report.</p>
    </main></div>;
  }
  return <ClerkProvider afterSignOutUrl="/workspace" {...clerk}>
    <Component {...props} clerkEnabled workspaceUrl={clerk.afterSignOutUrl}/>
  </ClerkProvider>;
}
