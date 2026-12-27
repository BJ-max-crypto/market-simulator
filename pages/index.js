import Head from 'next/head';
import { useState } from 'react';
import Report from '../web/Report';

const examples = {
  'Bike rentals': 'A monthly bike rental service for commuters that includes repairs and theft coverage.',
  'Team calendar': 'A shared calendar for volunteer teams to trade shifts and send reminders.',
  'Meal kits': 'A weekly meal kit for people cooking for one, with ingredients portioned for three dinners.'
};

export default function Home() {
  const [idea, setIdea] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    window.scrollTo(0, 0);
    try {
      const response = await fetch('/api/run', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idea }), signal: AbortSignal.timeout(25000)
      });
      if (!response.ok) throw new Error();
      setReport(await response.json());
    } catch {
      setError('The sample run failed. Your text is here so you can try again.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Head><title>SIMULATE · Idea stress test</title></Head>
    <header><b><i/> SIMULATE</b><small>● &nbsp; Mock mode</small></header>
    <main aria-live="polite">
      {busy ? <section role="status">
        <h2>Running the stress test…</h2>
        <progress aria-label="Running mock engine"/>
        <p>Grouping 150 simulated reactions by segment and objection.</p>
      </section> : report ? <Report report={report} idea={idea} reset={() => {
        setReport(null);
        window.scrollTo(0, 0);
      }}/> : <>
        <div className="hero">
          <div className="orbit" aria-hidden="true">
            {Array.from({length: 32}, (_, i) =>
              <i key={i} style={{transform: 'rotate(' + (i*4) + 'deg) translateX(37px)'}}/>)}
          </div>
          <h1>Stress test<br/>an <em>idea.</em></h1>
          <p>Explore sample objections, purchase intent ranges and a mock board’s verdict.</p>
        </div>
        <form onSubmit={submit}>
          <label htmlFor="idea">Describe a fictional idea</label>
          <textarea id="idea" required maxLength={1000} value={idea}
            onChange={e => setIdea(e.target.value)}
            placeholder="What would you offer, who would use it, and why?"/>
          <div className="row"><small>Fictional examples only</small><small>{idea.length} / 1000</small></div>
          <div className="examples">Try
            {Object.entries(examples).map(([name, text]) =>
              <button type="button" key={name} onClick={() => setIdea(text)}>{name}</button>)}
          </div>
          {error && <p role="alert">{error}</p>}
          <button disabled={!idea.trim()}>Run stress test <span>→</span></button>
        </form>
        <footer>150 mock personas · Random responses · No real demand data</footer>
      </>}
    </main>
  </>;
}
