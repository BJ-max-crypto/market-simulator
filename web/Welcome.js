import {Button,Badge} from './UI';

export default function Welcome({start,sample,draft}){
  return <main className="welcome">
    <div className="lens" aria-hidden="true"><span/><span/><span/></div>
    <Badge/>
    <h1>Where could your<br/>idea fall short?</h1>
    <p>Draft a stress test for your idea and explore how synthetic customers respond in a sample report.</p>
    <div className="controls">
      <Button className="primary" onClick={start}>{draft?'Resume draft':'Run my idea'} →</Button>
      <Button onClick={sample}>View sample report ↗</Button>
    </div>
    <ol>{[
      ['Describe the problem','Name the buyer, the problem and what they use today.'],
      ['Inspect the sample','Compare purchase likelihood across price sensitivity groups.'],
      ['Choose a test','Read the board’s dissent and pick an objection to investigate.']
    ].map(([heading,body],i)=><li key={heading}><small>0{i+1}</small><h2>{heading}</h2><p>{body}</p></li>)}</ol>
    <small>Simulated results. Not a prediction. This demo does not evaluate your draft.</small>
  </main>;
}
