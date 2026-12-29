import { ClerkProvider } from '@clerk/nextjs';
import './style.css';
import './baseline.css';

export default function App({ Component, pageProps }) {
  const { clerk, ...props } = pageProps;
  if (!clerk) return <Component {...props} />;
  if (clerk.issue) {
    return <main>
      <h1>SIMULATE</h1>
      <p>Clerk’s publishable key is {clerk.issue} for this deployment.</p>
      <p>Check NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY in the Vercel project’s environment settings.</p>
    </main>;
  }
  return <ClerkProvider publishableKey={clerk.publishableKey} afterSignOutUrl="/workspace">
    <Component {...props} />
  </ClerkProvider>;
}
