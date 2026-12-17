import React,{useState,useCallback} from 'react';
import * as Select from '@radix-ui/react-select';
import {Check,ChevronDown,ChevronUp} from 'lucide-react';

export function SelectField({value,onChange,options,label,placeholder='Pilih opsi',disabled=false,invalid=false,describedBy,className='',name,required=false,onBlur,triggerRef}) {
 const [trigger,setTrigger]=useState(null);
 const attach=useCallback(node=>{setTrigger(node);if(typeof triggerRef==='function')triggerRef(node)},[triggerRef]);
 return <Select.Root value={String(value??'')} onValueChange={onChange} disabled={disabled} name={name} required={required}>
  <Select.Trigger ref={attach} className={'control-trigger '+className} aria-label={label} aria-invalid={invalid||undefined} aria-describedby={describedBy} onBlur={onBlur}>
   <Select.Value placeholder={placeholder}/><Select.Icon asChild><ChevronDown size={17}/></Select.Icon>
  </Select.Trigger>
  <Select.Portal container={trigger?.closest('dialog')||undefined}>
   <Select.Content className="control-menu" position="popper" sideOffset={5} align="start" collisionPadding={12}>
    <Select.ScrollUpButton className="control-scroll"><ChevronUp size={15}/></Select.ScrollUpButton>
    <Select.Viewport>{options.map(option=><Select.Item key={option.value} value={String(option.value)} disabled={option.disabled} className="control-option"><Select.ItemText>{option.label}</Select.ItemText><Select.ItemIndicator className="control-check"><Check size={16}/></Select.ItemIndicator></Select.Item>)}</Select.Viewport>
    <Select.ScrollDownButton className="control-scroll"><ChevronDown size={15}/></Select.ScrollDownButton>
   </Select.Content>
  </Select.Portal>
 </Select.Root>
}
