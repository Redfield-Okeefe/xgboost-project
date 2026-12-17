import React,{createContext,useContext,useEffect,useState,useCallback,useRef} from 'react';
import {api,tokenKey,userKey} from '../lib/api';
import {sessionState} from '../lib/session';
const AuthContext=createContext(null);
const activityKey=tokenKey+':activity';
const readUser=()=>{try{return JSON.parse(localStorage.getItem(userKey)||'null')}catch{return null}};
export function AuthProvider({children}){
 const [boot]=useState(()=>{const token=localStorage.getItem(tokenKey),last=Number(localStorage.getItem(activityKey));return {token,expired:!!token&&last>0&&sessionState(last)==='expired'}});
 const [user,setUser]=useState(()=>boot.expired?null:readUser()),[sessionExpired,setSessionExpired]=useState(boot.expired);
 const [token,setToken]=useState(()=>boot.expired?null:boot.token);
 const [idleWarning,setIdleWarning]=useState(false);
 const last=useRef(Number(localStorage.getItem(activityKey))||Date.now());
 const login=({token:t,user:u})=>{last.current=Date.now();localStorage.setItem(activityKey,String(last.current));setSessionExpired(false);setIdleWarning(false);localStorage.setItem(userKey,JSON.stringify(u));localStorage.setItem(tokenKey,t);setUser(u);setToken(t)};
 const clear=useCallback((expired=false)=>{localStorage.removeItem(tokenKey);localStorage.removeItem(userKey);localStorage.removeItem(activityKey);setUser(null);setToken(null);setIdleWarning(false);setSessionExpired(expired)},[]);
 const logout=useCallback(()=>clear(false),[clear]);
 const continueSession=useCallback(()=>{if(sessionState(last.current)==='expired'){clear(true);return}last.current=Date.now();localStorage.setItem(activityKey,String(last.current));setIdleWarning(false)},[clear]);
 useEffect(()=>{if(boot.expired&&localStorage.getItem(tokenKey)===boot.token)clear(true)},[boot,clear]);
 useEffect(()=>{const expire=()=>clear(true);window.addEventListener('umkm:session-expired',expire);return()=>window.removeEventListener('umkm:session-expired',expire)},[clear]);
 useEffect(()=>{
  function storage(e){
   if(e.key===tokenKey){const next=localStorage.getItem(tokenKey);setToken(next);setUser(next?readUser():null);setIdleWarning(false);if(!next)setSessionExpired(true);else{last.current=Number(localStorage.getItem(activityKey))||Date.now();setSessionExpired(false)}}
   if(e.key===activityKey&&e.newValue){last.current=Number(e.newValue)||Date.now();setIdleWarning(false)}
  }
  window.addEventListener('storage',storage);return()=>window.removeEventListener('storage',storage);
 },[]);
 useEffect(()=>{
  if(!token)return;
  const stored=Number(localStorage.getItem(activityKey));
  if(stored>0)last.current=stored;else{last.current=Date.now();localStorage.setItem(activityKey,String(last.current))}
  let alive=true;
  function check(){
   if(!alive||localStorage.getItem(tokenKey)!==token)return;
   const state=sessionState(last.current);
   if(state==='expired'){clear(true);return}
   setIdleWarning(state==='warning');
  }
  function touch(){
   if(localStorage.getItem(tokenKey)!==token)return;
   const now=Date.now(),state=sessionState(last.current,now);
   if(state!=='active'){check();return}
   if(now-last.current>=1000){last.current=now;localStorage.setItem(activityKey,String(now))}
  }
  const events=['pointermove','pointerdown','keydown','touchstart','scroll','wheel'];
  for(const name of events)window.addEventListener(name,touch,{passive:true});
  document.addEventListener('visibilitychange',check);window.addEventListener('focus',check);
  const timer=setInterval(check,1000);check();
  return()=>{alive=false;clearInterval(timer);events.forEach(name=>window.removeEventListener(name,touch));document.removeEventListener('visibilitychange',check);window.removeEventListener('focus',check)};
 },[token,clear]);
 useEffect(()=>{if(!token||sessionState(last.current)==='expired')return;const controller=new AbortController();api.get('/auth/me',{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted&&localStorage.getItem(tokenKey)===token){setUser(data.user);localStorage.setItem(userKey,JSON.stringify(data.user))}}).catch(()=>{});return()=>controller.abort()},[token]);
 return <AuthContext.Provider value={{user,token,login,logout,sessionExpired,idleWarning,continueSession}}>{children}</AuthContext.Provider>;
}
export function useAuth(){return useContext(AuthContext)}
