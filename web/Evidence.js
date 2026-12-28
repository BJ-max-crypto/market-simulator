import {Section} from './UI';
const ideas={
  'Speed and delays':'Show a delivery window before checkout. Ask which wait would make the customer leave.',
  Complexity:'Remove one setup step and watch where a first-time user still needs help.',
  'Cost and fees':'Show the full monthly cost upfront. Ask which expense the product would replace.',
  Reliability:'Demonstrate recovery after a failed task. Ask what the user would need to verify before continuing.',
  Transparency:'Put the cancellation terms beside the price and ask users to explain them back.'
};

export function Board(){
  return <details className="board">
    <summary><b>Sample board verdict</b> · Test the offer before treating optimism as demand.</summary>
    <p><b>Research</b> · The profiles never saw an offer. Ask customers to choose between it and their current solution.</p>
    <p><b>Finance</b> · A positive rating says little about what someone would give up to pay.</p>
    <p><b>Dissent</b> · The objections can still help frame interviews, even without a price test.</p>
  </details>;
}

export function Fixes({themes}){
  if(!themes.length) return null;
  return <Section title="Fix first">
    <p>Ways to improve · Ordered by mentions in the sample. Check which concerns apply to your idea.</p>
    {themes.map(t=><details key={t.name} className="fix">
      <summary>{t.name} · Raised by {Math.round(t.percent)}% (n={t.n})</summary>
      <p><b>Idea to test, not a finding</b> · {ideas[t.name] || 'Ask someone to describe the last time this problem changed their buying decision.'}</p>
    </details>)}
  </Section>;
}

export function Sharing({data}){
  return <details className="board">
    <summary>Share report · Private</summary>
    <p>Local preview only. Public links are disabled. Your draft and email are excluded.</p>
    <b>Customer baseline · Sample · EXPERIMENTAL</b>
    <p>Score {Math.round(data.score)} / 100 · 95% range {data.bounds.map(Math.round).join(' to ')} · n={data.n}</p>
    {data.themes.slice(0,3).map(t=><p key={t.name}>{t.name} · {Math.round(t.percent)}% (n={t.n})</p>)}
    <button disabled>Publish link unavailable</button>
  </details>;
}
