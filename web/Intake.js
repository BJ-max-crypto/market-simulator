import {useState,useEffect,useRef} from 'react';
import {questions,total,hint,ideaText} from './intake.mjs';
import {Button,ProgressBar} from './UI';

export default function Intake({answers,update,leave,run,saved}){
  const [step,move]=useState(()=>answers.slice(0,-1).every(v=>v.trim())?questions.length:0);
  const [editing,edit]=useState(false);
  const [error,show]=useState(false);
  const field=useRef(null);
  const review=step===questions.length;
  const optional=step===questions.length-1;
  useEffect(()=>{
    field.current?.focus();
    window.scrollTo(0,0);
  },[step]);
  useEffect(()=>{
    const el=field.current;
    if(!el)return;
    function resize(){
      el.style.height='auto';
      el.style.height=el.scrollHeight+2+'px';
    }
    resize();
    window.addEventListener('resize',resize);
    return ()=>window.removeEventListener('resize',resize);
  },[answers,step]);
  function go(index){move(index);show(false);edit(false)}
  function advance(skip=false){
    if(!optional && !answers[step].trim())return show(true);
    if(skip)update(step,'');
    go(editing?questions.length:step+1);
  }
  return <main className={review?'flow intake review':'flow intake'}>
    <Button className="closeDraft" aria-label="Close intake" onClick={leave}>×</Button>
    <ProgressBar step={step} total={total}/>
    <div className="question" key={step}>
    {review ? <>
      <h1>Review your idea</h1>
      {questions.map(([label],i)=><div className="answer" key={label}>
        <div><small>{label}</small><div>{answers[i].trim()||'Skipped'}</div>
          {hint(i,answers[i]) && <small>{hint(i,answers[i])}</small>}</div>
        <Button aria-label={'Edit '+label} onClick={()=>{move(i);edit(true)}}>Edit</Button>
      </div>)}
      <p>Invited adults only. Sign in with Sapian to review your submission before sending it to Anthropic.</p>
      <p>{ideaText(answers).length} / 1000 characters including labels. {!saved ? "Enable tab storage to continue." : ideaText(answers).length>1000 ? "Shorten your answers to continue." : ""}</p>
      <Button className="primary" disabled={!saved || ideaText(answers).length>1000} onClick={run}>Continue to private run</Button>
    </> : <>
      <h1><label htmlFor="answer">{questions[step][1]}</label></h1>
      {optional && <small>Optional</small>}
      <textarea ref={field} id="answer" maxLength={1000} rows={1} value={answers[step]}
        placeholder={'ex. '+questions[step][2]} aria-invalid={error}
        onChange={e=>{update(step,e.target.value);show(false)}}
        onKeyDown={e=>{
          if(e.key==='Enter' && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();advance()}
        }}/>
      {error && <p role="alert">Required.</p>}
      <div className="controls">{answers[step].trim() && <Button className="primary" onClick={()=>advance()}>{editing?'Save answer':'Continue →'}</Button>}
        {optional && <Button onClick={()=>advance(true)}>Skip</Button>}</div>
    </>}
    </div>
    {(step>0 || answers[step].trim()) && <div className="controls">
      {step>0 && <Button onClick={()=>go(step-1)}>← Back</Button>}
      <small>{saved?'Autosaved in this tab':'Draft in memory only'}</small></div>}
  </main>;
}
