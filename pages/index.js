import Baseline from '../web/Baseline';
import Head from 'next/head';
import { useState } from 'react';
import examples from '../web/examples.json';
import reports from '../web/demo.json';
import { notes, Method } from '../web/ReportInfo';

const steps = [
  ['What problem are you solving?', 'Late invoices'],
  ['Who has this problem?', 'Independent designers'],
  ['What do you offer?', 'Invoice reminders'],
  ['How do customers solve it today?', 'Manual emails'],
  ['What makes your solution different?', 'Adaptive timing'],
  ['What would you charge?', '$12 per month'],
  ['How many synthetic customers?', '20'],
];

function Draft({ answers, update, close }) {
  const [step, move] = useState(0);
  const [error, warn] = useState('');
  const review = step === steps.length;
  function advance(event) {
    event.preventDefault();
    if (review) return close();
    if (!answers[step].trim()) return warn('Enter an answer to continue.');
    warn('');
    move(step + 1);
  }
  return <main className="draft">
    <div className="progress">{review ? 'Review' : (step + 1) + ' of ' + steps.length}
      <progress value={step + 1} max={steps.length} aria-label="Idea setup"/>
    </div>
    <form onSubmit={advance} key={step}>
      {review ? <>
        <h1>Review your idea</h1>
        <dl>{steps.map(([question], i) => <div key={question}>
          <dt>{question}</dt><dd>{answers[i]}</dd>
        </div>)}</dl>
      </> : <>
        <h1><label htmlFor="answer">{steps[step][0]}</label></h1>
        <input id="answer" autoFocus type={step === 6 ? 'number' : 'text'}
          min="1" max="500" maxLength={150} placeholder={'e.g. ' + steps[step][1]}
          value={answers[step]} onChange={event => {
            warn('');
            update(answers.map((value, i) => i === step ? event.target.value : value));
          }}/>
        {error && <p role="alert">{error}</p>}
      </>}
      <p>Fictional ideas only. Private runs are paused. Your draft stays here until you exit or refresh.</p>
      <div className="actions">
        <button type="button" onClick={() => { warn(''); step ? move(step - 1) : close(); }}>← Back</button>
        <button className="primary">{review ? 'Keep draft' : step === 6 ? 'Review idea' : 'Continue'}</button>
      </div>
    </form>
  </main>;
}

export default function Demo() {
  const [email, setEmail] = useState('');
  const [page, setPage] = useState('History');
  const [answers, update] = useState(steps.map((_, i) => i === 6 ? '20' : ''));
  const [choice, choose] = useState('');
  const [View, load] = useState(null);
  function go(name) {
    setPage(name);
    window.scrollTo(0, 0);
  }
  async function open(name) {
    choose(name);
    go('Loading');
    try {
      const module = await import('../web/Report');
      load(() => module.default);
      setPage(current => current === 'Loading' ? 'Report' : current);
    } catch {
      setPage(current => current === 'Loading' ? 'Error' : current);
    }
  }
  const home = () => go('History');
  const link = name => <button onClick={() => go(name)}>{name}</button>;
  const brand = <b className="brand">SIMULATE</b>;
  if (email && page === "Baseline") return <Baseline home={home}/>;
  if (!email) return <>
    <Head><title>SIMULATE · Sign in</title></Head>
    <header className="center">{brand}</header>
    <main>
      <h1>Sign in</h1>
      <p id="privacy">Demo access. Use a sample email. It stays on this page until you exit or refresh.</p>
      <form className="login" onSubmit={event => {
        event.preventDefault();
        setEmail(event.currentTarget.elements.email.value.trim());
      }}>
        <input type="email" aria-label="Email address" id="email" required autoComplete="email"
          placeholder="Email address" maxLength={254} aria-describedby="privacy"/>
        <button className="primary">Continue with email</button>
      </form>
    </main>
  </>;
  return <>
    <Head><title>{page} · SIMULATE</title></Head>
    {page === 'Draft' ? <Draft answers={answers} update={update} close={home}/> :
    <div className="workspace">
      <header><button onClick={home}><i aria-hidden="true"/>{brand}</button>
        <nav>{link('Methods')}<button className="outline" onClick={() => go('Account')}>Account</button></nav>
      </header>
      <main>
        {page === 'History' && <>
          <h1>History</h1>
          <button className="baselineLink" onClick={() => go("Baseline")}>Customer baseline · Price sensitivity →</button>
          <table><thead><tr><th>Idea</th><th>Source</th><th>Status</th><th>Intent</th></tr></thead>
            <tbody>{Object.entries(reports).map(([name, report]) =>
              <tr key={name}><td><button onClick={() => open(name)}>{notes[name].title}</button></td>
                <td>Sample</td><td>Done</td><td>{report.overall.intent_pct.join('–')}%</td></tr>)}
            </tbody>
          </table>
          <button className="primary" onClick={() => go('Draft')}>{answers.some((a,i) => i < 6 && a) ? 'Resume draft' : 'Draft an idea'}</button>
          <p>Experimental · Select a sample to explore precomputed results. Private runs are paused.</p>
        </>}
        {page === 'Loading' && <div role="status">Opening sample report… <progress aria-label="Loading report"/></div>}
        {page === 'Error' && <><p role="alert">Couldn’t load the report. Check your connection.</p><button className="primary" onClick={() => open(choice)}>Retry</button></>}
        {page === 'Report' && View && <View choice={choice} report={reports[choice]} idea={examples[choice]} reset={home}/>}
        {page === 'Methods' && <><h1>Methods</h1><Method limits={reports[Object.keys(reports)[0]].limits}/></>}
        {page === 'Account' && <><h1>Account</h1><p>{email}</p><button className="primary" onClick={() => {
          setEmail(''); update(steps.map((_, i) => i === 6 ? '20' : '')); choose(''); home();
        }}>Exit demo</button></>}
        {page === 'Privacy' && <><h1>Privacy</h1><p>Email and draft answers stay in memory until you exit or refresh. Only fictional sample reports are available.</p></>}
      </main>
      <footer>{brand}<nav>{link('History')}{link('Account')}{link('Methods')}{link('Privacy')}</nav></footer>
    </div>}
  </>;
}
