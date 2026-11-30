import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {Pill, Search, ArrowUpRight, ArrowRight, BookOpen, ShieldCheck, Activity, Send, LoaderCircle, MessageCircle} from 'lucide-react';
import './style.css';

const topics = [
  ['uses','What it’s used for',BookOpen,'What is this used for?'],
  ['effects','Side effects',Activity,'What side effects are listed?'],
  ['warnings','Precautions',ShieldCheck,'What precautions are listed?'],
];
async function api(path, options) {
  let response;
  try { response = await fetch(path,options); }
  catch { throw new Error('Connection interrupted. Please try again.'); }
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data) throw new Error(typeof data?.detail==='string' ? data.detail : 'Something went wrong. Please try again.');
  return data;
}
function App(){
  const [examples,setExamples]=useState([]),[query,setQuery]=useState(''),[matches,setMatches]=useState(null);
  const [product,setProduct]=useState(null),[question,setQuestion]=useState(''),[topic,setTopic]=useState(null);
  const [messages,setMessages]=useState([]),[busy,setBusy]=useState(''),[error,setError]=useState('');
  const thread=useRef(null);
  useEffect(()=>{api('/api/examples').then(setExamples).catch(e=>setError(e.message));},[]);
  useEffect(()=>{if(thread.current) thread.current.scrollTop=thread.current.scrollHeight;},[messages,busy]);

  async function request(mode, work) {
    if(busy) return;
    setBusy(mode);setError('');
    try {await work();}
    catch(e){setError(e.message);}
    finally{setBusy('');}
  }
  function search(event){
    event.preventDefault();
    if(query.trim().length<2){setError('Enter at least two characters.');return;}
    request('search',async()=>{
      setMatches(null);
      setMatches((await api('/api/search?q='+encodeURIComponent(query.trim()))).matches);
    });
  }
  function choose(item){
    request('product',async()=>{
      setProduct(await api('/api/products/'+item.id));
      setMatches(null);setMessages([]);setTopic(null);setQuestion('');
    });
  }
  function ask(text){
    if(!product || text.trim().length<2)return;
    request('question',async()=>{
      const result=await api('/api/ask',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({product_id:product.id,question:text.trim(),previous_topic:topic})});
      setMessages(old=>[...old,{text,result}]);setQuestion('');
      if(result.topic)setTopic(result.topic);
    });
  }
  return <><header><div className="wrap nav"><a href="./" className="brand"><span><Pill size={22}/></span>PillPal<b>.</b></a>
    <a href="https://dailymed.nlm.nih.gov/dailymed/" target="_blank" rel="noreferrer"><BookOpen size={17}/>DailyMed<ArrowUpRight size={14}/></a></div></header>
  <main className="wrap">
    <section className="hero"><div className="intro"><div className="eyebrow"><i/> MEDICATION INFORMATION</div><h1>Understand your<br/>medications.</h1>
    <p>Look up a medication, read its label in plain language, and ask a follow-up question.</p>
    <form className="search" onSubmit={search}><Search size={20}/><input aria-label="Medication name" placeholder="Search a brand or active ingredient" value={query} onChange={e=>setQuery(e.target.value)} maxLength={75}/><button disabled={!!busy}>{busy==='search'?<LoaderCircle className="spin" size={18}/>:<>Search <ArrowRight size={16}/></>}</button></form>
    <div className="examples"><span>Try</span>{examples.map(item=><button type="button" key={item.id} onClick={()=>choose(item)} disabled={!!busy}>{item.ingredient}</button>)}</div></div>
    <div className="art" aria-hidden="true"><i/><i/><i/><div className="art-small"><Activity size={31}/></div><div className="art-pill"><Pill size={88} strokeWidth={1.4}/></div><div className="art-check"><ShieldCheck size={28}/></div></div>
    </section>
    <div className="status" aria-live="polite">
    {error&&<p role="alert" className="error">{error}</p>}
    {busy==='product'&&<p className="loading"><LoaderCircle className="spin" size={17}/> Opening product label…</p>}
    {matches&&<section className="matches"><h2>Search results</h2>{matches.length?matches.map(item=><button key={item.id} disabled={!!busy} onClick={()=>choose(item)}><span><strong>{item.name}</strong><small>{[item.ingredient,item.form].filter(Boolean).join(' · ')}</small></span><ArrowRight size={18}/></button>):<p>No matching labels. Try the active ingredient printed on the package.</p>}</section>}
    </div>
    <div className="grid">
      <section className="panel"><div className="panel-head"><span><BookOpen size={21}/></span><div><h2>{product?.name||'Medication overview'}</h2><p>{product ? [product.ingredient,product.form].filter(Boolean).join(' · ') : 'Uses, side effects, and precautions'}</p></div></div>
        {product?<><div className="facts">{topics.map(([key,label,Icon])=><section key={key}><h3><Icon size={17}/>{label}</h3><p>{product.sections[key] ? (product.sections[key].length>510 ? product.sections[key].slice(0,507)+'…' : product.sections[key]) : 'No separate passage in this label.'}</p></section>)}</div><a className="source" href={product.source} target="_blank" rel="noreferrer"><BookOpen size={15}/> Full product label <ArrowUpRight size={15}/></a></>:<div className="empty"><Pill size={25}/><p>Choose a medication to view its label.</p></div>}
      </section>
      <section className="panel chat"><div className="panel-head"><span><MessageCircle size={21}/></span><div><h2>Ask PillPal</h2><p>{product ? 'About '+product.name : 'Ask a question about a product label'}</p></div></div>
      <div className="thread" aria-live="polite" ref={thread}>
        {!messages.length&&<div className="empty"><MessageCircle size={24}/><p>{product?'Choose a question below or write your own.':'Choose a medication to start.'}</p></div>}
        {messages.map(({text,result},i)=><article key={i}><p className="question">{text}</p><div className="answer"><small>{{ai:'AI summary',editorial:'Label summary',label:'Label excerpt',safety:'PillPal'}[result.mode]}</small><p>{result.answer}</p>
          {result.source&&<a href={result.source} target="_blank" rel="noreferrer">DailyMed label <ArrowUpRight size={13}/></a>}
          {result.evidence.length>0&&<details><summary>Source passages</summary>{result.evidence.map(e=><p key={e.id}>{e.text}</p>)}</details>}</div></article>)}
        {busy==='question'&&<p className="loading"><LoaderCircle className="spin" size={17}/> Reading the label…</p>}
      </div>
      {product&&<div className="prompts">{topics.map(([key,label,Icon,prompt])=><button type="button" key={key} disabled={!!busy} onClick={()=>ask(prompt)}>{label}</button>)}</div>}
      <form className="compose" onSubmit={e=>{e.preventDefault();ask(question);}}><input aria-label="Ask about this medication" disabled={!product||!!busy} placeholder="Ask about the label…" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={300}/><button aria-label="Send question" disabled={!product||!!busy||question.trim().length<2}><Send size={18}/></button></form>
      </section>
    </div>
  </main><footer className="wrap"><ShieldCheck size={17}/> For general information. Ask a pharmacist or clinician about personal medication decisions.</footer></>;
}
createRoot(document.getElementById('root')).render(<App/>);
