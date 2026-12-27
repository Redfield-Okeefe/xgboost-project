import React,{createContext,useCallback,useContext,useEffect,useId,useState} from 'react';
import {AlertTriangle} from 'lucide-react';
import {Modal} from '../components/UI';
import {offlineWarning} from '../lib/warnings';

const WarningContext = createContext(null);

export function WarningProvider({children}) {
  const [warning,setWarning] = useState(null);
  const descriptionId = useId();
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
    {warning && <Modal title={warning.title} onClose={closeWarning} className="warning-dialog" role="alertdialog" descriptionId={descriptionId}>
      <div className="warning-dialog-body">
        <div className="warning-dialog-icon" aria-hidden="true"><AlertTriangle size={24}/></div>
        <p id={descriptionId}>{warning.message}</p>
      </div>
      <div className="modal-actions"><button type="button" className="btn btn-primary" data-dialog-initial onClick={closeWarning}>Mengerti</button></div>
    </Modal>}
  </WarningContext.Provider>;
}

export function useWarning() { return useContext(WarningContext); }
