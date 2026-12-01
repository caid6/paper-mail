import {memo,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {X,ZoomIn,ZoomOut,Send,MessageSquare,FileText,LoaderCircle,Trash2,Square,Copy,Check} from 'lucide-react';
import {getDocument,GlobalWorkerOptions,TextLayer,type PDFPageProxy,type RenderTask} from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type {Paper} from './types';
import {api,paperPath,subscribeEvents} from './api';
import './paper-reading.css';
GlobalWorkerOptions.workerSrc=workerUrl;
export type DocumentState={
 download:{status:string;source?:string;file_url?:string;error?:string;handoff_url?:string;queue_position?:number|null;attempts?:{source:string;status:string;detail?:string}[]};
 document:{status:string;sha256?:string;page_count?:number;unreadable_pages?:number[];file_url?:string;error?:string};
 asking:boolean;
 pdf_environment_ready:boolean;
};
type Chat={id:number;question:string;answer:string;model:string;created_at:string};
// Keep every page's actual dimensions in the document flow; render pixels near the viewport.
const PdfPage=memo(function PdfPage({page,width,zoom,root}:{page:PDFPageProxy;width:number;zoom:number;root:HTMLDivElement}){
 const sheet=useRef<HTMLDivElement>(null),canvas=useRef<HTMLCanvasElement>(null),layer=useRef<HTMLDivElement>(null);
 const [near,setNear]=useState(false),[rendering,setRendering]=useState(true),[error,setError]=useState('');
 const base=page.getViewport({scale:1}),scale=Math.max(.15,(width-32)/base.width)*zoom,view=page.getViewport({scale});
 useEffect(()=>{
  const observer=new IntersectionObserver(entries=>setNear(entries[0].isIntersecting),{root,rootMargin:'100% 0px'});
  observer.observe(sheet.current!);return()=>observer.disconnect();
 },[root]);
 useEffect(()=>{
  if(!near||!canvas.current||!layer.current)return;
  let active=true,render:RenderTask|undefined,textLayer:TextLayer|undefined;
  const target=canvas.current,textContainer=layer.current;setRendering(true);setError('');
  const run=async()=>{
   const viewport=page.getViewport({scale}),ratio=window.devicePixelRatio||1;
   target.width=Math.floor(viewport.width*ratio);target.height=Math.floor(viewport.height*ratio);
   render=page.render({canvas:target,canvasContext:target.getContext('2d')!,viewport,transform:ratio!==1?[ratio,0,0,ratio,0,0]:undefined});
   await render.promise;if(!active)return;
   const textContent=await page.getTextContent();if(!active)return;
   textLayer=new TextLayer({textContentSource:textContent,container:textContainer,viewport});
   await textLayer.render();if(active)setRendering(false);
  };
  void run().catch(e=>{if(active){setError('第 '+page.pageNumber+' 页载入失败：'+e.message);setRendering(false);}});
  return()=>{active=false;render?.cancel();textLayer?.cancel();textContainer.replaceChildren();target.width=0;target.height=0;};
 },[page,near,scale]);
 return <div className="pdf-sheet" ref={sheet} data-page-number={page.pageNumber} role="region" aria-label={'PDF 第 '+page.pageNumber+' 页'} style={{width:view.width,height:view.height,'--total-scale-factor':scale} as React.CSSProperties}>
  {near&&<><canvas ref={canvas} style={{width:view.width,height:view.height}}/><div className="textLayer" ref={layer}/>{rendering&&<span className="pdf-loading" role="status"><LoaderCircle size={16} className="spin"/>正在载入第 {page.pageNumber} 页</span>}{error&&<p className="study-error" role="alert">{error}</p>}</>}
 </div>;
});
export default function PaperReading({paper,state,currentModel,aiConfigured,onClose}:{paper:Paper;state:DocumentState;currentModel:string;aiConfigured:boolean;onClose:()=>void}){
 const [docState,setDocState]=useState<DocumentState>(state);
 const [pages,setPages]=useState<PDFPageProxy[]>([]),[zoom,setZoom]=useState(1),[currentPage,setCurrentPage]=useState(1),[pageDraft,setPageDraft]=useState('1'),[pdfError,setPdfError]=useState(''),[busy,setBusy]=useState(false),[pendingQuestion,setPendingQuestion]=useState(''),[streamingAnswer,setStreamingAnswer]=useState(''),[error,setError]=useState(''),[question,setQuestion]=useState(''),[messages,setMessages]=useState<Chat[]>([]),[mobileTab,setMobileTab]=useState('pdf'),[selection,setSelection]=useState<{text:string;page:number}|null>(null),[copiedId,setCopiedId]=useState<number|null>(null);
 const [viewport,setViewport]=useState<HTMLDivElement|null>(null),[width,setWidth]=useState(700);
 const dialog=useRef<HTMLDivElement>(null),transcript=useRef<HTMLDivElement>(null),submitting=useRef(false),composing=useRef(false),composer=useRef<HTMLTextAreaElement>(null),abortRef=useRef<AbortController|null>(null),stickToBottom=useRef(true);
 const canAsk=aiConfigured&&docState.document.status==='ready';
 const pdfUrl=docState.document.file_url||docState.download.file_url!;
 useEffect(()=>{setDocState(state);},[state]);
 useEffect(()=>{setPageDraft(String(currentPage));},[currentPage]);
 useEffect(()=>{
  const previous=document.activeElement as HTMLElement,overflow=document.body.style.overflow;document.body.style.overflow='hidden';dialog.current?.focus();
  return()=>{abortRef.current?.abort();document.body.style.overflow=overflow;previous?.focus();};
 },[]);
 useEffect(()=>{
  if(!viewport)return;
  const observer=new ResizeObserver(entries=>{const w=entries[0]?.contentRect.width;if(w>0)setWidth(w);});observer.observe(viewport);
  return()=>observer.disconnect();
 },[viewport]);
 useEffect(()=>{
  const task=getDocument({url:pdfUrl,isEvalSupported:false,enableXfa:false});
  let active=true;setPdfError('');setPages([]);setCurrentPage(1);
  void task.promise.then(async doc=>{
   const all=await Promise.all(Array.from({length:doc.numPages},(_,i)=>doc.getPage(i+1)));
   if(active)setPages(all);
  }).catch(e=>{if(active)setPdfError('PDF 载入失败：'+e.message);});
  return()=>{active=false;void task.destroy();};
 },[paper.id,pdfUrl]);
 useEffect(()=>{
  let active=true;
  const load=async()=>{
   try{
    const [history,status]=await Promise.all([api<{messages:Chat[]}>(paperPath(paper.id)+'/chat'),api<DocumentState>(paperPath(paper.id)+'/document')]);
    if(!active)return;
    setMessages(history.messages);
    setDocState(status);
    if(!submitting.current)setBusy(status.asking);
   }catch(e:any){if(active)setError(e.message);}
  };
  void load();
  const unsub=subscribeEvents(ev=>{
   if(ev.type==='document'&&(!ev.paperId||ev.paperId===paper.id)){
    void api<DocumentState>(paperPath(paper.id)+'/document').then(status=>{
     if(!active)return;
     setDocState(status);
     if(!submitting.current)setBusy(status.asking);
    }).catch(()=>{});
   }
  });
  return()=>{active=false;unsub();};
 },[paper.id]);
 useEffect(()=>{
  if(stickToBottom.current&&transcript.current){
   transcript.current.scrollTop=transcript.current.scrollHeight;
  }
 },[messages.length,busy,streamingAnswer]);
 function syncCurrentPage(){
  if(!viewport)return;
  const top=viewport.getBoundingClientRect().top+40;
  const sheets=viewport.querySelectorAll<HTMLElement>('.pdf-sheet[data-page-number]');
  let activePage=1;
  for(const sheet of sheets){
   if(sheet.getBoundingClientRect().top<=top)activePage=Number(sheet.dataset.pageNumber)||activePage;
   else break;
  }
  setCurrentPage(activePage);
 }
 function jumpToPage(targetPage:number){
  if(!viewport||!pages.length)return;
  const clamped=Math.max(1,Math.min(pages.length,targetPage));
  const el=viewport.querySelector<HTMLElement>(`.pdf-sheet[data-page-number="${clamped}"]`);
  el?.scrollIntoView({behavior:'smooth',block:'start'});
  setCurrentPage(clamped);
  setPageDraft(String(clamped));
 }
 async function ask(text=question){
  if(!text.trim()||busy||submitting.current||!canAsk)return;
  const controller=new AbortController();
  abortRef.current=controller;
  submitting.current=true;
  stickToBottom.current=true;
  setBusy(true);setPendingQuestion(text);setStreamingAnswer('');setError('');setQuestion('');setSelection(null);
  try{
   const res=await fetch('/api'+paperPath(paper.id)+'/chat/stream',{
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify({question:text}),
    signal:controller.signal,
   });
   const contentType=res.headers.get('content-type')||'';
   if(!res.ok||contentType.includes('application/json')){
    const data=await res.json().catch(()=>({}));
    throw new Error(data.error||'请求失败');
   }
   if(!res.body)throw new Error('流式响应不可用');
   const reader=res.body.getReader();
   const decoder=new TextDecoder();
   let buffer='';
   let eventName='message';
   let dataLines:string[]=[];
   const dispatch=()=>{
    if(!dataLines.length){eventName='message';return;}
    const raw=dataLines.join('\n');
    dataLines=[];
    let parsed:any={};
    try{parsed=JSON.parse(raw);}catch{}
    if(eventName==='delta'&&typeof parsed.text==='string'){
     setStreamingAnswer(prev=>prev+parsed.text);
    }else if(eventName==='done'&&Array.isArray(parsed.messages)){
     setMessages(parsed.messages);
     setStreamingAnswer('');
    }else if(eventName==='error'){
     throw new Error(parsed.error||'回答生成失败');
    }
    eventName='message';
   };
   while(true){
    const {done,value}=await reader.read();
    if(done)break;
    buffer+=decoder.decode(value,{stream:true});
    let nl:number;
    while((nl=buffer.indexOf('\n'))>=0){
     const line=buffer.slice(0,nl).replace(/\r$/,'');
     buffer=buffer.slice(nl+1);
     if(line===''){dispatch();continue;}
     if(line.startsWith('event:'))eventName=line.slice(6).trim();
     else if(line.startsWith('data:'))dataLines.push(line.slice(5).trimStart());
    }
   }
   if(buffer.trim()){
    for(const rawLine of buffer.split('\n')){
     const line=rawLine.replace(/\r$/,'');
     if(line===''){dispatch();continue;}
     if(line.startsWith('event:'))eventName=line.slice(6).trim();
     else if(line.startsWith('data:'))dataLines.push(line.slice(5).trimStart());
    }
    dispatch();
   }
  }catch(e:any){
   if(e?.name!=='AbortError'){
    setError(e.message||'回答失败');
    setQuestion(draft=>draft||text);
   }else{
    setQuestion(draft=>draft||text);
   }
  }finally{
   abortRef.current=null;
   submitting.current=false;
   setBusy(false);
   setPendingQuestion('');
   setStreamingAnswer('');
   composer.current?.focus();
  }
 }
 async function copyAnswer(message:Chat){
  try{
   await navigator.clipboard.writeText(message.answer);
   setCopiedId(message.id);
   setTimeout(()=>setCopiedId(id=>id===message.id?null:id),1500);
  }catch{}
 }
 const totalPages=pages.length||docState.document.page_count||0;
 return createPortal(<div className={'paper-study mobile-'+mobileTab} role="dialog" aria-modal="true" aria-labelledby="study-title" ref={dialog} tabIndex={-1}
  onKeyDown={e=>{
   if(e.key==='Escape'){e.stopPropagation();onClose();}
   if(e.key==='Tab'){
    const nodes=[...dialog.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input,textarea,a')].filter(x=>x.getClientRects().length);
    if(e.shiftKey&&(document.activeElement===nodes[0]||document.activeElement===dialog.current)){e.preventDefault();nodes.at(-1)?.focus();}
    else if(!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0]?.focus();}
   }
  }}>
  <header className="study-header"><FileText size={20}/><div><span>全文阅读</span><h2 id="study-title">{paper.title_zh||paper.digest?.title_zh||paper.title}</h2></div><button className="icon-button" aria-label="关闭全文阅读" onClick={onClose}><X size={22}/></button></header>
  <nav className="study-mobile-tabs"><button className={mobileTab==='pdf'?'active':''} onClick={()=>setMobileTab('pdf')}>PDF 原文</button><button className={mobileTab==='chat'?'active':''} onClick={()=>setMobileTab('chat')}>AI 问答</button></nav>
  <div className="study-layout">
   <section className="study-pdf" aria-label="PDF 原文">
    <div className="pdf-controls">
     {totalPages>0?<label className="pdf-page-jump">第 <input type="number" aria-label="跳转页码" min={1} max={totalPages} value={pageDraft} onChange={e=>setPageDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}} onBlur={()=>{const n=Number(pageDraft);if(Number.isInteger(n)&&n>=1&&n<=totalPages)jumpToPage(n);else setPageDraft(String(currentPage));}}/> / {totalPages} 页</label>:<span>— 页</span>}
     <span className="pdf-control-spacer"/><button className="icon-button" aria-label="缩小 PDF" disabled={zoom<=.5} onClick={()=>setZoom(Math.max(.5,zoom-.25))}><ZoomOut size={17}/></button><button className="text-button" onClick={()=>setZoom(1)} title="适合宽度">{Math.round(zoom*100)}%</button><button className="icon-button" aria-label="放大 PDF" disabled={zoom>=3} onClick={()=>setZoom(Math.min(3,zoom+.25))}><ZoomIn size={17}/></button>
    </div>
    <div className="pdf-viewport" ref={setViewport} aria-label="连续滚动阅读 PDF" tabIndex={0}
     onScroll={syncCurrentPage}
     onWheel={e=>{if(e.ctrlKey||e.metaKey){e.preventDefault();setZoom(z=>Number(Math.min(3,Math.max(.5,z+(e.deltaY<0?.15:-.15))).toFixed(2)));}}}
     onMouseUp={()=>{
      const selected=window.getSelection(),element=selected?.anchorNode?.parentElement,sheet=element?.closest<HTMLElement>('[data-page-number]');
      if(sheet&&viewport?.contains(sheet)){const text=selected!.toString().trim().slice(0,2500);setSelection(text?{text,page:Number(sheet.dataset.pageNumber)}:null);}
     }}>
     {pdfError&&<p role="alert" className="study-error">{pdfError}</p>}{!pages.length&&!pdfError&&<span className="pdf-document-loading" role="status"><LoaderCircle className="spin" size={16}/>正在打开 PDF</span>}
     {viewport&&pages.map(page=><PdfPage key={page.pageNumber} page={page} width={width} zoom={zoom} root={viewport}/>)}
    </div>
   </section>
   <aside className="study-chat" aria-label="文献 AI 问答">
    <div className="chat-heading"><div><MessageSquare size={17}/><strong>和 AI 一起读</strong></div><button className="icon-button" aria-label="清空本篇对话" disabled={busy||!messages.length} onClick={async()=>{if(!window.confirm('清空本篇 PDF 的对话记录？'))return;try{await api(paperPath(paper.id)+'/chat/reset','POST');setMessages([]);}catch(e:any){setError(e.message);}}}><Trash2 size={15}/></button></div>
    <div className="chat-provenance">{currentModel}</div>
    <div className="chat-transcript" role="log" aria-label="问答记录" ref={transcript} onScroll={()=>{const el=transcript.current;if(el)stickToBottom.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;}}>
     {!messages.length&&!busy&&<div className="chat-welcome"><h3>想了解这篇论文的什么？</h3><p>可以问方法、结论，也可以聊聊你的研究想法。</p>{['这篇论文的核心问题和主要发现是什么？','请梳理研究设计、数据来源和验证方法。','这篇研究对我的课题有什么启发？'].map(q=><button key={q} disabled={!canAsk} onClick={()=>void ask(q)}>{q}</button>)}</div>}
     {messages.map(message=><article className="chat-turn" key={message.id}><div className="chat-question">{message.question}</div><div className="chat-answer"><Markdown remarkPlugins={[remarkGfm]} components={{a:({children,...props})=><a {...props} target="_blank" rel="noreferrer">{children}</a>,img:({alt})=><span>{alt}</span>}}>{message.answer}</Markdown><div className="chat-answer-footer"><small>{message.model}</small><button type="button" className="icon-button" aria-label="复制回答" title="复制回答" onClick={()=>void copyAnswer(message)}>{copiedId===message.id?<Check size={13}/>:<Copy size={13}/>}</button></div></div></article>)}
     {busy&&<div className="chat-pending">{pendingQuestion&&<div className="chat-question">{pendingQuestion}</div>}{streamingAnswer?<div className="chat-answer"><Markdown remarkPlugins={[remarkGfm]} components={{a:({children,...props})=><a {...props} target="_blank" rel="noreferrer">{children}</a>,img:({alt})=><span>{alt}</span>}}>{streamingAnswer}</Markdown><span className="streaming-cursor" aria-hidden="true"/></div>:<p className="chat-waiting" role="status"><LoaderCircle size={16} className="spin"/>正在思考…</p>}</div>}
    </div>
    {error&&<p className="study-error" role="alert">{error}</p>}
    {!canAsk&&<p className="study-error">{docState.document.status==='environment_required'?'PDF 处理组件未就绪，请重启 Paper-mail。':!aiConfigured?'在「API 与模型」配置文字模型后即可提问。':docState.document.status==='error'?'全文文本解析失败。':'全文文本解析完成后即可提问。'}</p>}
    {canAsk&&<form className="chat-composer" onSubmit={e=>{e.preventDefault();void ask();}}>
     {selection&&<div className="selection-actions"><button className="selection-question" type="button" disabled={busy} onClick={()=>{const text='请解释 PDF 第 '+selection.page+' 页这段原文：\n'+selection.text;setMobileTab('chat');void ask(text);}}>解释选中文字</button><button className="selection-question" type="button" disabled={busy} onClick={()=>{const text='请将 PDF 第 '+selection.page+' 页这段原文准确翻译为简体中文：\n'+selection.text;setMobileTab('chat');void ask(text);}}>翻译选中文字</button></div>}
     <textarea ref={composer} aria-label="向 AI 提问" maxLength={3000} value={question} onChange={e=>setQuestion(e.target.value)} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} placeholder="向这篇论文提问…" onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!composing.current&&!e.nativeEvent.isComposing&&e.keyCode!==229){e.preventDefault();void ask();}}}/>
     <div><small>Enter 发送 · Shift+Enter 换行</small>{busy?<button className="button secondary stop-button" type="button" onClick={()=>abortRef.current?.abort()}><Square size={13}/>停止生成</button>:<button className="button primary" disabled={!question.trim()||docState.document.status!=='ready'} type="submit" aria-label="发送文献问题"><Send size={16}/>发送</button>}</div>
    </form>}
   </aside>
  </div>
 </div>,document.body);
}
