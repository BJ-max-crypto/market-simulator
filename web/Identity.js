import {UserButton, useAuth, useClerk} from '@clerk/nextjs';
import {useState,useEffect} from 'react';

export function Identity(){
  const {isSignedIn}=useAuth();
  return isSignedIn ? <UserButton/> : <a className="loginLink" href="/workspace/account">Sign in</a>;
}

export function PrivateGate({review,children,workspaceUrl}){
  const {isLoaded,isSignedIn,userId}=useAuth();
  const [delayed,setDelayed]=useState(false);
  const clerk=useClerk();
  const [failed,setFailed]=useState(false);
  const destination=review?'/workspace/account?review=1':'/workspace/account';
  useEffect(()=>{
    if(isLoaded)return;
    const timer=setTimeout(()=>setDelayed(true),8000);
    return ()=>clearTimeout(timer);
  },[isLoaded]);
  async function openPortal(register){
    setFailed(false);
    // Keep the current tab and never pass user-supplied URLs or idea text to Clerk.
    const target=new URL(destination,workspaceUrl || window.location.origin).href;
    const options={signInForceRedirectUrl:target,signUpForceRedirectUrl:target};
    try{
      if(register)await clerk.redirectToSignUp(options);
      else await clerk.redirectToSignIn(options);
    }catch{setFailed(true)}
  }
  if(!isLoaded)return delayed ? <div role="alert">
    Sapian sign-in is unavailable. Check your connection or contact the beta organizer.
    <p>Your saved draft remains in this tab.</p>
    <button onClick={()=>location.reload()}>Retry sign-in</button>
  </div> : <p role="status">Loading Sapian sign-in…</p>;
  if(!isSignedIn)return <section className="authPanel">
    <h1>Private workspace</h1>
    <p>Use your Sapian account. Private stress tests require a SIMULATE invitation and verified adult eligibility.</p>
    <div className="controls">
      <button className="primary" onClick={()=>openPortal(false)}>Sign in with Sapian</button>
      <button onClick={()=>openPortal(true)}>Create a Sapian account</button>
    </div>
    {failed && <p role="alert">Could not open Sapian accounts. Check your connection and try again.</p>}
  </section>;
  return children(userId);
}
