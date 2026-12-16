import React, {createContext,useContext,useEffect,useState} from 'react';
import {api,tokenKey,userKey} from '../lib/api';
const AuthContext=createContext(null);
export function AuthProvider({children}){
 const [user,setUser]=useState(()=>{try{return JSON.parse(localStorage.getItem(userKey)||'null')}catch{return null}});
 const [sessionExpired,setSessionExpired]=useState(false);
 const [token,setToken]=useState(()=>localStorage.getItem(tokenKey));
 const login=({token:t,user:u})=>{setSessionExpired(false);localStorage.setItem(tokenKey,t);localStorage.setItem(userKey,JSON.stringify(u));setUser(u);setToken(t)};
 const logout=()=>{setSessionExpired(false);localStorage.removeItem(tokenKey);localStorage.removeItem(userKey);setUser(null);setToken(null)};
 useEffect(()=>{const expire=()=>{logout();setSessionExpired(true)};window.addEventListener('umkm:session-expired',expire);return()=>window.removeEventListener('umkm:session-expired',expire)},[]);
 useEffect(()=>{if(!token)return;const controller=new AbortController();api.get('/auth/me',{signal:controller.signal}).then(({data})=>{if(!controller.signal.aborted&&localStorage.getItem(tokenKey)===token){setUser(data.user);localStorage.setItem(userKey,JSON.stringify(data.user))}}).catch(()=>{});return()=>controller.abort();},[token]);
 return <AuthContext.Provider value={{user,token,login,logout,sessionExpired}}>{children}</AuthContext.Provider>;
}
export function useAuth(){return useContext(AuthContext)}
