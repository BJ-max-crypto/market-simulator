import {draftKey, fromWindow, production, reviewPath, sendDraft, validDraft} from './handoff.mjs';
import {portalUrl} from './clerk-config.mjs';
import {UserButton, useAuth, useClerk} from '@clerk/nextjs';
import {useState,useEffect,useRef} from 'react';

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
  const signIn = workspaceUrl
    ? <a className="primary" href={portalUrl(review)}>Sign in with Sapian</a>
    : <button className="primary" onClick={()=>openPortal(false)}>Sign in with Sapian</button>;
  if(!isLoaded)return delayed ? <div role="alert">
    The workspace could not load your Sapian session.
    {workspaceUrl && <p>{signIn}</p>}
    <p>Your saved draft remains in this tab.</p>
    <button onClick={()=>location.reload()}>Retry sign-in</button>
  </div> : <p role="status">Loading Sapian sign-in…</p>;
  if(!isSignedIn)return <section className="authPanel">
    <h1>Private workspace</h1>
    <p>Use your Sapian account. Private stress tests require a SIMULATE invitation and verified adult eligibility.</p>
    <div className="controls">
      {signIn}
      <button onClick={()=>openPortal(true)}>Create a Sapian account</button>
    </div>
    {failed && <p role="alert">Could not open Sapian accounts. Check your connection and try again.</p>}
  </section>;
  return children(userId);
}

export function ReviewAction({answers, disabled, workspaceUrl}){
  const {isLoaded, isSignedIn} = useAuth();
  const [status, setStatus] = useState('');
  const [waiting, setWaiting] = useState(false);
  const cancel = useRef(null);
  useEffect(() => () => cancel.current?.(), []);
  const crossOrigin = workspaceUrl && typeof window !== 'undefined' && location.origin !== production;
  function proceed(){
    if (crossOrigin) {
      setWaiting(true);
      setStatus('Opening the secure workspace in a new tab…');
      cancel.current = sendDraft(answers, message => {
        setStatus(message);
        setWaiting(false);
      });
      return;
    }
    location.assign(workspaceUrl && isLoaded && !isSignedIn ? portalUrl(true) : reviewPath);
  }
  return <>
    <button type="button" className="primary" disabled={disabled || waiting} onClick={proceed}>
      {crossOrigin ? 'Open draft in Sapian ↗' : isLoaded && !isSignedIn ? 'Sign in with Sapian' : 'Continue to confirmation'}
    </button>
    {status && <p role="status">{status}</p>}
  </>;
}

export function ReceiveDraft({previewOrigin}){
  const {isLoaded,isSignedIn}=useAuth();
  const [saved,setSaved]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    const source=window.opener;
    if(location.origin!==production || !source || !previewOrigin) return setFailed(true);
    function receive(event){
      if(!fromWindow(event,source,previewOrigin) || event.data?.type!=='simulate-draft')return;
      const answers=event.data.answers;
      if(!validDraft(answers))return setFailed(true);
      try {
        sessionStorage.setItem(draftKey, JSON.stringify(answers));
        sessionStorage.setItem(draftKey+'.step', String(answers.length));
      } catch {return setFailed(true)}
      window.removeEventListener('message',receive);
      source.postMessage('simulate-saved',previewOrigin);
      window.opener=null;
      window.history.replaceState(window.history.state,'',reviewPath);
      setSaved(true);
    }
    const timer=setTimeout(()=>setFailed(true),12000);
    window.addEventListener('message',receive);
    source.postMessage('simulate-ready',previewOrigin);
    return ()=>{clearTimeout(timer);window.removeEventListener('message',receive)};
  },[previewOrigin]);
  useEffect(()=>{
    if(saved && isLoaded) location.replace(isSignedIn ? reviewPath : portalUrl(true));
  },[saved,isLoaded,isSignedIn]);
  if(saved)return <p>Draft received. Checking your session… <a href={reviewPath}>Continue</a></p>;
  if(failed)return <p role="alert">Could not transfer your draft. Return to the original tab and check the preview configuration.</p>;
  return <p role="status">Receiving your draft…</p>;
}
