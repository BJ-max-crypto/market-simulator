import {clerkConfig} from '../web/clerk-config.mjs';
import {Identity} from '../web/Identity';
import Head from 'next/head';
import {useEffect,useRef,useState} from 'react';
import Welcome from '../web/Welcome';
import Intake from '../web/Intake';
import {restore} from '../web/intake.mjs';
import {Button,EmptyState,ErrorState} from '../web/UI';

const key='simulate.draft.v1';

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

export default function Demo({initial='Home',clerkEnabled}){
  const [page,setPage]=useState(initial);
  const [answers,setAnswers]=useState(()=>restore(null));
  const [saved,setSaved]=useState(false);

  const [seen,setSeen]=useState(false);
  const [View,setView]=useState(null);
  const request=useRef('');
  const origin=useRef('Home');
  const draft=answers.some(Boolean);
  useEffect(()=>{
    try {setAnswers(restore(sessionStorage.getItem(key)));setSaved(true)}
    catch {setSaved(false)}
  },[]);
  function update(index,value){
    const next=answers.map((a,i)=>i===index?value:a);
    setAnswers(next);
    try {sessionStorage.setItem(key,JSON.stringify(next));setSaved(true)}
    catch {setSaved(false)}
  }
  function clear(){
    try {sessionStorage.removeItem(key)}
    catch {setPage('Storage error');return}
    setAnswers(restore(null));setSeen(false);
  }
  function go(name){
    request.current='';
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
    <Head><title>{page} · SIMULATE</title></Head>
    {page!=='Draft' && <header><Button className="brand" onClick={()=>go('Home')}>SIMULATE</Button>
      <nav>{link('History')}{link('Account')}{clerkEnabled && <Identity/>}</nav></header>}
    {page==='Home' && <Welcome start={start} sample={sample} draft={draft}/>}
    {page==='Draft' && <Intake answers={answers} update={update} leave={()=>go('Home')} saved={saved}
      run={()=>window.location.assign('/workspace/account?review=1')}/>}
    {page==='History' && <main className="flow"><h1>History</h1><p><a href="/workspace/account">View private runs →</a></p>
      {!draft && !seen && <EmptyState>No drafts or viewed reports in this tab.</EmptyState>}
      {draft && <div><Button onClick={start}>Resume draft →</Button></div>}
      <Button onClick={sample}>{seen?'Reopen':'Explore'} customer baseline · Sample ↗</Button>
    </main>}
    {page==='Account' && <Account clear={clear} hasData={draft||seen}/>}
    {page==='Storage error' && <main role="alert">Browser storage is blocked. Close this tab to clear session data.</main>}
    {page==='Loading' && <main role="status">Opening the sample report… <Button onClick={back}>Cancel</Button></main>}
    {page==='Error' && <main><ErrorState id={request.current} retry={sample}/></main>}
    {page==='Methods' && <main className="flow"><h1>Methods</h1>
      <p>The sample averages purchase likelihood across synthetic profiles. Its ranges reflect resampling within the file. Real-world demand remains unknown.</p>
      <p>Backtest results: not yet published.</p><Button onClick={sample}>View sample and methods</Button></main>}
    {page!=='Draft' && <footer><small>Private beta · Invited adults only</small><nav>{link('Methods')}<a href="/workspace/beta">Privacy and terms</a></nav></footer>}
  </div>;
}

export function getStaticProps(){
  return {props:{clerk:clerkConfig(process.env)}};
}
