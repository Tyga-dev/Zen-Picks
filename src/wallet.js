import {useEffect,useState} from 'react';
import {doc,onSnapshot} from 'firebase/firestore';
import {auth,db} from './firebase';
import {FREE_PER_DAY,today} from './limits';

export function useFreeLeft(uid){
  const [u,set]=useState({});
  useEffect(()=>{set({});if(!uid)return;
    return onSnapshot(doc(db,'usage',uid),d=>set(d.data()||{}),()=>{})},[uid]);
  return Math.max(0,FREE_PER_DAY-(u.day===today()?u.used:0));
}

export function useWallet(uid){
  const [w,set]=useState({});
  useEffect(()=>{set({});if(!uid)return;
    return onSnapshot(doc(db,'wallets',uid),d=>set(d.data()||{}),()=>{})},[uid]);
  return {cash:w.cash||0,credit:w.credit||0,ai:w.ai||0};
}

export async function api(path,body){
  const r=await fetch('/api/'+path,{method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+await auth.currentUser.getIdToken()},
    body:JSON.stringify(body)});
  const json=await r.json().catch(()=>({}));
  if(!r.ok||!r.headers.get('content-type')?.includes('json'))throw new Error(json.error||(r.status===404||r.ok?'The server is not running here. Use your Vercel link.':`The server had a problem (error ${r.status}).`));
  return json;
}

// The reference of the payment in progress, kept so we can check it when the buyer comes back.
export const pending={
  get:()=>{try{return sessionStorage.getItem('zp-pay')}catch{return null}},
  set:v=>{try{v?sessionStorage.setItem('zp-pay',v):sessionStorage.removeItem('zp-pay')}catch{}}
};
