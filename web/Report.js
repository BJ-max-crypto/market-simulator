import { notes, Method } from './ReportInfo';
function Interval({ label, count, values }) {
  if (!Array.isArray(values) || !(values[0] < values[1])) {
    return <p>{label} {count != null && `(n=${count})`} · Insufficient evidence</p>;
  }
  const [low, high] = values;
  return <div className="interval">
    <div className="row">
      <span>{label} {count != null && <small>· {count} responses</small>}</span>
      <b>{low}–{high}%</b>
    </div>
    <div className="scale" aria-hidden="true">
      <div style={{ left: low + '%', width: high - low + '%' }}/>
    </div>
  </div>;
}

export default function Report({ report, idea, choice, reset }) {
  const { limits, overall, segments, objections, board_fixture, failed_responses } = report;
  const enough = overall.responses >= 15;
  const note = notes[choice];
  return <article className="report">
    <nav>
      <h1>{note?.title || choice}</h1>
      <span className="badge">EXPERIMENTAL</span>
    </nav>
    <p>Simulated results. Not a prediction. One AI provider, two Claude models.</p><p className="description">{idea}</p>
    <div className="metrics">
      <div>
        <div className="feature">
          <h2>Purchase intent</h2>
          <Interval label="Synthetic customers" count={overall.responses} values={enough && overall.intent_pct}/>
          <p>Ranges require 15 usable responses overall, 10 per segment and variation in the responses.</p>
          <p>95% bootstrap intervals · {overall.responses} responses · {limits.model === 'mock' ? 'Random mock reactions' : 'Claude reactions'}</p>
        </div>
        <div className="panel">
          <h2>Intent by segment</h2>
          {Object.entries(segments).map(([name, group]) =>
            <Interval key={name} label={name} count={group.responses} values={enough && group.responses >= 10 && group.intent_pct}/>)}
        </div>
      </div>
      <div className="panel concerns">
        <h2>Ranked objections</h2>
        <p>Share of simulated responses citing each concern</p>
        {enough && objections.map(({ topic, pct }, i) =>
          <Interval key={topic} label={i + 1 + '. ' + topic} values={pct}/>)}
        {!enough && <p>Insufficient evidence to rank objections.</p>}
        {enough && !objections.length && <p>No objections recorded.</p>}
      </div>
    </div>
    {failed_responses > 0 && <p role="alert">{failed_responses} responses excluded.</p>}
    <div className="insights">
      {note && <div className="panel experiment">
        <small>Question to test</small>
        <h2>{note.question}</h2>
        <p>{note.test}</p>
      </div>}
      <div className="panel board">
        <h2>AI-generated board</h2>
        {Object.entries(board_fixture).map(([role, text]) =>
          <p key={role}><b>{role}</b> {text}</p>)}
      </div>
    </div>
    <details>
      <summary>Method and limits · {limits.personas} synthetic personas</summary>
      <Method limits={limits}/>
    </details>
    <button className="primary" onClick={reset}>Back to history</button>
  </article>;
}
