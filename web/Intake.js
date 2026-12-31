import {ReviewAction} from './Identity';
import {useState,useEffect,useRef} from 'react';
import {questions,total,hint,answerLength} from './intake.mjs';
import {Button,ProgressBar} from './UI';

export default function Intake({position:step,remember:move,answers,update,leave,clerkEnabled,workspaceUrl,saved}){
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
    <Button className="closeDraft" aria-label="Close intake and open history" title="History and account" onClick={leave}>×</Button>
    <ProgressBar step={step} total={total}/>
    <div className="question" key={step}>
    {review ? <>
      <h1>Review your idea</h1>
      {questions.map(([label],i)=><div className="answer" key={label}>
        <div><small>{label}</small><div>{answers[i].trim()||'Skipped'}</div>
          {hint(i,answers[i]) && <small>{hint(i,answers[i])}</small>}</div>
        <Button aria-label={'Edit '+label} onClick={()=>{move(i);edit(true)}}>Edit</Button>
      </div>)}
      <p>Invited adults only. Confirm your draft before sending it to Anthropic.</p>
      <p>{answerLength(answers)} / 1000 answer characters. {!saved ? "Enable tab storage to continue." : answerLength(answers)>1000 ? "Shorten your answers to continue." : ""}</p>
      {clerkEnabled ? <ReviewAction answers={answers} workspaceUrl={workspaceUrl}
        disabled={!saved || answerLength(answers)>1000}/> :
        <p role="alert">Sapian sign-in needs configuration. Keep this tab open to retain your draft.</p>}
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
