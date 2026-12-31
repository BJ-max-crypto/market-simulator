import {supportReference} from '../web/auth-status.mjs';
import {sessionRequest} from '../web/session-request.mjs';
import { clerkConfig } from '../web/clerk-config.mjs';
import Head from 'next/head';
import {PrivateGate, ReceiveDraft} from '../web/Identity';
import {UserButton, useAuth, useUser} from '@clerk/nextjs';
import { useEffect, useState, useRef } from 'react';
import Report from '../web/Report';

import {restore,ideaText,answerLength} from '../web/intake.mjs';

export default function Home({review,workspaceUrl,transfer,previewOrigin}) {
  const {user}=useUser();
  const {sessionId,isLoaded,isSignedIn}=useAuth();
  const [verified,setVerified]=useState(null);
  const showProfile=isLoaded && isSignedIn && user && verified &&
    verified.userId===user.id && verified.sessionId===sessionId;
  return <div className="shell accountPage">
    <header><a href="/workspace">← Workspace</a>{showProfile && <div className="sapianUser">
      <span>{user.primaryEmailAddress?.emailAddress || user.fullName || 'Sapian account'}</span>
      <UserButton/>
    </div>}</header>
    <Head><title>Private runs · SIMULATE</title></Head>
    <main className="flow">
      {transfer ? <ReceiveDraft previewOrigin={previewOrigin}/> : <PrivateGate workspaceUrl={workspaceUrl} review={review}>
        {(userId,sid)=><Dashboard key={sid} userId={userId} sessionId={sid} setVerified={setVerified} review={review}/>}
      </PrivateGate>}
    </main>
  </div>;
}

