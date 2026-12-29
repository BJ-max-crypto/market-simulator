export function Button(props){return <button type="button" {...props}/>}
export function Badge(){return <span className="badge">EXPERIMENTAL</span>}
export function Section({title,children}){return <section><h2>{title}</h2>{children}</section>}
export function Table({children}){return <div className="scrollTable"><table>{children}</table></div>}
export function Tooltip({children}){return <div role="tooltip">{children}</div>}
export function RangeBar({score,bounds}){
  return <div className="axis" aria-hidden="true"><span style={{left:bounds[0]+'%',width:(bounds[1]-bounds[0])+'%'}}/><b style={{left:score+'%'}}/></div>;
}
export function StackedBar({percent,colors}){
  return <div className="stack" aria-hidden="true">{percent.map((p,i)=><span key={i} style={{width:p+'%',background:colors[i]}}/>)}</div>;
}

export function TextInput(props){
  return <input {...props}/>;
}
export function ProgressBar({step,total}){
  return <div className="stepMeter">
    <small>{step+1} of {total}</small>
    <progress aria-label="Intake progress" max={total} value={step+1}/>
  </div>;
}
export function EmptyState({children}){return <p role="status">{children}</p>}
export function ErrorState({id,retry}){
  return <div role="alert">The sample failed to load. Check your connection and retry.
    <p>Request ID · {id}</p><Button onClick={retry}>Retry</Button></div>;
}
