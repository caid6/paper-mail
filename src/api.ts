import type {Paper} from './types';

export async function api<T=any>(url:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
 const res=await fetch('/api'+url,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,signal});
 const data=await res.json();
 if(!res.ok)throw new Error(data.error||'请求失败');
 return data;
}

export const paperPath=(id:string)=>'/papers/'+encodeURIComponent(id);

export type ServerEvent={type:string;paperId?:string|null;ts:number};
type EventListener=(event:ServerEvent)=>void;
const eventListeners=new Set<EventListener>();
let sharedEvents:EventSource|null=null;

export function subscribeEvents(listener:EventListener):()=>void{
 eventListeners.add(listener);
 if(!sharedEvents&&typeof EventSource!=='undefined'){
  sharedEvents=new EventSource('/api/events');
  sharedEvents.addEventListener('update',raw=>{
   try{
    const parsed=JSON.parse((raw as MessageEvent).data) as ServerEvent;
    for(const fn of eventListeners)fn(parsed);
   }catch{}
  });
 }
 return ()=>{
  eventListeners.delete(listener);
  if(eventListeners.size===0&&sharedEvents){
   sharedEvents.close();
   sharedEvents=null;
  }
 };
}

export function formatBibtex(paper:Pick<Paper,'id'|'pmid'|'title'|'authors'|'journal'|'publication_date'|'published'|'doi'|'url'>):string{
 const year=(paper.publication_date||paper.published||'').slice(0,4);
 const firstAuthor=(paper.authors[0]||'paper').split(/[\s,]+/).filter(Boolean).pop()||'paper';
 const key=`${firstAuthor.toLowerCase().replace(/[^a-z0-9]/g,'')||'paper'}${year||'nd'}_${(paper.pmid||paper.id.replace(/[^a-zA-Z0-9]/g,'')).slice(0,12)}`;
 const esc=(value:string)=>value.replace(/\\/g,'\\\\').replace(/[{}]/g,m=>'\\'+m);
 const fields=[
  ['title',`{${esc(paper.title)}}`],
  ...(paper.authors.length?[['author',paper.authors.map(esc).join(' and ')]]:[]),
  ...(paper.journal?[['journal',esc(paper.journal)]]:[]),
  ...(year?[['year',year]]:[]),
  ...(paper.doi?[['doi',paper.doi]]:[]),
  ...(paper.pmid?[['pmid',paper.pmid]]:[]),
  ...(paper.url?[['url',paper.url]]:[]),
 ].map(([k,v])=>`  ${k} = {${v}}`).join(',\n');
 return `@article{${key},\n${fields}\n}`;
}