function Dashboard({review,userId,sessionId,setVerified}) {
  const { getToken } = useAuth();
  const readToken = useRef(getToken);
  useEffect(() => { readToken.current = getToken; }, [getToken]);
  useEffect(() => {
    function reset() {
      setVerified(null);
      setData(null);
      setError('');
      setDenied(false);
      setReference('');
      refresh(value => value + 1);
    }
    function restored(event) {
      if (event.persisted) reset();
    }
    window.addEventListener('pageshow', restored);
    return () => {
      window.removeEventListener('pageshow', restored);
      setVerified(null);
    };
  }, [setVerified]);

  const [answers, setAnswers] = useState(null);
  const idea = answers ? ideaText(answers) : '';
  useEffect(()=>{
    if(review){
      try {setAnswers(restore(sessionStorage.getItem('simulate.draft.v1')))}
      catch {setError('Could not restore the draft. Return to the workspace to review it.')}
    }
  },[review]);
  const [denied, setDenied] = useState(false);
  const [offline, setOffline] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  const [selected, select] = useState(null);
  const [request, setRequest] = useState(null);
  const [sending, setSending] = useState(false);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    let stopped = false;
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const response = await sessionRequest(options => readToken.current(options), token => fetch('/workspace/api/run', {
          headers: { 'X-Simulate-Session': sessionId, Authorization: 'Bearer ' + token },
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        }));
        if (stopped) return;
        const failure = response.status === 503 ? (await response.json().catch(()=>null))?.error : null;
        if (stopped) return;
        setReference(response.status === 401 || failure?.startsWith('identity_') ? supportReference(response) : '');
        if (failure === 'identity_configuration') return showConfigurationError();
        if (failure === 'identity_unavailable') {
          setOffline(false);
          setVerified(null);
          setData(null);
          setError('Sapian verification is temporarily unavailable. Try again shortly.');
          return;
        }
        setOffline(false);
        if (response.status === 403 || response.status === 401) {
          setVerified(null);
          setData(null);
          setDenied(response.status === 403);
          setError(response.status === 403 ? 'Private runs require a SIMULATE invitation and verified adult eligibility.' :
            'We couldn’t verify this Sapian session. Try again or contact the beta organizer.');
          return;
        }
        if (!response.ok) throw new Error();
        const next = await response.json();
        if (stopped) return;
        setVerified({userId,sessionId});
        setData(next);
        if (next.runs.some(r => ['queued', 'running'].includes(r.status))) {
          timer = setTimeout(load, 3000);
        }
      } catch (error) {
        if (!stopped) {
          setVerified(null);
          setData(null);
          if (error.name === 'SessionTimeout') {
            setError('Sapian took too long to respond. Please try again.');
            return;
          }
          setOffline(true);
          timer = setTimeout(load, 10000);
        }
      }
    }
    load();
    return () => { stopped = true; controller.abort(); clearTimeout(timer); };
  }, [revision, sessionId, userId, setVerified]);

  function showConfigurationError() {
    setVerified(null);
    setData(null);
    setOffline(false);
    setDenied(true);
    setError('Sapian sign-in needs a server configuration fix. Please contact the beta organizer with the code below.');
  }

  async function submit(event) {
    event.preventDefault();
    const id = request || crypto.randomUUID();
    setRequest(id);
    setSending(true);
    setError('');
    try {
      const response = await sessionRequest(options => readToken.current(options), token => fetch('/workspace/api/run', {
        method: 'POST',
        headers: { 'X-Simulate-Session': sessionId, 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify({ answers, id, consent: 'beta-1' }), signal: AbortSignal.timeout(15000),
      }));
      const failure = response.status === 503 ? (await response.json().catch(()=>null))?.error : null;
      setReference(response.status === 401 || failure?.startsWith('identity_') ? supportReference(response) : '');
      if (failure === 'identity_configuration') return showConfigurationError();
      if (failure === 'identity_unavailable') {
        setVerified(null);
        setData(null);
        return setError('Sapian could not confirm this session. No request was queued. Try again shortly.');
      }
      if (response.status === 422) {
        return setError('The database still counts question labels. Your draft is saved in this tab. Shorten it or ask the organizer to update the database.');
      }
      if (response.status === 429) return setError('Your run limit or the daily beta limit has been reached.');
      if(response.status===403 || response.status===401){setVerified(null);setData(null);setDenied(response.status===403);}
      if(response.status===403)return setError('An invitation and adult verification are required.');
      if(response.status===401)return setError('Sign-in expired. Reload the workspace.');
      if (!response.ok) throw new Error();
      setAnswers(null);
      setRequest(null);
      select(id);
      refresh(n => n + 1);
      window.scrollTo(0, 0);
    } catch {
      setError('Could not confirm submission. Check history before retrying. If this persists, ask the organizer to check the Claude queue.');
    } finally {
      setSending(false);
    }
  }

  const current = data?.runs.find(r => r.id === selected);
  const reports = current?.reports;
  const result = (Array.isArray(reports) ? reports[0] : reports)?.report;
  const report = result?.limits?.model?.startsWith('claude-') ? result : null;
  const busy = sending || (selected && !report && !['completed','failed'].includes(current?.status));
  return <>
    <div aria-live="polite" className={!data || busy ? "centerStatus" : undefined}>
      {offline && <p role="alert">Cannot refresh run status. Retrying in 10 seconds. Check history before submitting again.</p>}
      {error && <p role="alert">{error}</p>}
      {error && reference && <small>{reference}</small>}
      {!data ? (error ? !denied && <button className="primary" onClick={()=>{setError('');setReference('');refresh(n=>n+1)}}>Try again</button> : !offline && <p role="status">Checking workspace access…</p>) : busy && !error ? <section role="status">
        <h2>{sending ? 'Submitting…' : current?.status === 'running' ? 'Running stress test…' : 'Waiting for the worker…'}</h2>
        {current && Date.now() - Date.parse(current.created_at) > 300000 &&
          <p role="alert">This run is delayed. The worker may be offline. Contact the organizer before resubmitting.</p>}
        <p>You can close this tab and check History later. A separate worker processes queued runs.</p>
        {!sending && <button onClick={() => select(null)}>Back to dashboard</button>}
      </section> : report ? <Report choice="Stress test report" report={report} idea={current.ideas.idea_text} reset={() => {
        setAnswers(null);
        setRequest(null);
        select(null);
        window.scrollTo(0, 0);
      }}/> : <>
        {current?.status === 'failed' && <p role="alert">The simulation stopped before a report could be saved. Your slot is available again. Reopen your draft and retry once. If it fails again, contact the organizer.</p>}
        <h1>Private runs</h1>
        {idea ? <form onSubmit={submit}>
          <h2>Confirm your submission</h2>
          <p className="description">{idea}</p>
          <a href="/workspace">Return to edit your draft</a>
          <p>Leave out personal data and confidential details. Anthropic receives the idea text for analysis.</p>
          <p><label className="consent"><input type="checkbox" required/><span>I agree to the <a href="/workspace/beta" target="_blank" rel="noopener">beta terms and privacy policy</a> and consent to sending my idea to Anthropic.</span></label></p>
          <button className="primary" disabled={!idea.trim() || answerLength(answers)>1000}>Run stress test <span>→</span></button>
        </form> : <a href="/workspace">Draft an idea →</a>}
        <section>
          <h2>Run history</h2>
          <p>{data.runs.filter(r => r.status !== 'failed').length} of {data.limit} slots used</p>
          {data.runs.filter(run=>run.consent_version==="beta-1").map(run => <button className="history" key={run.id} onClick={() => {
            setRequest(null);
            setAnswers(null);
            select(run.id);
            window.scrollTo(0, 0);
          }}>{run.ideas.idea_text} · {run.status}</button>)}
        </section>
      </>}
    </div>
  </>;
}

export function getServerSideProps({query,res}) {
  res.setHeader('Cache-Control','private, no-store');
  const preview = process.env.SIMULATE_PREVIEW_ORIGIN || '';
  const previewOrigin = /^https:\/\/[a-z0-9-]+\.preview\.chatgpt\.site$/.test(preview) ? preview : '';
  return { props: { privateWorkspace:true, previewOrigin, transfer:query.transfer==='1' && query.review==='1', clerk: clerkConfig(process.env), review: query.review==='1' } };
}
