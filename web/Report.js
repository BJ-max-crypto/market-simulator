function range([low, high]) {
  return low + '–' + high + '%';
}

export default function Report({ report, idea, reset, resetLabel = 'Edit example', title = 'Sample report' }) {
  const { limits, overall, segments, objections, board_fixture, failed_responses } = report;
  return <article>
    <span className="badge">{report.badge}</span>
    <h1>{title}</h1>
    <p>{idea}</p>
    <p> {limits.model === 'mock'
      ? 'Random mock responses and fixed board comments provide no evidence of real demand.'
      : 'One provider generated and classified these synthetic responses using reference matching. Results are unvalidated.'}
      Ranges show 95% bootstrap intervals within the sample.</p>
    <small>Model {limits.model} · {limits.personas} personas · Seed {limits.seed} · Engine {limits.version}</small>
    {failed_responses > 0 && <p role="alert">{failed_responses} responses were excluded.</p>}
    <section>
      <h2>Synthetic purchase intent</h2>
      <strong>{range(overall.intent_pct)}</strong>
      {Object.entries(segments).map(([name, group]) =>
        <div className="row" key={name}>{name} ({group.responses}) <b>{range(group.intent_pct)}</b></div>)}
      <h2>Ranked objections</h2>
      {objections.map(({ topic, pct }, i) =>
        <div className="row" key={topic}>{i+1}. {topic}<b>{range(pct)}</b></div>)}
      <h2>Board verdicts</h2>
      {Object.entries(board_fixture).map(([role, message]) =>
        <p key={role}><b className="role">{role}</b> {message}</p>)}
    </section>
    <button onClick={reset}>← {resetLabel}</button>
  </article>;
}
