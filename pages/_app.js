import { ClerkProvider } from '@clerk/nextjs';
import './style.css';

export default function App({ Component, pageProps }) {
  if (!process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return <main><h1>SIMULATE</h1><p>Workspace sign-in needs configuration.</p></main>;
  }
  return <ClerkProvider afterSignOutUrl="/workspace">
    <Component {...pageProps} />
  </ClerkProvider>;
}
