import {useEffect,useState} from 'react';
import {api} from './wallet';
import {ROLLOVER} from './limits';
const N=x=>'₦'+x.toLocaleString();

export default function Rollover({uid,money,posts,setMsg,onSignUp,onWallet}){
  const [mine,setMine]=useState({plan:null,codes:{}}),[busy,setBusy]=useState(false);
  const load=body=>api('rollover',body).then(setMine);
  useEffect(()=>{if(uid)load({}).catch(e=>setMsg(e.message))},[uid,posts.length]);
  const buy=async p=>{
    if(!uid)return onSignUp();
    if(money<p.price){setMsg('Add money to buy this plan');return onWallet()}
    if(!confirm(`Buy the ${p.days}-day plan for ${N(p.price)}? A lost day does not refund or extend it.`))return;
    setBusy(true);try{await load({buy:p.days});setMsg('Plan started')}catch(e){setMsg(e.message)}setBusy(false)};
  const running=mine.plan?.left>0;
  return <>
    <h2>Rollover plans</h2>
    <p className="m">One code a day at about 2 odds. One loss ends the run and loses the stake. At about a 50% chance a day, five wins in a row happen only about 3 times in 100, and longer runs far less often.</p>
    {running?<p><b>{mine.plan.days}-day plan: {mine.plan.left} days still to come.</b></p>:
      <div className="grid">{ROLLOVER.map(p=><div className="card" key={p.days}><b>{p.days} days</b><div className="big">{N(p.price)}</div><button className="pri" disabled={busy} onClick={()=>buy(p)}>Start plan</button></div>)}</div>}
    <h2>Daily posts</h2>
    <div className="grid">{posts.map(p=>{const c=mine.codes[p.id];return <div className="card" key={p.id}><b>{p.date}</b><div className="big odds">{p.odds.toFixed(2)}</div><p className="m">{p.ko}</p>
      {c?<><p>SportyBet: <span className="code">{c.sporty||'None'}</span></p><p>Football.com: <span className="code">{c.football||'None'}</span></p></>:<p className="m">Locked</p>}</div>})}</div>
  </>;
}
