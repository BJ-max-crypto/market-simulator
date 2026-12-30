import {UserButton, useAuth, SignIn} from '@clerk/nextjs';
import {useState,useEffect} from 'react';

export function Identity(){
  const {isSignedIn}=useAuth();
  return isSignedIn ? <UserButton/> : <a className="loginLink" href="/workspace/account">Sign in</a>;
}

export function PrivateGate({review,children}){
  const {isLoaded,isSignedIn,userId}=useAuth();
  const [delayed,setDelayed]=useState(false);
  const destination=review?'/workspace/account?review=1':'/workspace/account';
  useEffect(()=>{
    if(isLoaded)return;
    const timer=setTimeout(()=>setDelayed(true),8000);
    return ()=>clearTimeout(timer);
  },[isLoaded]);
  if(!isLoaded)return delayed ? <div role="alert">
    Sapian sign-in is unavailable. Check your connection or contact the beta organizer.
    <p>Your saved draft remains in this tab.</p>
    <button onClick={()=>location.reload()}>Retry sign-in</button>
  </div> : <p role="status">Loading Sapian sign-in…</p>;
  if(!isSignedIn)return <section className="authPanel">
    <h1>Private workspace</h1>
    <p>Use your Sapian account. Private stress tests require a SIMULATE invitation and verified adult eligibility.</p>
    <SignIn routing="hash" withSignUp forceRedirectUrl={destination} signUpForceRedirectUrl={destination}/>
  </section>;
  return children(userId);
}
