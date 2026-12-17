export const IDLE_MS=15*60_000;
export const WARNING_MS=60_000;
export function sessionState(lastActivity, now=Date.now()){
  const remaining=Number(lastActivity)+IDLE_MS-now;
  return !Number.isFinite(remaining)||remaining<=0?'expired':remaining<=WARNING_MS?'warning':'active';
}
