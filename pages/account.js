import { clerkConfig } from '../web/clerk-config.mjs';
import Head from 'next/head';
import { SignInButton, UserButton, useAuth } from '@clerk/nextjs';
import { useEffect, useState } from 'react';
import Report from '../web/Report';

import examples from '../web/examples.json';

export default function Home() {
  const { isLoaded, userId } = useAuth();
  if (!isLoaded) return <main>Loading Sapian sign-in…</main>;
  if (!userId) return <main>
    <h1>SIMULATE</h1>
    <p>Private beta for invited founders aged 18 and over.</p>
    <SignInButton mode="modal" forceRedirectUrl="/workspace/account">
      <button>Sign in with Sapian</button>
    </SignInButton>
  </main>;
  return <Dashboard key={userId} />;
}

function Dashboard() {
  const { getToken } = useAuth();
  const [idea, setIdea] = useState('');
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
        if (!stopped) setError('Could not refresh runs. Reload to retry.');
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
      if (!response.ok) throw new Error();
      setRequest(null);
      select(id);
      refresh(n => n + 1);
      window.scrollTo(0, 0);
    } catch {
      setError('Could not confirm submission. Retry with the same text to check the run.');
    } finally {
      setSending(false);
    }
  }

  const current = data?.runs.find(r => r.id === selected);
  const reports = current?.reports;
  const report = (Array.isArray(reports) ? reports[0] : reports)?.report;
  const busy = sending || (selected && !report && current?.status !== 'failed');
  return <>
    <Head><title>SIMULATE · Idea stress test</title></Head>
    <header><b><i/> SIMULATE</b><UserButton/></header>
    <main aria-live="polite">
      {error && <p role="alert">{error}</p>}
      {!data ? (!error && 'Checking access…') : busy ? <section role="status">
        <h2>{sending ? 'Submitting…' : current?.status === 'running' ? 'Running stress test…' : 'Waiting for the worker…'}</h2>
        <progress aria-label="Processing stress test"/>
        {!sending && <button onClick={() => select(null)}>Back to dashboard</button>}
      </section> : report ? <Report title="Stress test report" resetLabel="Edit idea" report={report} idea={current.ideas.idea_text} reset={() => {
        setIdea(current.ideas.idea_text);
        setRequest(null);
        select(null);
        window.scrollTo(0, 0);
      }}/> : <>
        {current?.status === 'failed' && <p role="alert">Run failed. Your slot is available again.</p>}
        <div className="hero">
          <div className="orbit" aria-hidden="true">
            {Array.from({length: 32}, (_, i) =>
              <i key={i} style={{transform: 'rotate(' + (i*4) + 'deg) translateX(37px)'}}/>)}
          </div>
          <h1>Stress test<br/>an <em>idea.</em></h1>
          <p>Explore possible objections and see where a simulated board disagrees.</p>
        </div>
        <form onSubmit={submit}>
          <label htmlFor="idea">Describe your business idea</label>
          <textarea id="idea" required maxLength={1000} value={idea}
            onChange={e => { setRequest(null); setIdea(e.target.value); }}
            placeholder="What would you offer, who would use it, and why?"/>
          <div className="row"><small>Saved to your account</small><small>{idea.length} / 1000</small></div>
          <div className="examples">Try
            {Object.entries(examples).map(([name, text]) =>
              <button type="button" key={name} onClick={() => { setRequest(null); setIdea(text); }}>{name}</button>)}
          </div>

          <p>Leave out personal data and confidential details. Anthropic receives the idea text for analysis.</p>
          <p><label className="consent"><input type="checkbox" required/> I agree to the <a href="/workspace/beta" target="_blank" rel="noopener">beta terms and privacy policy</a> and consent to sending my idea to Anthropic.</label></p>
          <button disabled={!idea.trim()}>Run stress test <span>→</span></button>
        </form>
        <footer>20 synthetic personas · Claude Haiku and Sonnet · Experimental</footer>
        <section>
          <h2>Run history</h2>
          <p>{data.runs.filter(r => r.status !== 'failed').length} of {data.limit} slots used</p>
          {data.runs.map(run => <button className="history" key={run.id} onClick={() => {
            setRequest(null);
            setIdea(run.ideas.idea_text);
            select(run.id);
            window.scrollTo(0, 0);
          }}>{run.ideas.idea_text} · {run.status}</button>)}
        </section>
      </>}
    </main>
  </>;
}

export function getServerSideProps() {
  return { props: { clerk: clerkConfig(process.env) } };
}
