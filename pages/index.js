import {clerkConfig} from '../web/clerk-config.mjs';
import {production,startOnSapian} from '../web/handoff.mjs';
import {Identity} from '../web/Identity';
import Head from 'next/head';
import {useEffect,useRef,useState} from 'react';
import Intake from '../web/Intake';
import {restore,resumeStep} from '../web/intake.mjs';
import {Button,EmptyState,ErrorState} from '../web/UI';

const key='simulate.draft.v1';
const stepKey=key+'.step';

function Account({clear,hasData}){
  const [confirm,set]=useState(false);
  return <main className="flow"><h1>Account and data</h1>
    <p>Deleting local data clears this tab’s draft and sample history. For stored submissions, contact your beta organizer.</p><p><a href="/workspace/account">Open private workspace →</a></p>
    {!hasData?<EmptyState>No local data to delete.</EmptyState>:confirm?
      <><p>Delete this tab’s draft and sample history? This cannot be undone.</p>
        <div className="controls"><Button onClick={()=>{clear();set(false)}}>Confirm deletion</Button>
          <Button onClick={()=>set(false)}>Cancel</Button></div></>:
      <Button onClick={()=>set(true)}>Delete local data</Button>}
  </main>;
}

export default function Workspace({clerkEnabled,workspaceUrl}){
  const [page,setPage]=useState('Draft');
  const [position,setPosition]=useState(null);
  const [answers,setAnswers]=useState(()=>restore(null));
  const [saved,setSaved]=useState(false);

  const [replacing,setReplacing]=useState(false);
  const [seen,setSeen]=useState(false);
  const [View,setView]=useState(null);
  const request=useRef('');
  const origin=useRef('History');
  const draft=answers.some(Boolean);
  useEffect(()=>{
    try {
      const draft=restore(sessionStorage.getItem(key));
      if (startOnSapian(location.origin, workspaceUrl, draft)) {
        location.replace(production + '/workspace');
        return;
      }
      setAnswers(draft);
      setPosition(resumeStep(draft,sessionStorage.getItem(stepKey)));
      setSaved(true);
    }
    catch {setSaved(false);setPosition(0)}
  },[workspaceUrl]);
  function remember(step){
    setPosition(step);
    try {sessionStorage.setItem(stepKey,String(step))}
    catch {setSaved(false)}
  }
  function update(index,value){
    const next=answers.map((a,i)=>i===index?value:a);
    setAnswers(next);
    try {sessionStorage.setItem(key,JSON.stringify(next));setSaved(true)}
    catch {setSaved(false)}
  }
  function clear(keepHistory=false){
    try {sessionStorage.removeItem(key);sessionStorage.removeItem(stepKey)}
    catch {setPage('Storage error');return}
    setAnswers(restore(null));setPosition(0);
    if(!keepHistory)setSeen(false);
    return true;
  }
  function go(name){
    request.current='';
    setReplacing(false);
    setPage(name);
    window.scrollTo(0,0);
  }
  const start=()=>go('Draft');
  const back=()=>go(origin.current);
  async function sample(){
    if(page!=='Error')origin.current=page;
    go('Loading');
    const id=crypto.randomUUID();
    request.current=id;
    try{
      const module=await import('../web/Baseline');
      if(id!==request.current)return;
      setView(()=>module.default);
      setSeen(true);go('Report');
    }catch{
      if(id===request.current)setPage('Error');
    }
  }
  if(page==='Report' && View)return <View home={back} again={start}/>;
  const link=name=><Button onClick={()=>go(name)}>{name}</Button>;
  return <div className="shell">
    <Head><title>{`${page} · SIMULATE`}</title></Head>
    {page!=='Draft' && <header><Button className="brand" onClick={()=>go('History')}>SIMULATE</Button>
      <nav>{link('History')}{link('Account')}{clerkEnabled && <Identity/>}</nav></header>}
    {page==='Draft' && position!==null && <Intake position={position} remember={remember} answers={answers} update={update} leave={()=>go('History')} saved={saved}
      clerkEnabled={clerkEnabled} workspaceUrl={workspaceUrl}/>}
    {page==='History' && <main className="flow"><h1>History</h1><p><a href="/workspace/account">View private runs →</a></p>
      {!draft && !seen && <EmptyState>No drafts or viewed reports in this tab.</EmptyState>}
      <div><Button className="primary" onClick={start}>{draft?'Resume draft':'New stress test'} →</Button></div>
      {draft && (replacing ? <section>
        <p>Starting a new stress test removes this tab’s current draft. Saved private runs stay in your account.</p>
        <div className="controls">
          <Button onClick={()=>{if(clear(true))start()}}>Replace draft</Button>
          <Button onClick={()=>setReplacing(false)}>Cancel</Button>
        </div>
      </section> : <div><Button onClick={()=>setReplacing(true)}>Start a new stress test</Button></div>)}
      <Button onClick={sample}>{seen?'Reopen':'Explore'} customer baseline · Sample ↗</Button>
    </main>}
    {page==='Account' && <Account clear={clear} hasData={draft||seen}/>}
    {page==='Storage error' && <main role="alert">Browser storage is blocked. Close this tab to clear session data.</main>}
    {page==='Loading' && <main className="centerStatus" role="status">Opening the sample report… <Button onClick={back}>Cancel</Button></main>}
    {page==='Error' && <main className="centerStatus"><ErrorState id={request.current} retry={sample}/></main>}
    {page==='Methods' && <main className="flow"><h1>Methods</h1>
      <p>The sample averages purchase likelihood across synthetic profiles. Its ranges reflect resampling within the file. Real-world demand remains unknown.</p>
      <p>Backtest results: not yet published.</p><Button onClick={sample}>View sample and methods</Button></main>}
    {page!=='Draft' && <footer><small>Private beta · Invited adults only</small><nav>{link('Methods')}<a href="/workspace/beta">Privacy and terms</a></nav></footer>}
  </div>;
}

export function getStaticProps(){
  return {props:{clerk:clerkConfig(process.env)}};
}
