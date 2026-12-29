import { clerkConfig } from '../web/clerk-config.mjs';
import Head from 'next/head';
import { SignInButton, UserButton, useAuth } from '@clerk/nextjs';
import { useEffect, useState } from 'react';
import Report from '../web/Report';

import {restore,ideaText} from '../web/intake.mjs';

export default function Home({review}) {
  const { isLoaded, userId } = useAuth();
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (isLoaded) return;
    const timer = setTimeout(() => setDelayed(true), 8000);
    return () => clearTimeout(timer);
  }, [isLoaded]);
  return <div className="shell"><header><a href="/workspace">← Workspace</a>{userId && <UserButton/>}</header>
    <Head><title>Private runs · SIMULATE</title></Head>
    <main className="flow">{!isLoaded ? delayed ?
      <div role="alert">Sapian sign-in is unavailable. Check your connection or contact the beta organizer.
        <p>Your saved draft remains in this tab.</p>
        <button onClick={()=>location.reload()}>Retry sign-in</button>
      </div> : 'Loading Sapian sign-in…' : !userId ? <>
      <h1>Private workspace</h1>
      <p>Sign in with your Sapian account. SIMULATE is open to invited adults aged 18 and over.</p>
      <SignInButton mode="modal" forceRedirectUrl={review?'/workspace/account?review=1':'/workspace/account'}>
        <button className="primary">Sign in with Sapian</button>
      </SignInButton>
    </> : <Dashboard key={userId} review={review}/>}</main>
  </div>;
}

function Dashboard({review}) {
  const { getToken } = useAuth();
  const [idea, setIdea] = useState('');
  useEffect(()=>{
    if(review){
      try {setIdea(ideaText(restore(sessionStorage.getItem('simulate.draft.v1'))))}
      catch {setError('Could not restore the draft. Return to the workspace to review it.')}
    }
  },[review]);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [selected, select] = useState(null);
  const [request, setRequest] = useState(null);
  const [sending, setSending] = useState(false);
  const [revision, refresh] = useState(0);

  useEffect(() => {
    let stopped = false;
    let timer;
    async function load() {
      try {
        const response = await fetch('/workspace/api/run', {
          headers: { Authorization: 'Bearer ' + await getToken() },
          signal: AbortSignal.timeout(15000),
        });
        if (stopped) return;
        if (response.status === 403 || response.status === 401) {
          setData(null);
          setError(response.status === 403 ? 'Access requires an invitation and verified adult eligibility.' :
            'Sign-in could not be verified. Check the configured workspace origin.');
          return;
        }
        if (!response.ok) throw new Error();
        const next = await response.json();
        if (stopped) return;
        setData(next);
        if (next.runs.some(r => ['queued', 'running'].includes(r.status))) {
          timer = setTimeout(load, 3000);
        }
      } catch {
        if (!stopped) setError('Private runs unavailable. Reload to retry. If this continues, ask the organizer to check the Supabase queue migration.');
      }
    }
    load();
    return () => { stopped = true; clearTimeout(timer); };
  }, [getToken, revision]);

  async function submit(event) {
    event.preventDefault();
    const id = request || crypto.randomUUID();
    setRequest(id);
    setSending(true);
    setError('');
    try {
      const response = await fetch('/workspace/api/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await getToken() },
        body: JSON.stringify({ idea, id, consent: 'beta-1' }), signal: AbortSignal.timeout(15000),
      });
      if (response.status === 429) return setError('Your run limit or the daily beta limit has been reached.');
      if(response.status===403)return setError('An invitation and adult verification are required.');
      if(response.status===401)return setError('Sign-in expired. Reload the workspace.');
      if (!response.ok) throw new Error();
      setIdea('');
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
    <div aria-live="polite">
      {error && <p role="alert">{error}</p>}
      {!data ? (error ? <button onClick={()=>location.reload()}>Reload workspace</button> : "Checking access…") : busy && !error ? <section role="status">
        <h2>{sending ? 'Submitting…' : current?.status === 'running' ? 'Running stress test…' : 'Waiting for the worker…'}</h2>
        <p>You can close this tab and check History later. A separate worker processes queued runs.</p>
        {!sending && <button onClick={() => select(null)}>Back to dashboard</button>}
      </section> : report ? <Report choice="Stress test report" report={report} idea={current.ideas.idea_text} reset={() => {
        setIdea("");
        setRequest(null);
        select(null);
        window.scrollTo(0, 0);
      }}/> : <>
        {current?.status === 'failed' && <p role="alert">Run failed. Your slot is available again.</p>}
        <h1>Private runs</h1>
        {idea ? <form onSubmit={submit}>
          <h2>Confirm your submission</h2>
          <p className="description">{idea}</p>
          <a href="/workspace">Return to edit your draft</a>
          <p>Leave out personal data and confidential details. Anthropic receives the idea text for analysis.</p>
          <p><label className="consent"><input type="checkbox" required/><span>I agree to the <a href="/workspace/beta" target="_blank" rel="noopener">beta terms and privacy policy</a> and consent to sending my idea to Anthropic.</span></label></p>
          <button className="primary" disabled={!idea.trim() || idea.length>1000}>Run stress test <span>→</span></button>
        </form> : <a href="/workspace">Draft an idea →</a>}
        <section>
          <h2>Run history</h2>
          <p>{data.runs.filter(r => r.status !== 'failed').length} of {data.limit} slots used</p>
          {data.runs.filter(run=>run.consent_version==="beta-1").map(run => <button className="history" key={run.id} onClick={() => {
            setRequest(null);
            setIdea("");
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
  return { props: { clerk: clerkConfig(process.env), review: query.review==='1' } };
}
