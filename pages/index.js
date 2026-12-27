import Head from 'next/head';
import { useState } from 'react';
import examples from '../web/examples.json';
import reports from '../web/demo.json';
import Report from '../web/Report';

export default function Demo() {
  const [choice, choose] = useState(Object.keys(examples)[0]);
  const [open, show] = useState(false);
  const report = reports[choice];
  const mock = report.limits.model === 'mock';

  return <>
    <Head><title>SIMULATE · Sample stress tests</title></Head>
    <header><b><i/> SIMULATE</b><small>{mock ? 'Offline demo' : 'Claude demo'}</small></header>
    <main>
      {open ? <Report report={report} idea={examples[choice]} reset={() => show(false)}
        resetLabel="Choose another example"/> : <>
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
        <p><a href="/workspace/account">Invited founder? Stress test your own idea →</a></p>
      </>}
    </main>
  </>;
}
