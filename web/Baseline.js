import {Badge,Table,RangeBar,StackedBar,Button} from './UI';
import {Board,Fixes,Sharing} from './Evidence';
import Head from 'next/head';
import d from './baseline.json';
import Donut, {labels,colors,range} from './Donut';

const round=Math.round;
function Overview(){
  const gap=d.gap;
  return <section className="overview">
    <h2>Purchase likelihood</h2>
    <div className="metric"><strong>{round(d.score)} / 100</strong>95% range {range(d)} · n={d.n}</div>
    <div className="split">{labels.map((l,i)=><div key={l}>
      <em style={{background:colors[i]}}/>{l}<strong>{round(d.percent[i])}%</strong>n={d.counts[i]}
    </div>)}</div>
    {gap && <p><b>Largest gap · {round(gap.points)} points</b> between {gap.high.toLowerCase()} and {gap.low.toLowerCase()} price sensitivity.
      {gap.noise && ' Ranges overlap — difference not distinguishable from noise.'}</p>}
    <h3>Sample · Summary written by AI from the data above</h3>
    <div>{d.counts[0]} of {d.n} profiles meet the optimistic threshold. {d.counts[2]===0?'None fall below the skeptical threshold. ':''}
    The range describes variation within these profiles and cannot establish demand for a specific idea.</div>
  </section>;
}

function Groups(){
  return <section><h2>By price sensitivity</h2>
    <Table><thead><tr><th>Group</th><th>n</th><th>Score · 95% range</th><th>Score on 0–100</th><th>Optimistic / Neutral / Skeptical</th></tr></thead>
    <tbody>{d.groups.map(g=><tr key={g.name}>
      <th>{g.name}{g.small && <small> · low sample</small>}</th><td>{g.n}</td>
      <td><b>{round(g.score)}</b> ({range(g)})</td>
      <td><RangeBar {...g}/></td>
      <td><StackedBar percent={g.percent} colors={colors}/>
      {g.percent.map(p=>round(p)+'%').join(' / ')}</td>
    </tr>)}</tbody></Table>
  </section>;
}

function Distribution(){
  return <section><h2>Likelihood distribution</h2>
    <p>Respondents by score · n={d.n}</p>
    <div className="hist">{d.bins.map((count,i)=><div key={i}>{count}
      <span style={{height:100*count/Math.max(...d.bins)+'px'}}/>
      <small>{i*10}–{i===9?100:i*10+9}</small></div>)}</div>
  </section>;
}

function Methods(){
  return <section><h2>Data quality and methods</h2>
    <p>{d.file} · {d.read} rows read · {d.read-d.n} dropped {Object.entries(d.dropped).map(([k,v])=>k+' ('+v+')').join(', ')}</p>
    <p>Columns used · {d.columns.join(', ')}</p>
    <p>Each unique respondent contributes one purchase likelihood score from 0 to 100. Scores of 60 or more are optimistic,
    40–59 neutral and below 40 skeptical. The score is the mean across respondents. Display values are rounded independently.</p>
    <p>Each 95% range uses the 2.5th and 97.5th percentiles of {d.draws.toLocaleString('en-US')} bootstrap means,
    sampling respondents with replacement within each reported population (seed {d.seed}). Groups under 15 are unranked.
    Overlap is a descriptive check. These ranges exclude model bias and sampling bias.</p>
    {d.themes.length>0 && <details><summary>Objection keywords</summary>
      {d.themes.map(t=><p key={t.name}>{t.name} · {t.terms}</p>)}
      <p>Whole-word matches can miss synonyms or misread context.</p></details>}
    <p>The file provides no idea, evaluation date, model, generation seed or engine version.
    These profiles describe baseline tendencies. No idea-specific stress test was run.</p>
  </section>;
}

export default function Baseline({home,again=home}){
  return <div className="baseline"><Head><title>Customer baseline · SIMULATE</title></Head>
    <main>
      <button onClick={home}>← Back</button>
      <div className="titleline"><h1>Customer baseline</h1><Badge/></div>
      <p>Sample · Date unavailable · {d.n} respondents · Simulated results. Not a prediction.</p>
      <div className="pair"><Donut data={d}/><Overview/></div>
      <Board/><Fixes themes={d.themes}/><Groups/>
      <div className="pair"><Distribution/>
        {d.themes.length>0 && <section><h2>Recurring objections</h2>
          <p>One count per profile per theme across objections and pain points. Themes can overlap.</p>
          {d.themes.map(t=><div className="theme" key={t.name}>{t.name}<span>n={t.n} · <b>{round(t.percent)}%</b></span></div>)}</section>}
      </div>
      <Methods/><Sharing data={d}/><Button onClick={again}>Run again · Open intake →</Button>
    </main>
  </div>;
}
