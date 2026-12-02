import React, {createContext,useContext,useEffect,useState} from 'react';
import {api} from '../lib/api';
const AuthContext=createContext(null);
export function AuthProvider({children}){
 const [user,setUser]=useState(()=>{try{return JSON.parse(localStorage.getItem('umkm_user')||'null')}catch{return null}});
 const [token,setToken]=useState(()=>localStorage.getItem('umkm_token'));
 const login=({token:t,user:u})=>{localStorage.setItem('umkm_token',t);localStorage.setItem('umkm_user',JSON.stringify(u));setUser(u);setToken(t)};
 const logout=()=>{localStorage.removeItem('umkm_token');localStorage.removeItem('umkm_user');setUser(null);setToken(null)};
 useEffect(()=>{window.addEventListener('umkm:logout',logout);return()=>window.removeEventListener('umkm:logout',logout)},[]);
 useEffect(()=>{if(!token)return;api.get('/auth/me').then(({data})=>{setUser(data.user);localStorage.setItem('umkm_user',JSON.stringify(data.user))}).catch(()=>{});},[token]);
 return <AuthContext.Provider value={{user,token,login,logout}}>{children}</AuthContext.Provider>;
}
export function useAuth(){return useContext(AuthContext)}
