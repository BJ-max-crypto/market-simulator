import {Tooltip} from './UI';
import {useState} from 'react';
import {arcs} from './arcs.mjs';

export const labels=['Optimistic','Neutral','Skeptical'];
export const colors=['#000000','#cecece','#747474'];
export const range=g=>g.bounds.map(Math.round).join(' to ');
const detail=g=>labels.map((label,i)=>label+' '+Math.round(g.percent[i])+'% (n='+g.counts[i]+')').join(', ');

function Segment({g,active,events}) {
  const angle=(g.start+g.size/2)*Math.PI/180;
  let offset=g.start;
  return <g tabIndex={0} {...events} aria-label={g.name+' sensitivity, n='+g.n+', score '+Math.round(g.score)+', range '+range(g)+', '+detail(g)}
    opacity={active && active!==g.name ? .35 : 1}>
    {g.parts.map((length,i)=>{
      const start=offset;
      offset+=length;
      return length>0 && <circle key={i} cx="160" cy="160" r="138" fill="none"
        stroke={colors[i]} strokeWidth="14" strokeLinecap="butt" pathLength="360"
        strokeDasharray={length+' 360'} transform={'rotate('+(start-90)+' 160 160)'}/>;
    })}
    {g.size>20 && <text x={160+160*Math.sin(angle)} y={160-160*Math.cos(angle)}
      textAnchor={Math.sin(angle)>.3?'start':Math.sin(angle)<-.3?'end':'middle'}
      dominantBaseline="middle">{g.name}</text>}
  </g>;
}

export default function DonutChart({data:d}) {
  const [active,set]=useState(null);
  const selected=d.groups.find(g=>g.name===active);
  const events=name=>({
    onMouseEnter:()=>set(name),onMouseLeave:()=>set(null),
    onFocus:()=>set(name),onBlur:()=>set(null),
    onClick:()=>set(name),onKeyDown:e=>{if(e.key==='Escape')set(null)}
  });
  return <div className="wheel">
    <div className="disc">
      <svg viewBox="0 0 320 320" role="img" aria-label={'Purchase likelihood by price sensitivity, score '+Math.round(d.score)+' of 100, 95% range '+range(d)}>
        {arcs(d.groups).map(g=><Segment key={g.name} g={g} active={active} events={events(g.name)}/>)}
        {!selected && <g textAnchor="middle" pointerEvents="none">
          <text x="160" y="115">Simulation score</text>
          <text x="160" y="176"><tspan fontSize="56" fontWeight="600" fill="#090909">{Math.round(d.score)}</tspan> / 100</text>
          <text x="160" y="208">95% range {range(d)}</text><text x="160" y="230">n={d.n}</text>
        </g>}
      </svg>
      {selected && <Tooltip><strong>{active} sensitivity · n={selected.n}</strong>
        <div>Score {Math.round(selected.score)}</div>95% range {range(selected)}
        {labels.map((l,i)=><div key={l}>{l} {Math.round(selected.percent[i])}%</div>)}</Tooltip>}
    </div>
    <div className="keys">{labels.map((l,i)=><span key={l}><em style={{background:colors[i]}}/>{l} {Math.round(d.percent[i])}%</span>)}</div>
    <p>Arc length shows each group's share of respondents.</p>
    <div className="keys">{d.groups.map(g=><button style={{opacity:active && active!==g.name ? .35 : 1}} key={g.name} {...events(g.name)} aria-label={g.name+' sensitivity, n='+g.n+', score '+Math.round(g.score)+', range '+range(g)+', '+detail(g)}>{g.name} · {Math.round(g.share)}%</button>)}</div>
    <div className="sr"><table><caption>Price sensitivity</caption><tbody>{[d,...d.groups].map(g=><tr key={g.name||'All'}><th>{g.name||'All'}</th><td>n={g.n}, share {Math.round(g.share??100)}%, score {Math.round(g.score)}, range {range(g)}, {detail(g)}</td></tr>)}</tbody></table></div>
  </div>;
}
