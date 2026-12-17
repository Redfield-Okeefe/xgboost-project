import React,{useState} from 'react';
import * as Popover from '@radix-ui/react-popover';
import {CalendarDays} from 'lucide-react';
import {DayPicker} from 'react-day-picker';
import {id} from 'react-day-picker/locale';
import 'react-day-picker/style.css';
const localDate=value=>value?new Date(value+'T12:00:00'):undefined;
const isoDate=date=>date?[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-'):'';
const dateLabel=value=>value?new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',year:'numeric'}).format(localDate(value)):'Pilih tanggal';
export function DateField({value,onChange,label,min,invalid,describedBy}) {
 const [open,setOpen]=useState(false);
 const selected=localDate(value),minimum=localDate(min);
 function choose(date){onChange(isoDate(date));setOpen(false)}
 const today=new Date();today.setHours(12,0,0,0);
 return <Popover.Root open={open} onOpenChange={setOpen}>
  <Popover.Trigger asChild><button type="button" className={'control-trigger date-trigger'+(!value?' is-placeholder':'')} aria-label={label} aria-invalid={invalid||undefined} aria-describedby={describedBy}>
   <span>{dateLabel(value)}</span><CalendarDays size={18}/>
  </button></Popover.Trigger>
  <Popover.Portal><Popover.Content className="calendar-popup" align="start" sideOffset={6} collisionPadding={10} aria-label={'Kalender '+label}>
   <DayPicker mode="single" locale={id} selected={selected} defaultMonth={selected||minimum||today} disabled={minimum?{before:minimum}:undefined} onSelect={choose} autoFocus showOutsideDays/>
   <div className="calendar-actions"><button type="button" className="btn btn-outline" onClick={()=>choose(undefined)}>Hapus tanggal</button><button type="button" className="btn btn-primary" disabled={!!minimum&&today<minimum} onClick={()=>choose(today)}>Hari ini</button></div>
  </Popover.Content></Popover.Portal>
 </Popover.Root>
}
