import Head from 'next/head';
import { useState } from 'react';
import examples from '../web/examples.json';
import reports from '../web/demo.json';
import Report from '../web/Report';

export default function Demo() {
  const [email, setEmail] = useState('');
  const [choice, choose] = useState(Object.keys(examples)[0]);
  const [open, show] = useState(false);
  const report = reports[choice];
  const mock = report.limits.model === 'mock';

  if (!email) return <>
    <Head><title>SIMULATE · Open demo</title></Head>
    <header><b><i/> SIMULATE</b><small>Demo</small></header>
    <main>
      <h1>Explore <em>SIMULATE.</em></h1>
      <p>See how 20 synthetic customers react to three fictional business ideas.</p>
      <form onSubmit={event => {
        event.preventDefault();
        setEmail(event.currentTarget.elements.email.value.trim());
      }}>
        <label htmlFor="email">Email address</label>
        <input type="email" id="email" required autoComplete="email"
          placeholder="you@example.com" maxLength={254} aria-describedby="privacy"/>
        <p id="privacy">Your email stays in this page until you exit or refresh. A sample address works too.</p>
        <button>Continue to demo →</button>
      </form>
    </main>
  </>;

  return <>
    <Head><title>SIMULATE · Sample stress tests</title></Head>
    <header><b><i/> SIMULATE</b><small>{mock ? 'Offline demo' : 'Claude demo'}</small></header>
    <main className={open ? "results" : undefined}>
      {open ? <Report choice={choice} report={report} idea={examples[choice]} reset={() => { show(false); window.scrollTo(0, 0); }}
        /> : <>
        <div className="hero">
          <div className="orbit" aria-hidden="true">
            {Array.from({ length: 32 }, (_, i) =>
              <i key={i} style={{ transform: 'rotate(' + i * 4 + 'deg) translateX(37px)' }}/>)}
          </div>
          <h1>Stress test<br/>an <em>idea.</em></h1>
          <p>Explore objections, purchase intent ranges and a board debate for a fictional product.</p>
        </div>
        <section>
          <h2>Choose a sample idea</h2>
          <div className="examples">
            {Object.keys(examples).map(name =>
              <button key={name} aria-pressed={choice === name} onClick={() => choose(name)}>{name}</button>)}
          </div>
          <p>{examples[choice]}</p>
          <button onClick={() => { show(true); window.scrollTo(0, 0); }}>View sample report →</button>
        </section>
        <footer>20 synthetic personas · {mock ? 'Random mock reactions' : 'Precomputed Claude reactions'}</footer>

      </>}
      <div className="examples">
        <small>{email}</small>
        <button onClick={() => { setEmail(''); show(false); choose(Object.keys(examples)[0]); }}>Exit demo</button>
      </div>
    </main>
  </>;
}
