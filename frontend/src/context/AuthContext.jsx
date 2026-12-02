import React, {createContext,useContext,useEffect,useState} from 'react';
import {api,tokenKey,userKey} from '../lib/api';
const AuthContext=createContext(null);
export function AuthProvider({children}){
 const [user,setUser]=useState(()=>{try{return JSON.parse(localStorage.getItem(userKey)||'null')}catch{return null}});
 const [token,setToken]=useState(()=>localStorage.getItem(tokenKey));
 const login=({token:t,user:u})=>{localStorage.setItem(tokenKey,t);localStorage.setItem(userKey,JSON.stringify(u));setUser(u);setToken(t)};
 const logout=()=>{localStorage.removeItem(tokenKey);localStorage.removeItem(userKey);setUser(null);setToken(null)};
 useEffect(()=>{window.addEventListener('umkm:logout',logout);return()=>window.removeEventListener('umkm:logout',logout)},[]);
 useEffect(()=>{if(!token)return;api.get('/auth/me').then(({data})=>{setUser(data.user);localStorage.setItem(userKey,JSON.stringify(data.user))}).catch(()=>{});},[token]);
 return <AuthContext.Provider value={{user,token,login,logout}}>{children}</AuthContext.Provider>;
}
export function useAuth(){return useContext(AuthContext)}
