import {useEffect,useState} from 'react';
import {collection,doc,onSnapshot,query,orderBy,writeBatch,addDoc,getDoc,deleteDoc,serverTimestamp} from 'firebase/firestore';
import {db} from './firebase';

function useList(name,setMsg){
  const [list,set]=useState([]);
  useEffect(()=>onSnapshot(query(collection(db,name),orderBy('created','desc')),
    s=>set(s.docs.map(d=>({id:d.id,...d.data()}))),()=>setMsg('Could not load '+name)),[]);
  return list;
}

export function useData(uid,setMsg,bought){
  const slips=useList('slips',setMsg),results=useList('results',setMsg),rollover=useList('rollover',setMsg);
  const [codes,setCodes]=useState({});
  const ids=slips.map(s=>s.id).join();
  useEffect(()=>{
    setCodes({});
    // The rules refuse codes this person has not unlocked, so those stay hidden.
    const stop=slips.map(s=>onSnapshot(doc(db,'codes',s.id),d=>setCodes(c=>({...c,[s.id]:d.data()?.code})),()=>{}));
    return ()=>stop.forEach(f=>f());
  },[ids,uid,bought]);
  return {slips:slips.map(s=>({...s,code:codes[s.id]})),results,rollover};
}

export async function addSlip({code,...slip}){
  const at=doc(collection(db,'slips')),batch=writeBatch(db);
  batch.set(at,{...slip,created:serverTimestamp()});
  batch.set(doc(db,'codes',at.id),{code});
  await batch.commit();
}
// One post per date. Posting the same date again corrects it without using up another plan day.
export async function addRollover({date,odds,ko,sporty,football}){
  const at=doc(db,'rollover',date),old=await getDoc(at),batch=writeBatch(db);
  batch.set(at,{date,odds,ko,...(!old.exists()&&{created:serverTimestamp()})},{merge:true});
  batch.set(doc(db,'rolloverCodes',date),{sporty,football});
  await batch.commit();
}
export const addResultDoc=r=>addDoc(collection(db,'results'),{...r,created:serverTimestamp()});
export async function remove(name,id){
  const batch=writeBatch(db);
  batch.delete(doc(db,name,id));
  if(name==='slips')batch.delete(doc(db,'codes',id));
  if(name==='rollover')batch.delete(doc(db,'rolloverCodes',id));
  await batch.commit();
}
// Shrinks the proof image so it fits inside a Firestore document (1 MB limit).
export async function shrink(file,max=900,quality=0.7){
  const img=await createImageBitmap(file),k=Math.min(1,max/Math.max(img.width,img.height));
  const c=document.createElement('canvas');c.width=img.width*k;c.height=img.height*k;
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return c.toDataURL('image/jpeg',quality);
}
