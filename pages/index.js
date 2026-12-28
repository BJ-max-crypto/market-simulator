import Head from 'next/head';
import {useEffect,useRef,useState} from 'react';
import Welcome from '../web/Welcome';
import Intake from '../web/Intake';
import {restore} from '../web/intake.mjs';
import {Button,TextInput,EmptyState,ErrorState} from '../web/UI';

const key='simulate.draft.v1';

function Access({open,back}){
  return <main className="flow">
    <h1>Open the sample</h1>
    <p>Use a fictional email for demo access. No account is created. Your email stays in memory, and the sample uses existing profiles.</p>
    <form onSubmit={e=>{e.preventDefault();open(e.currentTarget.elements.email.value)}}>
      <label htmlFor="email">Demo email</label>
      <TextInput type="email" id="email" name="email" required autoComplete="off" placeholder="founder@example.com"/>
      <Button className="primary" type="submit">Open sample report</Button>
    </form><Button onClick={back}>← Review draft</Button>
  </main>;
}

function Account({clear,hasData}){
  const [confirm,set]=useState(false);
  return <main className="flow"><h1>Account and data</h1>
    <p>Demo mode · No hosted account. Deleting clears this tab’s draft, email and sample history.</p>
    {!hasData?<EmptyState>No local data to delete.</EmptyState>:confirm?
      <><p>Delete all demo data from this tab? This cannot be undone.</p>
        <div className="controls"><Button onClick={()=>{clear();set(false)}}>Confirm deletion</Button>
          <Button onClick={()=>set(false)}>Cancel</Button></div></>:
      <Button onClick={()=>set(true)}>Delete my data</Button>}
  </main>;
}

export default function Demo({initial='Home'}){
  const [page,setPage]=useState(initial);
  const [answers,setAnswers]=useState(()=>restore(null));
  const [saved,setSaved]=useState(false);
  const [email,setEmail]=useState('');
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
    setAnswers(restore(null));setEmail('');setSeen(false);
  }
  function go(name){
    request.current='';
    setPage(name);
    window.scrollTo(0,0);
  }
  const start=()=>go('Draft');
  const back=()=>go(origin.current);
  async function sample(){
    if(page!=='Error')origin.current=page==='Access'?'Draft':page;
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
    <header><Button className="brand" onClick={()=>go('Home')}>SIMULATE</Button>
      <nav>{link('History')}{link('Account')}</nav></header>
    {page==='Home' && <Welcome start={start} sample={sample} draft={draft}/>}
    {page==='Draft' && <Intake answers={answers} update={update} leave={()=>go('Home')} saved={saved}
      run={()=>email?sample():go('Access')}/>}
    {page==='Access' && <Access back={start} open={value=>{setEmail(value);sample()}}/>}
    {page==='History' && <main className="flow"><h1>History</h1>
      {!draft && !seen && <EmptyState>No drafts or viewed reports in this tab.</EmptyState>}
      {draft && <div><Button onClick={start}>Resume draft →</Button></div>}
      <Button onClick={sample}>{seen?'Reopen':'Explore'} customer baseline · Sample ↗</Button>
    </main>}
    {page==='Account' && <Account clear={clear} hasData={draft||email||seen}/>}
    {page==='Storage error' && <main role="alert">Browser storage is blocked. Close this tab to clear session data.</main>}
    {page==='Loading' && <main role="status">Opening the sample report… <Button onClick={back}>Cancel</Button></main>}
    {page==='Error' && <main><ErrorState id={request.current} retry={sample}/></main>}
    {page==='Methods' && <main className="flow"><h1>Methods</h1>
      <p>The sample averages purchase likelihood across synthetic profiles. Its ranges reflect resampling within the file. Real-world demand remains unknown.</p>
      <p>Backtest results: not yet published.</p><Button onClick={sample}>View sample and methods</Button></main>}
    {page==='Privacy and terms' && <main className="flow"><h1>Privacy and terms</h1>
      <p>Experimental demo for adults aged 18 and over. Use fictional examples only. Results are a stress test, not advice.</p>
      <p>The demo saves draft answers in this tab’s session storage and keeps the demo email in memory. Delete them in Account. No draft is sent to AI providers in this demo.</p>
      <p>Live simulations would send idea text to AI providers. They remain disabled pending beta terms and privacy review.</p></main>}
    <footer><small>Demo · Private runs paused</small><nav>{link('Methods')}{link('Privacy and terms')}</nav></footer>
  </div>;
}
