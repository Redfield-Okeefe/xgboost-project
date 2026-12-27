import React,{lazy,Suspense} from 'react';import{createRoot}from'react-dom/client';import{BrowserRouter,HashRouter,Routes,Route,Navigate}from'react-router-dom';
import{AuthProvider,useAuth}from'./context/AuthContext';import{Layout}from'./components/Layout';import Auth,{Registration} from'./pages/Auth';import '@fontsource-variable/inter';import './styles.css';import './workspace.css';import './interaction.css';import './refinement.css';
import {WorkspaceQueryProvider} from './context/WorkspaceQueryProvider';
import {WarningProvider} from './context/WarningProvider';
const Dashboard=lazy(()=>import('./pages/Dashboard')),Products=lazy(()=>import('./pages/Products')),Transactions=lazy(()=>import('./pages/Transactions')),Reports=lazy(()=>import('./pages/Reports')),Forecast=lazy(()=>import('./pages/Forecast')),Settings=lazy(()=>import('./pages/Settings'));
function Guard({children}){const{token}=useAuth();return token?<WorkspaceQueryProvider key={token}>{children}</WorkspaceQueryProvider>:<Navigate to="/login" replace/>}
const Router=import.meta.env.VITE_PAGES_BUILD==='true'?HashRouter:BrowserRouter;
function App(){return <AuthProvider><Router><WarningProvider><Routes><Route path="/login" element={<Auth/>}/><Route path="/register" element={<Registration/>}/><Route path="/" element={<Guard><Layout/></Guard>}><Route index element={<Dashboard/>}/><Route path="produk" element={<Products/>}/><Route path="transaksi" element={<Transactions/>}/><Route path="laporan" element={<Reports/>}/><Route path="prediksi" element={<Forecast/>}/><Route path="pengaturan" element={<Settings/>}/></Route><Route path="*" element={<Navigate to="/" replace/>}/></Routes></WarningProvider></Router></AuthProvider>}
document.documentElement.dataset.theme=localStorage.getItem('salestra.theme')==='dark'?'dark':'light';
createRoot(document.getElementById('root')).render(<React.StrictMode><App/></React.StrictMode>);
