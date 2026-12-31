
import {useState,useEffect} from 'react';
import {onAuthStateChanged,signOut} from 'firebase/auth';
import {doc,onSnapshot} from 'firebase/firestore';
import {auth,db,ADMIN as ADMIN_EMAIL} from './firebase';
import {useData,addSlip,addResultDoc,addRollover,remove,shrink} from './data';
import Auth from './Auth';
import ZenAI from './ZenAI';
import Rollover from './Rollover';
import {today} from './limits';
import {useWallet,api,pending} from './wallet';
const ADMIN=ADMIN_EMAIL.trim().toLowerCase();
const N=x=>'₦'+x.toLocaleString();

const ref=(location.hash.match(/^#ref-([a-z0-9]+)$/i)||[])[1];
let played=false;
const Logo=()=><svg className={played?'anim done':'anim'} onAnimationEnd={()=>{played=true}} viewBox="0 0 64 40" width="58" height="36" aria-hidden="true"><g className="net" fill="none" stroke="#b3a6ff"><path d="M36 6H60V36H36" strokeWidth="3"/><path d="M42 6V36M48 6V36M54 6V36M36 14H60M36 22H60M36 29H60" strokeWidth="1"/></g><g className="ball"><circle cx="10" cy="26" r="8" fill="#fff"/><path d="M10 22l4 3-1.5 5h-5L6 25z" fill="#121217"/></g></svg>;

// The Google picture when there is one, otherwise the first letter of the username.
const Avatar=({photo,name,size})=>photo?<img src={photo} alt="" width={size} height={size} referrerPolicy="no-referrer" style={{borderRadius:'50%',display:'block'}}/>:<span aria-hidden="true" style={{width:size,height:size,borderRadius:'50%',background:'#6d5bd0',color:'#fff',display:'grid',placeItems:'center',fontSize:size/2,fontWeight:800}}>{name.charAt(0).toUpperCase()}</span>;
const isApp=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
// Remembers a signed-in visit, so a refresh stays in the dashboard.
const signedInBefore=()=>{try{return !!localStorage.getItem('zp-in')}catch{return false}};
const remember=on=>{try{on?localStorage.setItem('zp-in','1'):localStorage.removeItem('zp-in')}catch{}};
function App(){
 const [tab,setTab]=useState(pending.get()?'Wallet':isApp?'Account':'Tips'),[fb,setFb]=useState(null),[,refresh]=useState(0),
 [bought,setBought]=useState(0),[busy,setBusy]=useState(false),[amt,setAmt]=useState(''),[msg,setMsg]=useState(''),[filter,setFilter]=useState('All'),[land,setLand]=useState(!pending.get()&&!isApp&&!signedInBefore()),[dl,setDl]=useState(false),[login,setLogin]=useState(false),[show,setShow]=useState(false);
 const {slips,results,rollover}=useData(fb?.uid,m=>setMsg(m),bought);
 const {cash,credit,ai}=useWallet(fb?.uid);
 const owned=slips.filter(s=>s.code).map(s=>s.id),free=slips.find(s=>s.price===0);
 const won=results.filter(r=>r.status==='Won').length;
 const web=()=>{setLand(false);setTab(user?'Tips':'Account')};
 const user=fb&&fb.emailVerified?fb.email:null;
 useEffect(()=>onAuthStateChanged(auth,u=>{setFb(u);if(!u&&signedInBefore()){remember(false);setLand(!isApp)}}),[]);
 const [profile,setProfile]=useState({});
 useEffect(()=>{setProfile({});if(!fb)return;return onSnapshot(doc(db,'users',fb.uid),d=>setProfile(d.data()||{}),()=>{})},[fb?.uid]);
 const username=profile.name||fb?.displayName||'User';
 useEffect(()=>{if(user){remember(true);setLand(false)}},[user]);
 useEffect(()=>{if(user&&tab==='Account')setTab(user.toLowerCase()===ADMIN?'Admin':'Tips')},[user,tab]);
 useEffect(()=>{if(msg){const t=setTimeout(()=>setMsg(''),3000);return()=>clearTimeout(t)}},[msg]);
 const buy=async s=>{
  if(!user){setTab('Account');return setMsg('Create an account to unlock codes')}
  if(cash+credit<s.price){setTab('Wallet');return setMsg('Add '+N(s.price-cash-credit)+' to unlock this code')}
  if(!confirm('Unlock this code for '+N(s.price)+' from your wallet?'))return;
  setBusy(true);
  try{await api('unlock',{slipId:s.id});setBought(n=>n+1);setMsg('Code unlocked')}catch(e){setMsg(e.message)}
  setBusy(false)};
 const fund=async e=>{e.preventDefault();const amount=Number(new FormData(e.target).get('amount'));setBusy(true);
  try{const {ref,url}=await api('pay-start',{amount});pending.set(ref);location.assign(url)}catch(err){setMsg(err.message);setBusy(false)}};
 const check=async()=>{const ref=pending.get();if(!ref)return;
  try{const {status,amount}=await api('pay-confirm',{ref});
   if(status==='paid'){pending.set(null);setMsg(N(amount)+' added to your wallet')}
   else if(status==='failed'){pending.set(null);setMsg('That payment did not go through')}
   else setMsg(status==='held'?'Payment is on hold. Contact support.':'Payment not confirmed yet')}
  catch(e){setMsg(e.message)}};
 useEffect(()=>{if(user)check()},[user]);
 useEffect(()=>{const back=e=>{if(e.persisted)setBusy(false)};addEventListener('pageshow',back);return()=>removeEventListener('pageshow',back)},[]);
 const fail=()=>setMsg('Not saved. Check your admin email and Firestore rules.');
 const post=async e=>{e.preventDefault();const f=e.target,d=Object.fromEntries(new FormData(f));
  try{await addSlip({...d,odds:+d.odds,games:+d.games,price:+d.price});f.reset();setMsg('Slip posted')}catch{fail()}};
 const postRollover=async e=>{e.preventDefault();const f=e.target,d=Object.fromEntries(new FormData(f));
  d.sporty=d.sporty.trim();d.football=d.football.trim();
  if(!d.sporty&&!d.football)return setMsg('Add at least one code');
  try{await addRollover({...d,odds:+d.odds});f.reset();setMsg('Rollover code posted')}catch{fail()}};
 const addResult=async e=>{e.preventDefault();const f=e.target,{proof,...d}=Object.fromEntries(new FormData(f));
  try{const img=await shrink(proof);await addResultDoc({...d,odds:+d.odds,img});f.reset();setMsg('Result posted')}catch{fail()}};

 const bot=user&&<ZenAI uid={fb.uid} money={cash+credit} credits={ai} onSignUp={()=>{setLand(false);setTab('Account')}} onWallet={()=>{setLand(false);setTab('Wallet')}}/>;

 if(land)return <><div className="land"><div className="wrap">
  <span className="logo"><Logo/>Zen <span>Picks</span></span>
  <h1>Pick smarter.<br/>Load faster.</h1>
  <p>Analysed games and ready booking codes, with a free 2 odds every day.</p>
  <div className="acts"><button className="pri" onClick={async()=>{const p=window.installPrompt;if(!p)return setDl(true);window.installPrompt=null;await p.prompt()}}>Download the app</button><button onClick={web}>Continue on web</button></div>
  {dl&&<div className="card" role="status"><b>Install Zen Picks</b><p>On Android or a computer, open the Chrome menu and choose Install app. On iPhone, open in Safari, tap Share, then Add to Home Screen.</p></div>}
  <div className="long">
  <section><h2>About Zen Picks</h2><p>Zen Picks is where our game analysis becomes ready-to-load booking codes. Every slip shows the bookmaker, total odds, number of games, kickoff time and risk level before you pay, so you know what you are choosing.</p><p>Codes are organised for SportyBet and Football.com. Copy the code, paste it into your bookmaker and check the selections before you stake.</p></section>
  <section><h2>How it works</h2><ol><li><b>Create your account.</b> Sign up with Google, or with your email and verify it.</li><li><b>Choose a slip.</b> Take the free daily 2 odds or pick a paid one.</li><li><b>Unlock it.</b> Pay from your wallet with cash balance or referral credit.</li><li><b>Load it.</b> Copy the booking code into your bookmaker.</li></ol></section>
  <section><h2>Rollover</h2><p>Pick a 5, 10 or 15 day plan and get a code each day at about 2 odds, rolling each return onto the next day. One lost day ends the run and the stake.</p></section>
  <section><h2>Invite your friends</h2><p>Share your referral link. When a friend buys their first slip, you get credit to spend on codes.</p></section>
  <section><h2>Questions</h2><details><summary>Is anything free?</summary><p>Yes, the daily 2 odds slip.</p></details><details><summary>Are winnings guaranteed?</summary><p>No. No prediction is certain.</p></details><details><summary>Are losing codes refunded?</summary><p>No.</p></details><details><summary>Do you take bets?</summary><p>No. You place bets with your own bookmaker.</p></details></section>
  <section><h2>Contact us</h2><p>Email: <b>support@zenpicks.example</b></p><p>WhatsApp: <b>add your number</b></p><p>Telegram and X: <b>add your handles</b></p></section>
    <p className="m">© 2026 Zen Picks. 18+. Bet responsibly.</p>
  </div>
 </div></div></>;

 return <>
 <header><div className="wrap">
  <div className="bar"><span className="logo"><Logo/>Zen <span>Picks</span></span>
   {user&&<nav>{['Tips','Rollover','Results','Wallet'].map(t=><button key={t} className={tab===t?'on':''} onClick={()=>setTab(t)}>{t}</button>)}</nav>}
   {user&&user.toLowerCase()===ADMIN&&<button onClick={()=>setTab('Admin')} style={{display:'flex',alignItems:'center',gap:6,background:'none',border:0,padding:6,color:'#fff'}}><svg viewBox="0 0 24 24" width="30" height="30" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M12 2l8 3v6.500c0 5-3.500 8.500-8 10.500-4.500-2-8-5.500-8-10.500V5z" fill={tab==='Admin'?'#6d5bd0':'#2a2350'} stroke="#fff" strokeWidth="1.800"/><path d="M12 5l5.500 2.100v4.500c0 3.400-2.200 5.900-5.500 7.500-3.300-1.600-5.500-4.100-5.500-7.500V7.100z" fill="none" stroke="#b3a6ff" strokeWidth="1.200"/><path d="M12 8.200l1.100 2.200 2.400.4-1.700 1.700.4 2.4-2.200-1.100-2.200 1.100.4-2.4-1.700-1.7 2.400-.4z" fill="#b3a6ff"/></svg>Admin</button>}
   <button className="lime" onClick={()=>setTab(user?'Wallet':'Account')}>{user?N(cash+credit):'Sign up'}</button>
   {user&&<button aria-label="My profile" onClick={()=>setTab('Profile')} style={{padding:2,borderRadius:'50%',background:'none',border:'2px solid '+(tab==='Profile'?'#b3a6ff':'transparent'),lineHeight:0}}><Avatar photo={fb.photoURL} name={username} size={36}/></button>}</div>
  {tab==='Tips'&&<div className="hero"><div><h1>Analysed games, ready to load</h1><p>Get our free 2 odds daily, or unlock a full booking code.</p></div>
   {free&&<div className="ticket"><div className="row"><b>Free slip</b><span className={'tag '+free.risk}>{free.risk} risk</span></div><div className="big">{free.odds.toFixed(2)}</div><p>{free.games} games, {free.ko}</p><span className="code">{free.code||'…'}</span></div>}</div>}
 </div></header>
 <main className="wrap">
 {tab==='Tips'&&<><h2>Today’s slips</h2>
  <div className="chips">{['All','SportyBet','Football.com'].map(f=><button key={f} className={filter===f?'pri':''} onClick={()=>setFilter(f)}>{f}</button>)}</div>
  <div className="grid">{slips.filter(s=>filter==='All'||s.book===filter).map(s=><div className="card slip" key={s.id}><div className="row"><b>{s.book}</b><span className={'tag '+s.risk}>{s.risk} risk</span></div>
   <div className="box row"><div><div className="m">Booking code</div><span className="code">{owned.includes(s.id)?s.code:'••••••'}</span></div><div><div className="m">Total odds</div><span className="big odds">{s.odds.toFixed(2)}</span></div></div>
   <p className="row m"><span>{s.games} games</span><span>{s.ko}</span></p>
   <div>{owned.includes(s.id)?<><button className="wide" onClick={()=>{navigator.clipboard?.writeText(s.code).then(()=>setMsg('Copied'),()=>setMsg('Select the code to copy'))}}>Copy code</button></>:<button className="pri" disabled={busy} onClick={()=>buy(s)}>Unlock for {N(s.price)}</button>}</div></div>)}</div></>}
 {tab==='Rollover'&&<Rollover uid={user?fb.uid:null} money={cash+credit} posts={rollover} setMsg={setMsg} onSignUp={()=>setTab('Account')} onWallet={()=>setTab('Wallet')}/>}
 {tab==='Results'&&<><h2>Results</h2><p className="m">{won} won, {results.length-won} lost</p><div className="grid">{results.map(r=><article className="card" key={r.id}><div className="row"><span className={'tag '+(r.status==='Won'?'Low':'High')}>{r.status}</span><span className="m">{r.date}</span></div><p><b>{r.book}, {r.odds.toFixed(2)} odds</b></p><p>{r.note}</p>{r.img?<img className="proof" src={r.img} alt={'Proof slip, '+r.status}/>:<p className="m">No slip image</p>}</article>)}</div></>}
 {tab==='Wallet'&&(user?<><h2>Wallet</h2><p style={{display:'flex',alignItems:'center',gap:10}}><Avatar photo={fb.photoURL} name={username} size={40}/><b>{username}</b></p><div className="grid"><div className="card">Cash balance<div className="big">{N(cash)}</div></div>
  <div className="card">Referral credit<div className="big">{N(credit)}</div><span className="m">Buys codes and Zen AI checks. Can’t be withdrawn.</span></div>
  <div className="card"><b>Add money</b><form onSubmit={fund}><div className="chips" style={{display:'grid',gridTemplateColumns:'1fr 1fr',margin:'10px 0 0'}} role="group" aria-label="Quick amounts">{[500,1000,2000,5000].map(n=><button type="button" key={n} className={amt===String(n)?'pri':''} aria-pressed={amt===String(n)} onClick={()=>setAmt(String(n))}>{N(n)}</button>)}</div><label>Amount (₦)<input name="amount" type="number" min="100" max="100000" step="1" value={amt} onChange={e=>setAmt(e.target.value)} style={{width:'100%'}} required/></label><button className="pri" disabled={busy}>Pay with Paystack</button></form>{pending.get()&&<p><button onClick={check}>I have paid, check again</button></p>}</div>
  <div className="card"><b>Refer a friend</b><p>{location.href.split('#')[0]}#ref-{fb.uid.slice(0,8)}</p><p className="m">₦200 after their first paid slip.</p></div></div></>:<><h2>Wallet</h2><p>Sign up to see your balance and referral link.</p><button className="pri" onClick={()=>setTab('Account')}>Sign up</button></>)}
 {tab==='Profile'&&user&&<div className="card" style={{maxWidth:420,margin:'28px auto',textAlign:'center'}}><div style={{display:'grid',justifyItems:'center'}}><Avatar photo={fb.photoURL} name={username} size={88}/></div><h2>My profile</h2>
  {[['Username',username],['Phone number',profile.phone||'Not added'],['Email',user]].map(([k,v])=><div className="box" key={k} style={{textAlign:'left',overflowWrap:'anywhere'}}><div className="m">{k}</div><b>{v}</b></div>)}
  <button className="wide" style={{width:'100%'}} onClick={()=>{signOut(auth);setTab(isApp?'Account':'Tips');setLand(!isApp)}}>Log out</button></div>}
 {tab==='Account'&&!user&&<Auth fb={fb} setMsg={setMsg} onVerified={()=>refresh(n=>n+1)}/>}
 {tab==='Admin'&&user&&user.toLowerCase()===ADMIN&&<><h2>Admin dashboard</h2>
  <div className="grid">{[['Live slips',slips.length],['Won',won],['Lost',results.length-won],['Win rate',results.length?Math.round(100*won/results.length)+'%':'0%']].map(([a,b])=><div className="card" key={a}><span className="m">{a}</span><div className="big">{b}</div></div>)}</div>
  <div className="panels">
  <section className="card"><h2>Post a slip</h2><form onSubmit={post}><label>Bookmaker<select name="book"><option>SportyBet</option><option>Football.com</option></select></label><label>Booking code<input name="code" required/></label><label>Total odds<input name="odds" type="number" step="0.01" min="1.01" required/></label><label>Number of games<input name="games" type="number" min="1" required/></label><label>Risk level<select name="risk"><option>Low</option><option>Medium</option><option>High</option></select></label><label>Kickoff<input name="ko" required/></label><label>Price (₦)<input name="price" type="number" min="0" required/></label><button className="pri">Publish slip</button></form></section>
  <section className="card"><h2>Post rollover code</h2><form onSubmit={postRollover}><label>Date<input name="date" type="date" defaultValue={today()} required/></label><label>SportyBet code<input name="sporty"/></label><label>Football.com code<input name="football"/></label><label>Total odds<input name="odds" type="number" step="0.01" min="1.01" required/></label><label>Kickoff<input name="ko" required/></label><button className="pri">Publish day</button></form></section>
  <section className="card"><h2>Upload a result</h2><form onSubmit={addResult}><label>Date<input name="date" type="date" required/></label><label>Bookmaker<select name="book"><option>SportyBet</option><option>Football.com</option></select></label><label>Total odds<input name="odds" type="number" step="0.01" min="1.01" required/></label><label>Outcome<select name="status"><option>Won</option><option>Lost</option></select></label><label>Write-up<textarea name="note" rows="4" placeholder="Today’s game lost with one cut…" required/></label><label>Proof slip (image)<input name="proof" type="file" accept="image/*" required/></label><button className="pri">Publish result</button></form></section>
  </div>
  {[['Live slips',slips,x=>x.book+' · '+x.code+' · '+x.odds+' odds'],['Posted results',results,x=>x.date+' · '+x.status+' · '+x.odds+' odds'],['Rollover days',rollover,x=>x.date+' · '+x.odds+' odds']].map(([title,list,label])=><section className="card list" key={title}><h2>{title}</h2>{list.map(x=><div className="row line" key={x.id}><span>{label(x)}</span><button onClick={()=>remove({'Live slips':'slips','Posted results':'results','Rollover days':'rollover'}[title],x.id).catch(fail)}>Remove</button></div>)}</section>)}
  </>}
 <footer className="m">18+. Bet responsibly.</footer></main>
 {msg&&<div className="toast" role="status">{msg}</div>}
 {bot}
 </>}
export default App;
