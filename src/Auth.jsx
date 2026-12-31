import {useState} from 'react';
import {createUserWithEmailAndPassword,signInWithEmailAndPassword,sendEmailVerification,sendPasswordResetEmail,signOut,signInWithPopup,GoogleAuthProvider} from 'firebase/auth';
import {doc,getDoc,setDoc,serverTimestamp} from 'firebase/firestore';
import {auth,db} from './firebase';

const ref=(location.hash.match(/^#ref-([a-z0-9]+)$/i)||[])[1];
const errors={'auth/email-already-in-use':'That email already has an account. Log in instead.','auth/invalid-credential':'Wrong email or password.','auth/weak-password':'Choose a stronger password.','auth/too-many-requests':'Too many tries. Wait a little and try again.'};

export default function Auth({fb,setMsg,onVerified}){
  const [login,setLogin]=useState(false),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[email,setEmail]=useState('');
  const [warn,setWarn]=useState(false);
  const run=async fn=>{setBusy(true);try{await fn()}catch(e){setMsg(errors[e.code]||'Something went wrong. Try again.')}setBusy(false)};

  const submit=e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
    if(!login&&f.password!==f.confirm)return setMsg('Passwords do not match');
    run(async()=>{
      if(login){await signInWithEmailAndPassword(auth,f.email,f.password);return}
      const {user}=await createUserWithEmailAndPassword(auth,f.email,f.password);
      await sendEmailVerification(user);
      await setDoc(doc(db,'users',user.uid),{name:f.name,phone:f.phone,referredBy:f.referral||'',myCode:user.uid.slice(0,8),createdAt:serverTimestamp()});
    })};

  const google=e=>{
    const f=e.currentTarget.form.elements;
    if(!login&&!f.adult.checked){f.adult.scrollIntoView({block:'center'});return setWarn(true)}
    const referredBy=f.referral?.value||ref||'';
    run(async()=>{
      const {user}=await signInWithPopup(auth,new GoogleAuthProvider());
      const at=doc(db,'users',user.uid);
      if(!(await getDoc(at)).exists())await setDoc(at,{name:user.displayName||'',phone:'',referredBy,myCode:user.uid.slice(0,8),createdAt:serverTimestamp()});
    });
  };

  if(fb&&!fb.emailVerified)return <div className="auth card"><h2>Check your email</h2><p>Open the link sent to {fb.email}, then come back. Check spam too.</p>
    <p><button className="pri" disabled={busy} onClick={()=>run(async()=>{await fb.reload();if(!fb.emailVerified)return setMsg('Not verified yet');await fb.getIdToken(true);onVerified()})}>I have verified</button></p>
    <p><button disabled={busy} onClick={()=>run(async()=>{await sendEmailVerification(fb);setMsg('Email sent again')})}>Resend email</button> <button onClick={()=>signOut(auth)}>Use another account</button></p></div>;

  const type=show?'text':'password';
  return <div className="auth card"><style>{`
    .shake{color:#ff4d5e;animation:shake .5s}.shake input{outline:2px solid #ff4d5e;box-shadow:0 0 10px #ff4d5e}
    @keyframes shake{20%,60%{transform:translateX(-8px)}40%,80%{transform:translateX(8px)}}
    @media (prefers-reduced-motion:reduce){.shake{animation:none}}`}</style><h2>{login?'Log in':'Create your account'}</h2><form key={login?'in':'up'} onSubmit={submit}>
    {!login&&<><label>Username<input name="name" autoComplete="username" minLength="3" maxLength="30" required/></label><label>Phone number<input name="phone" type="tel" autoComplete="tel" maxLength="20" required/></label></>}
    <label>Email<input name="email" type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label>
    <label>Password<input name="password" type={type} minLength={login?undefined:8} autoComplete={login?'current-password':'new-password'} required/></label>
    {!login&&<label>Confirm password<input name="confirm" type={type} autoComplete="new-password" required/></label>}
    <label className="check"><input type="checkbox" onChange={e=>setShow(e.target.checked)}/> Show password</label>
    {!login&&<><label>Referral code (optional)<input name="referral" defaultValue={ref||''} readOnly={!!ref} maxLength="20"/></label><label className={warn?'check shake':'check'} onAnimationEnd={()=>setWarn(false)}><input name="adult" type="checkbox" required onInvalid={e=>{e.preventDefault();setWarn(true)}} onChange={()=>setWarn(false)}/> I am 18 or older and accept the Terms and Conditions</label><a href="#terms" target="_blank" rel="noopener" style={{fontSize:13,color:'#b3a6ff'}}>See Terms and Conditions</a></>}
    <button className="pri" disabled={busy}>{login?'Log in':'Create account'}</button>
    {login&&<button type="button" onClick={()=>email?run(async()=>{await sendPasswordResetEmail(auth,email);setMsg('If that account exists, a reset link is on its way')}):setMsg('Type your email first')}>Forgot password?</button>}
    <button type="button" onClick={()=>setLogin(!login)}>{login?'New here? Create an account':'Already have an account? Log in'}</button>
    <button type="button" disabled={busy} onClick={google}><img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" width="20" height="20" style={{verticalAlign:'middle',marginRight:8}} onError={e=>{e.currentTarget.style.display='none'}}/>Continue with Google</button>
  </form></div>;
}
