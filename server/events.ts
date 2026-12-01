import type {Response} from 'express';

export type ServerEventType='library'|'paper'|'figures'|'document'|'sync';

const clients=new Set<Response>();
let heartbeatTimer:ReturnType<typeof setInterval>|undefined;

function startHeartbeat(){
  if(heartbeatTimer)return;
  heartbeatTimer=setInterval(()=>{
    for(const res of clients){
      if(res.writableEnded||res.destroyed){clients.delete(res);continue;}
      try{res.write(': ping\n\n');}catch{clients.delete(res);}
    }
    if(clients.size===0)stopHeartbeat();
  },25000);
  heartbeatTimer.unref();
}

function stopHeartbeat(){
  if(!heartbeatTimer)return;
  clearInterval(heartbeatTimer);
  heartbeatTimer=undefined;
}

export function subscribeEvents(res:Response){
  res.setHeader('Content-Type','text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control','no-cache, no-transform');
  res.setHeader('Connection','keep-alive');
  res.setHeader('X-Accel-Buffering','no');
  res.flushHeaders?.();
  res.write(': connected\n\n');
  clients.add(res);
  startHeartbeat();
  const cleanup=()=>{
    clients.delete(res);
    if(clients.size===0)stopHeartbeat();
  };
  res.on('close',cleanup);
  res.on('error',cleanup);
}

export function emitEvent(type:ServerEventType,paperId?:string){
  if(clients.size===0)return;
  const payload=`event: update\ndata: ${JSON.stringify({type,paperId:paperId||null,ts:Date.now()})}\n\n`;
  for(const res of clients){
    if(res.writableEnded||res.destroyed){clients.delete(res);continue;}
    try{res.write(payload);}catch{clients.delete(res);}
  }
  if(clients.size===0)stopHeartbeat();
}

export function closeAllEventStreams(){
  stopHeartbeat();
  for(const res of clients){
    try{if(!res.writableEnded)res.end();}catch{}
  }
  clients.clear();
}
