import { useEffect, useRef, useState } from 'react';

const notes = {
  'Meal kits': {
    title: 'Meal kits for one',
    question: 'Would delivery fit a solo cook’s schedule?',
    test: 'Show a sample delivery window and the total cost for three dinners. Ask which meals the kit would replace and what might go to waste.',
  },
  'Bike rentals': {
    title: 'Commuter bike rentals',
    question: 'What happens when the bike needs repairs?',
    test: 'Show the monthly fee, theft deductible and replacement policy. Ask how a commuter would get to work while the bike is in the shop.',
  },
  'Team calendar': {
    title: 'Volunteer shift calendar',
    question: 'Can a volunteer swap shifts without help?',
    test: 'Give a coordinator and a volunteer a sample rota. Watch them trade a shift and check whether both know who is covering it.',
  },
};

function Landscape() {
  const canvas = useRef(null);
  useEffect(() => {
    const ctx = canvas.current.getContext('2d');
    ctx.clearRect(0, 0, 1200, 520);
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 65; i++) {
      const depth = i / 64;
      ctx.beginPath();
      for (let x = 0; x <= 1200; x += 3) {
        const peak = (center, width) => Math.exp(-(((x - center) / width) ** 2));
        const y = 365 + 205 * depth - 285 * peak(760 + 215 * depth, 215)
          - 130 * peak(365 + 70 * depth, 150) + 40 * Math.sin(x / 85 + 5 * depth);
        ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `hsl(${222 - 50 * depth} 88% ${73 - 8 * depth}%)`;
      ctx.stroke();
    }
  }, []);
  return <canvas ref={canvas} width="1200" height="520" aria-hidden="true"/>;
}

function Interval({ label, count, values }) {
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
  const [role, setRole] = useState('operations');
  const { limits, overall, segments, objections, board_fixture, failed_responses } = report;
  const note = notes[choice];
  return <article className="report">
    <nav>
      <button onClick={reset}>← All examples</button>
      <span className="badge">EXPERIMENTAL</span>
    </nav>
    <h1>{note?.title || choice}</h1>
    <p className="description">{idea}</p>
    <div className="metrics">
      <div>
        <div className="feature">
          <Landscape/>
          <h2>Synthetic purchase intent</h2>
          <strong>{overall.intent_pct.join('–')}%</strong>
          <p>95% bootstrap interval · {overall.responses} responses</p>
        </div>
        <div className="panel">
          <h2>Intent by segment</h2>
          {Object.entries(segments).map(([name, group]) =>
            <Interval key={name} label={name} count={group.responses} values={group.intent_pct}/>)}
        </div>
      </div>
      <div className="panel concerns">
        <h2>Ranked objections</h2>
        <p>Share of simulated responses citing each concern</p>
        {objections.map(({ topic, pct }, i) =>
          <Interval key={topic} label={i + 1 + '. ' + topic} values={pct}/>)}
        {!objections.length && <p>No objections recorded.</p>}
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
        <h2>Simulated board</h2>
        <div className="examples">
          {['operations', 'finance', 'dissent'].map(key =>
            <button key={key} aria-pressed={key === role} onClick={() => setRole(key)}>{key}</button>)}
        </div>
        <p aria-live="polite">{board_fixture[role]}</p>
      </div>
    </div>
    <details>
      <summary>Method and limits · {limits.personas} synthetic personas</summary>
      <p>{limits.model === 'mock' ? 'This example uses random responses.' :
        'Anthropic generated the reactions and matched them to reference statements. Intent counts the two strongest purchase categories.'}
        {' '}Each bar spans a 95% interval from 1,000 resamples. Overlapping ranges make rankings uncertain.
        These fictional groups may poorly represent the intended audience. Real customer demand is unverified.</p>
      <small>{limits.model} · Seed {limits.seed} · Engine {limits.version}</small>
    </details>
  </article>;
}
