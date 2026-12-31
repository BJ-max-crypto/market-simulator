import {draftKey, fromWindow, production, reviewPath, sendDraft, validDraft} from './handoff.mjs';
import {portalUrl} from './clerk-config.mjs';
import {useAuth, useClerk} from '@clerk/nextjs';
import {useState,useEffect,useRef} from 'react';

export function Identity(){
  return <a className="loginLink" href="/workspace/account">Private runs</a>;
}

export function PrivateGate({review,children,workspaceUrl}){
  const {isLoaded,isSignedIn,userId,sessionId}=useAuth();
  const [delayed,setDelayed]=useState(false);
  const clerk=useClerk();
  const [failed,setFailed]=useState(false);
  const destination=review?'/workspace/account?review=1':'/workspace/account';
  useEffect(()=>{
    if(isLoaded){setDelayed(false);return;}
    const timer=setTimeout(()=>setDelayed(true),7500);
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
  if(!isLoaded)return delayed ? <div role="status">
    <p>Connecting to Sapian is taking longer than usual.</p>
    <button className="primary" onClick={()=>location.reload()}>Try again</button>
  </div> : <p role="status">Checking your session…</p>;
  if(!isSignedIn)return <section className="authPanel">
    <h1>Private workspace</h1>
    <p>Use your Sapian account. Private stress tests require a SIMULATE invitation and verified adult eligibility.</p>
    <div className="controls">
      {signIn}
      <button onClick={()=>openPortal(true)}>Create a Sapian account</button>
    </div>
    {failed && <p role="alert">Could not open Sapian accounts. Check your connection and try again.</p>}
  </section>;
  return children(userId,sessionId);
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

export function ReceiveDraft({senderOrigins}){
  const [failure,setFailure]=useState('');
  useEffect(()=>{
    const source=window.opener;
    if(location.origin!==production || !source || !senderOrigins.length) {
      setFailure('This tab is not connected to the original draft.');
      return;
    }
    function stop(){
      clearTimeout(timer);
      window.removeEventListener('message',receive);
    }
    function receive(event){
      if(!senderOrigins.some(origin=>fromWindow(event,source,origin)) ||
        event.data?.type!=='simulate-draft') return;
      stop();
      const answers=event.data.answers;
      if(!validDraft(answers))return setFailure('Check the required answers and character limit in the original tab.');
      try {
        sessionStorage.setItem(draftKey, JSON.stringify(answers));
        sessionStorage.setItem(draftKey+'.step', String(answers.length));
      } catch {return setFailure('This browser could not save the draft in this tab.')}
      source.postMessage('simulate-saved',event.origin);
      window.opener=null;
      // Remove the transfer flag before Clerk loads or redirects. PrivateGate
      // handles access exactly as it does for a draft created here.
      location.replace(reviewPath);
    }
    const timer=setTimeout(()=>{
      stop();
      setFailure('The original tab did not send a draft in time.');
    },12000);
    window.addEventListener('message',receive);
    for(const origin of senderOrigins) source.postMessage('simulate-ready',origin);
    return stop;
  },[senderOrigins]);
  if(failure)return <section className="centerStatus">
    <p role="alert">{failure} Your original answers have not been deleted.</p>
    <a href="/workspace">Back to workspace</a>
  </section>;
  return <p role="status">Receiving your draft…</p>;
}
