import { spawn, execFile } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../ml/forecast.py');
const pythonBin=()=>process.env.PYTHON_BIN||(process.platform==='win32'?'python':'python3');
export function checkPython(){
 return new Promise((resolve,reject)=>execFile(pythonBin(),['-c','import numpy, pandas, sklearn, xgboost; print(xgboost.__version__)'],{timeout:30000,windowsHide:true},(err,stdout)=>err?reject(new Error('Python atau dependency XGBoost belum siap.')):resolve(stdout.trim())));
}
let active=0;
export function runForecast(payload) {
 if(active>=1)return Promise.reject(Object.assign(new Error('Model sedang memproses prediksi lain. Coba kembali setelah selesai.'),{statusCode:503}));
 active++;
 return executeForecast(payload).finally(()=>{active--;});
}
function executeForecast(payload) {
  return new Promise((resolve, reject) => {
    const python = pythonBin();
    const child = spawn(python, [file], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PYTHONUTF8: '1', OMP_NUM_THREADS: '2' } });
    let stdout='',stderr='';let finished=false;
    const timer=setTimeout(()=>{ child.kill();reject(new Error('Proses prediksi melebihi 90 detik.')); },90000);
    child.stdout.on('data',d=>{stdout+=String(d);if(stdout.length>300000)child.kill();});
    child.stderr.on('data',d=>{stderr+=String(d).slice(0,2500);});
    child.on('error',e=>{clearTimeout(timer);if(!finished){finished=true;reject(new Error('Python tidak dapat dijalankan: '+e.message));}});
    child.on('close',code=>{clearTimeout(timer);if(finished)return;finished=true;if(code!==0)return reject(new Error('Python gagal: '+stderr.slice(-700)));
      try{const data=JSON.parse(stdout.trim());if(data.error)return reject(new Error(data.error));resolve(data);}catch{reject(new Error('Respons prediksi Python tidak valid. '+stdout.slice(0,200)));}
    });
    child.stdin.on('error',()=>{});
    child.stdin.end(JSON.stringify(payload));
  });
}
