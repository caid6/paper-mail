import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,ArrowLeft,Archive,Star,Mail,Check,ChevronLeft,ChevronRight,BookOpen,Images,FileText,NotebookPen,AlertCircle,LoaderCircle,Copy,Info,CheckCircle2,Tag} from 'lucide-react';
import type {Paper} from './types';
import {api,formatBibtex,paperPath} from './api';
import {JournalBadge} from './JournalBadge';
import {DownloadPaper} from './DownloadPaper';
import {formatDate} from './dates';
import {DigestProvenance} from './DigestProvenance';
import {Figures} from './Figures';
export function Reader({paper,timezone,aiConfigured,currentModel,onPatch,onEditTopics,onBack,onStep,canPrev,canNext,notify,onSettings}:{paper:Paper|null;timezone?:string;aiConfigured:boolean;currentModel:string;onPatch:(id:string,data:unknown)=>Promise<boolean>;onEditTopics:()=>void;onBack:()=>void;onStep:(d:number)=>void;canPrev:boolean;canNext:boolean;notify:(s:string)=>void;onSettings:()=>void}){
 const [tab,setTab]=useState('digest'),[note,setNote]=useState(''),[saving,setSaving]=useState(false),[autoSavedAt,setAutoSavedAt]=useState(0),[authors,setAuthors]=useState(false);
 const activePaperRef=useRef<{id:string;note:string}|null>(null);
 const draftRef=useRef('');
 const noteDirty=Boolean(paper&&note!==(paper.note||''));
 draftRef.current=note;
 useEffect(()=>{
  const prev=activePaperRef.current;
  if(prev&&prev.id!==paper?.id&&draftRef.current!==prev.note){
   void onPatch(prev.id,{note:draftRef.current});
  }
  activePaperRef.current=paper?{id:paper.id,note:paper.note||''}:null;
  setTab('digest');setAuthors(false);setAutoSavedAt(0);setNote(paper?.note||'');
 },[paper?.id]);
 useEffect(()=>{
  if(paper&&activePaperRef.current?.id===paper.id){
   const serverNote=paper.note||'';
   if(draftRef.current===activePaperRef.current.note)setNote(serverNote);
   activePaperRef.current.note=serverNote;
  }
 },[paper?.note]);
 useEffect(()=>{
  if(!paper||!noteDirty||saving)return;
  const targetId=paper.id,targetNote=note;
  const timer=setTimeout(async()=>{
   setSaving(true);
   if(await onPatch(targetId,{note:targetNote}))setAutoSavedAt(Date.now());
   setSaving(false);
  },1000);
  return()=>clearTimeout(timer);
 },[paper?.id,note,noteDirty,saving,onPatch]);
 async function copy(){if(!paper)return;try{await navigator.clipboard.writeText(`${paper.authors.join(', ')}. ${paper.title} ${paper.journal}. ${paper.publication_date}. ${paper.url}`);notify('引用信息已复制');}catch{notify('复制失败，请在原始记录中复制引用');}}
 async function copyBibtex(){if(!paper)return;try{await navigator.clipboard.writeText(formatBibtex(paper));notify('BibTeX 引用已复制');}catch{notify('复制失败，请稍后重试');}}
 return <section className="reader-panel" aria-label="论文阅读区">
  <div className="reader-toolbar"><button className="icon-button mobile-back" aria-label="返回论文列表" onClick={onBack}><ArrowLeft size={19}/></button>{paper?<><button className={'read-state '+(!paper.is_read?'unread':'')} onClick={()=>void onPatch(paper.id,{is_read:!paper.is_read})} aria-label={paper.is_read?'标为未读':'标为已读'}>{paper.is_read?<CheckCircle2 size={15}/>:<Mail size={15}/>}<span>{paper.is_read?'已读':'未读'}</span></button><div className="toolbar-rule"/><button className={'icon-button '+(paper.starred?'is-starred':'')} aria-label={paper.starred?'取消收藏':'收藏论文'} title="收藏" onClick={()=>void onPatch(paper.id,{starred:!paper.starred})}><Star size={18} fill={paper.starred?'currentColor':'none'}/></button><button className="icon-button" aria-label={paper.archived?'移回收件箱':'归档论文'} title={paper.archived?'移回收件箱':'归档'} onClick={()=>void onPatch(paper.id,{archived:!paper.archived})}><Archive size={18}/></button><button className="icon-button" aria-label="复制论文引用" title="复制引用" onClick={copy}><Copy size={17}/></button></>:<span className="toolbar-caption">论文阅读</span>}<div className="reader-step"><button className="icon-button" aria-label="上一篇论文" disabled={!canPrev} onClick={()=>onStep(-1)}><ChevronLeft size={18}/></button><button className="icon-button" aria-label="下一篇论文" disabled={!canNext} onClick={()=>onStep(1)}><ChevronRight size={18}/></button></div></div>
  {paper?<div className="reader-scroll" key={paper.id}>
   <header className="paper-heading"><div className="paper-kicker"><span className="journal-name">{paper.journal||(paper.source==='manual-pdf'?'本地 PDF':'预印本')}</span><JournalBadge paper={paper}/></div><h1>{paper.title_zh||paper.title}</h1>{paper.title_zh?<p className="original-title">{paper.title}</p>:aiConfigured&&paper.title_status==='error'&&<div className="title-translation-error"><span>{paper.title_error||'中文题名生成失败'}</span><button className="text-button" onClick={async()=>{try{await api(paperPath(paper.id)+'/title/retry','POST');notify('已重新安排中文题名翻译');}catch(e:any){notify(e.message);}}}>重新翻译</button></div>}<div className="authors-line"><span>{(authors?paper.authors:paper.authors.slice(0,3)).join(', ')}</span>{paper.authors.length>3&&<button onClick={()=>setAuthors(!authors)}>{authors?'收起':`等 ${paper.authors.length} 位作者`}</button>}</div><div className="metadata-line">{paper.publication_date&&<time dateTime={paper.publication_date}>发表 {formatDate(paper.publication_date,timezone)}</time>}{paper.pmid&&<span>PMID {paper.pmid}</span>}{paper.doi&&<a href={'https://doi.org/'+paper.doi.split('/').map(encodeURIComponent).join('/')} target="_blank" rel="noreferrer">DOI<ArrowUpRight size={12}/></a>}</div><div className="heading-tags">{paper.subscriptions.map(s=><span className="topic-tag" key={s.id} style={{'--tag-color':s.color} as React.CSSProperties}>{s.name}</span>)}<button className="paper-topic-edit" type="button" aria-label={paper.subscriptions.length ? "编辑标签" : "添加标签"} title={paper.subscriptions.length ? "编辑标签" : "添加标签"} onClick={onEditTopics}>
    <Tag size={14}/>
   </button></div><div className="paper-links">{['pubmed','crossref','manual-pdf'].includes(paper.source)&&<DownloadPaper key={paper.id} paper={paper} currentModel={currentModel} aiConfigured={aiConfigured}/>}{paper.pmid&&<a className="button ghost" href={paper.url} target="_blank" rel="noreferrer">PubMed<ArrowUpRight size={15}/></a>}{(paper.full_text_url||paper.url)&&<a className="text-button" href={paper.full_text_url||paper.url} target="_blank" rel="noreferrer">出版社全文<ArrowUpRight size={13}/></a>}</div></header>
   <div className="reading-tabs" role="tablist" aria-label="阅读内容">{[{id:'digest',label:'中文导读',icon:BookOpen},{id:'figures',label:'图文解读',icon:Images},{id:'abstract',label:'原文摘要',icon:FileText},{id:'notes',label:'笔记',icon:NotebookPen}].map(t=><button key={t.id} role="tab" aria-selected={tab===t.id} onClick={()=>setTab(t.id)}><t.icon size={16}/>{t.label}{t.id==='notes'&&paper.note&&<i/>}</button>)}</div>
   <div className="reader-content" role="tabpanel">
    {tab==='digest'?(paper.digest?<><DigestProvenance paper={paper} currentModel={currentModel} notify={notify}/><div className="summary-box"><div className="section-eyebrow"><BookOpen size={16}/>{paper.source==='manual-pdf'?'全文导读':'摘要导读'}<span>{paper.source==='manual-pdf'?'基于本地 PDF 全文':'基于作者摘要'}</span></div><p>{paper.digest.summary}</p></div><div className="explain-section"><span className="section-number">01</span><div><h2>研究解决什么问题</h2><p>{paper.digest.problem}</p></div></div><div className="explain-section"><span className="section-number">02</span><div><h2>研究设计与核心方法</h2><p>{paper.digest.method}</p></div></div><div className="explain-section"><span className="section-number">03</span><div><h2>主要发现</h2><ul className="findings">{paper.digest.findings.map((f,i)=><li key={i}><span>{i+1}</span><p>{f}</p></li>)}</ul></div></div><div className="evidence-box"><h2><Info size={16}/>证据边界与核查要点</h2><ul>{paper.digest.limitations.map((f,i)=><li key={i}>{f}</li>)}</ul></div><div className="advice"><BookOpen size={19}/><div><strong>阅读建议</strong><p>{paper.digest.reading_advice}</p></div></div></>:paper.digest_status==='unconfigured'?<div className="empty-state"><BookOpen size={30}/><h2>配置模型后生成中文导读</h2><p>你可以先阅读作者的原文摘要。</p><button className="button primary" onClick={onSettings}>配置模型</button></div>:<div className="empty-state">{paper.digest_status==='error'?<AlertCircle size={32}/>:<LoaderCircle className="spin" size={30}/>}<h2>{paper.digest_status==='error'?'导读生成失败':paper.digest_status==='unavailable'?'暂无作者摘要':'中文导读准备中'}</h2><p>{paper.digest_error||'你可以先查看原文摘要或阅读全文。'}</p>{paper.digest_status==='error'&&<button className="button primary" onClick={async()=>{try{await api(paperPath(paper.id)+'/digest','POST');notify('已重新加入生成队列');}catch(e:any){notify(e.message);onSettings();}}}>重新生成</button>}</div>):tab==='figures'?<Figures key={paper.id} paper={paper} notify={notify} onSettings={onSettings}/>:tab==='abstract'?<div className="abstract-content"><div className="section-eyebrow">ABSTRACT<span>作者原文</span></div><p>{paper.abstract||'暂无作者摘要，可打开全文阅读。'}</p><div className="citation"><h3>引用信息</h3><p>{paper.authors.join(', ')}. {paper.title} {paper.journal}. {paper.publication_date}.</p><div className="citation-actions"><button className="text-button" onClick={copy}><Copy size={14}/>复制引用</button><button className="text-button" onClick={copyBibtex}><Copy size={14}/>复制 BibTeX</button></div></div></div>:<div className="notes-content"><label className="sr-only" htmlFor="paper-note">论文笔记</label><textarea id="paper-note" maxLength={20000} value={note} onChange={e=>setNote(e.target.value)} onBlur={()=>{if(paper&&note!==(paper.note||'')&&!saving){setSaving(true);void onPatch(paper.id,{note}).then(ok=>{if(ok)setAutoSavedAt(Date.now());setSaving(false);});}}} placeholder="写下你的笔记…"/><div className="note-actions"><span>{note.length} / 20000 字 · {saving?'正在保存…':noteDirty?'待保存':autoSavedAt?'已自动保存':'已同步'}</span><button className="button primary" disabled={saving||!noteDirty} onClick={async()=>{setSaving(true);if(await onPatch(paper.id,{note})){setAutoSavedAt(Date.now());notify('笔记已保存');}setSaving(false);}}>{saving?<LoaderCircle className="spin" size={15}/>:<Check size={15}/>}保存笔记</button></div></div>}
   </div>
  </div>:<div className="reader-empty"><div className="reader-empty-icon"><BookOpen size={37} strokeWidth={1.5}/></div><h2>选择一篇文献</h2><p>在这里阅读导读、摘要与全文。</p></div>}
 </section>;
}
