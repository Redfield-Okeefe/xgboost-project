import React,{createContext,useCallback,useContext,useEffect,useId,useRef,useState} from 'react';
import {AlertCircle,AlertTriangle,Clock,Mail,ServerOff,WifiOff} from 'lucide-react';
import {Modal} from '../components/UI';
import {offlineWarning} from '../lib/warnings';

const WarningContext = createContext(null);
const WARNING_DURATION = 10000;
const warningIcons = {
  login: AlertCircle, offline: WifiOff, network: WifiOff,
  'duplicate-email': Mail, server: ServerOff, configuration: ServerOff,
  session: Clock, timeout: Clock, 'rate-limit': Clock
};

function WarningDialog({warning,onClose}) {
  const descriptionId = useId();
  const [seconds,setSeconds] = useState(WARNING_DURATION / 1000);
  const [paused,setPaused] = useState(false);
  const remainingRef = useRef(WARNING_DURATION);
  const Icon = warningIcons[warning.key] || AlertTriangle;

  useEffect(() => {
    if (paused) return;
    const deadline = performance.now() + remainingRef.current;
    const tick = () => {
      const remaining = Math.max(0,deadline - performance.now());
      setSeconds(Math.ceil(remaining / 1000));
      if (remaining === 0) onClose();
    };
    const interval = window.setInterval(tick,100);
    return () => {
      window.clearInterval(interval);
      remainingRef.current = Math.max(0,deadline - performance.now());
    };
  },[paused,onClose]);

  function handlePointerMove(event) {
    if (event.pointerType !== 'mouse') return;
    const rect = event.currentTarget.getBoundingClientRect();
    setPaused(event.clientX >= rect.left && event.clientX <= rect.right &&
      event.clientY >= rect.top && event.clientY <= rect.bottom);
  }

  return <Modal title={warning.title} onClose={onClose} className="warning-dialog" role="alertdialog"
    descriptionId={descriptionId} onPointerMove={handlePointerMove} onPointerLeave={()=>setPaused(false)}
    headerIcon={<div className="warning-dialog-icon" aria-hidden="true"><Icon size={24}/></div>}>
    <p id={descriptionId} className="warning-dialog-message">{warning.message}</p>
    <div className="modal-actions">
      <button type="button" className="btn btn-primary" data-dialog-initial onClick={onClose}>
        Mengerti <span className="warning-countdown" aria-hidden="true">({seconds}s)</span>
      </button>
    </div>
  </Modal>;
}

export function WarningProvider({children}) {
  const [warning,setWarning] = useState(null);
  const showWarning = useCallback(next => setWarning(current => current?.key === next.key && current.message === next.message ? current : next), []);
  const closeWarning = useCallback(() => setWarning(null), []);

  useEffect(() => {
    const offline = () => showWarning(offlineWarning);
    const online = () => setWarning(current => current?.key === 'offline' ? null : current);
    window.addEventListener('offline',offline);
    window.addEventListener('online',online);
    if (navigator.onLine === false) offline();
    return () => {
      window.removeEventListener('offline',offline);
      window.removeEventListener('online',online);
    };
  },[showWarning]);

  return <WarningContext.Provider value={showWarning}>
    {children}
    {warning && <WarningDialog key={warning.key+':'+warning.message} warning={warning} onClose={closeWarning}/>}
  </WarningContext.Provider>;
}

export function useWarning() { return useContext(WarningContext); }
