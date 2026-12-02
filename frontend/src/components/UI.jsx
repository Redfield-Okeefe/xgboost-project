import React from 'react';
import {AlertCircle,CheckCircle2,PackageOpen,LoaderCircle,X} from 'lucide-react';
export function SectionHead({eyebrow,title,subtitle,actions}){return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{subtitle}</p></div>{actions&&<div className="page-actions">{actions}</div>}</div>}
export function Empty({title='Belum ada data',subtitle='Tambahkan data untuk mulai menggunakan fitur ini.',icon:Icon=PackageOpen}){return <div className="empty"><div className="empty-icon"><Icon size={25}/></div><strong>{title}</strong><span>{subtitle}</span></div>}
export function Loading({text='Memuat data...'}){return <div className="loading"><LoaderCircle className="spin" size={20}/><span>{text}</span></div>}
export function Notice({type='success',children,onClose}){return <div className={'notice '+type}>{type==='error'?<AlertCircle size={18}/>:<CheckCircle2 size={18}/>}<span>{children}</span>{onClose&&<button className="icon-btn" onClick={onClose} aria-label="Tutup"><X size={16}/></button>}</div>}
export function Modal({title,onClose,children}){return <div className="modal-backdrop" onClick={onClose}><div className="modal" onClick={e=>e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}><div className="modal-top"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Tutup"><X size={20}/></button></div>{children}</div></div>}
export function Badge({tone='neutral',children}){return <span className={'tag '+tone}>{children}</span>}
