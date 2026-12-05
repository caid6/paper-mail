import {useState,useEffect,useRef} from 'react';
import {X,Check,Plus,Trash2,Sparkles,Search,ChevronRight,LoaderCircle,Settings,Clock,Download,Eye,EyeOff,PlugZap,KeyRound,CheckCircle2,AlertCircle,ArrowUpRight,RefreshCw,FileText,Filter} from 'lucide-react';
import {api} from './api';
import {formatDate} from './dates';
import {LibraryPreferences} from './LibraryPreferences';
import {InstitutionSettings} from './InstitutionSettings';
import {StorageSettings} from './StorageSettings';
import type {State,Subscription,SearchPlan} from './types';
export function Modal({title,subtitle,onClose,children,wide=false,closeable=true}:{title:string;subtitle:string;onClose:()=>void;children:React.ReactNode;wide?:boolean;closeable?:boolean}){
 const ref=useRef<HTMLDivElement>(null);useEffect(()=>{const before=document.activeElement as HTMLElement;(ref.current?.querySelector<HTMLElement>('[data-initial-focus]')||ref.current)?.focus();const fn=(e:KeyboardEvent)=>{if(closeable&&e.key==='Escape')onClose();};window.addEventListener('keydown',fn);return()=>{before?.focus();window.removeEventListener('keydown',fn);};},[onClose,closeable]);
 return <div className="modal-backdrop" onMouseDown={e=>{if(closeable&&e.target===e.currentTarget)onClose();}}><div className={'modal '+(wide?'wide':'')} ref={ref} role="dialog" aria-modal="true" aria-labelledby="modal-title" tabIndex={-1} onKeyDown={e=>{if(e.key==='Tab'){const els=[...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled),a,input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')].filter(x=>x.getClientRects().length);if(!els.length)return;const first=els[0],last=els[els.length-1];if(e.shiftKey&&(document.activeElement===first||document.activeElement===ref.current)){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}}}><header className="modal-heading"><div><h2 id="modal-title">{title}</h2><p>{subtitle}</p></div>{closeable&&<button className="icon-button" aria-label="关闭窗口" onClick={onClose}><X size={21}/></button>}</header>{children}</div></div>;
}
function ModelField({label,value,models,onChange,disabled}:{label:string;value:string;models:string[];onChange:(value:string)=>void;disabled:boolean}){
 const [manual,setManual]=useState(false),[filter,setFilter]=useState('');
 const options=models.filter(name=>name.toLowerCase().includes(filter.trim().toLowerCase()));
 return <div className="field model-field"><span className="model-field-label">{label}</span>{manual?<input aria-label={label} disabled={disabled} value={value} onChange={e=>onChange(e.target.value)} placeholder="例如 gpt-4o-mini"/>:<select aria-label={label} disabled={disabled} value={value} onChange={e=>onChange(e.target.value)}><option value={value}>{value ? (models.includes(value) ? value : `${value}（当前设置）`) : '选择模型'}</option>{options.filter(name=>name!==value).map(name=><option key={name} value={name}>{name}</option>)}</select>}<div className="model-field-tools">{!manual&&<input aria-label={`筛选${label}`} type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="筛选模型名称"/>}<button type="button" className="text-button" disabled={disabled} onClick={()=>setManual(!manual)}>{manual?'从列表选择':'手动输入 ID'}</button></div></div>;
}
export function SettingsPanel({state,onSaved,notify,initialTab='api'}:{state:State;onSaved:()=>Promise<void>;notify:(s:string)=>void;initialTab?:string}){
 const [tab,setTab]=useState(initialTab),[provider,setProvider]=useState(state.ai.provider),[base,setBase]=useState(state.ai.base_url),[model,setModel]=useState(state.ai.model),[figureModel,setFigureModel]=useState(state.ai.figure_model),[key,setKey]=useState(''),[showKey,setShowKey]=useState(false),[models,setModels]=useState<string[]>([]),[busy,setBusy]=useState(''),[error,setError]=useState(''),[test,setTest]=useState('');
 const [time,setTime]=useState(state.settings.time),[zone,setZone]=useState(state.settings.timezone),[count,setCount]=useState(Number(state.settings.per_topic)),[auto,setAuto]=useState(state.settings.auto_sync==='true');
 const payload=()=>({provider,base_url:base,model,figure_model:figureModel,key:key||undefined});
 const configChanged=provider!==state.ai.provider||base.replace(/\/$/,'')!==state.ai.base_url.replace(/\/$/,'')||model!==state.ai.model||figureModel!==state.ai.figure_model||!!key;
 function edit(){setError('');setTest('');}
 const modelRequest=useRef<AbortController|null>(null),modelSequence=useRef(0);
 function clearModels(){modelSequence.current++;modelRequest.current?.abort();setModels([]);setBusy(current=>current==='models'?'':current);}
 async function loadModels(){const seq=++modelSequence.current;modelRequest.current?.abort();const controller=new AbortController();modelRequest.current=controller;setBusy('models');setError('');try{const d=await api<{models:string[]}>('/ai/models','POST',{provider,base_url:base,key:key||undefined},controller.signal);if(seq===modelSequence.current){setModels(d.models);notify(`已读取 ${d.models.length} 个可用模型`);}}catch(e:any){if(!controller.signal.aborted&&seq===modelSequence.current)setError(e.message);}finally{if(seq===modelSequence.current)setBusy('');}}
 useEffect(()=>{if(tab==='api'&&state.ai.configured)void loadModels();return()=>{modelSequence.current++;modelRequest.current?.abort();};},[tab,state.ai.configured]);
 async function check(){setBusy('test');setError('');setTest('');const started=Date.now();try{const result=await api<{image_input:boolean}>('/ai/test','POST',payload());setTest(`${model} 文字调用成功；${figureModel} 图像调用${result.image_input?'成功':'失败'} · ${((Date.now()-started)/1000).toFixed(1)} 秒`);}catch(e:any){setError(e.message);}finally{setBusy('');}}
 async function save(){setBusy('save');setError('');try{if(tab==='api'){const saved=await api<{config:{base_url:string}}>('/ai','PUT',payload());setBase(saved.config.base_url);setKey('');setTest(`${model} 文字与 ${figureModel} 图像调用均已验证`);}else await api('/settings','PUT',{time,timezone:zone,per_topic:count,auto_sync:auto});await onSaved();notify(tab==='api'?'模型已验证并保存':'设置已保存');}catch(e:any){setError(e.message);}finally{setBusy('');}}
 return <div className="settings-layout"><nav className="modal-nav" aria-label="设置分类">{[{id:'delivery',label:'每日推送',icon:Clock},{id:'library',label:'文献筛选',icon:Filter},{id:'api',label:'API 与模型',icon:PlugZap},{id:'data',label:'数据与导出',icon:Download}].map(t=><button key={t.id} onClick={()=>{setTab(t.id);setError('');}} className={tab===t.id?'active':''}><t.icon size={17}/>{t.label}</button>)}</nav><div className="settings-content">
 {tab==='library'?<LibraryPreferences state={state} onSaved={onSaved} notify={notify}/>:tab==='api'?<><div className="settings-section-title"><div><h3>模型连接</h3><p>用于中文导读、检索词生成和图文解读。</p></div><span className={'status-pill '+(!configChanged&&state.ai.configured?'success':'')}>{configChanged?'尚未保存':state.ai.configured?'已配置密钥':'尚未配置'}</span></div>{!state.ai.configured&&<div className="form-hint"><PlugZap size={16}/><p>连接 AI 模型是 Paper-mail 初始化的必需步骤。</p></div>}<label className="field">服务类型<select aria-label="模型服务" disabled={!!busy&&busy!=='models'} value={provider} onChange={e=>{setProvider(e.target.value);setBase(e.target.value==='gemini'?'https://generativelanguage.googleapis.com/v1beta':'');clearModels();edit();}}><option value="compatible">OpenAI 兼容接口</option><option value="gemini">Google Gemini</option></select></label><label className="field">API 服务地址<input type="url" aria-label="API 服务地址" disabled={!!busy&&busy!=='models'} value={base} onChange={e=>{setBase(e.target.value);clearModels();edit();}}/><small>可填写服务根地址（自动使用 /v1）或完整基础地址，例如 https://api.example.com/v1。</small></label><label className="field">API Key<div className="secret-input"><input aria-label="API Key" disabled={!!busy&&busy!=='models'} autoComplete="off" type={showKey?'text':'password'} value={key} onChange={e=>{setKey(e.target.value);clearModels();edit();}} placeholder={state.ai.configured?'已保存 · 留空保留当前密钥':'输入所选服务的密钥'}/><button type="button" aria-label={showKey?'隐藏密钥':'显示密钥'} onClick={()=>setShowKey(!showKey)}>{showKey?<EyeOff size={17}/>:<Eye size={17}/>}</button></div><small>密钥仅保存在本机服务端；切换服务地址时请填写对应密钥。</small></label><div className="model-fields"><ModelField label="文字模型" value={model} models={models} disabled={!!busy&&busy!=='models'} onChange={value=>{setModel(value);edit();}}/><ModelField label="图文解读模型" value={figureModel} models={models} disabled={!!busy&&busy!=='models'} onChange={value=>{setFigureModel(value);edit();}}/></div><div className="api-actions"><button className="button secondary" disabled={!!busy} onClick={loadModels}>{busy==='models'?<LoaderCircle className="spin" size={15}/>:<RefreshCw size={15}/>}读取模型列表{models.length>0&&<span className="model-count">{models.length}</span>}</button><button className="button secondary" disabled={!!busy||!model} onClick={check}>{busy==='test'?<LoaderCircle className="spin" size={15}/>:<PlugZap size={15}/>}测试连接</button></div>{test&&<div className="success-message" role="status"><CheckCircle2 size={17}/>{test}</div>}<div className="form-hint"><KeyRound size={17}/><p>文字模型负责摘要和检索式，图文模型需要支持图像输入。测试连接会实际调用文字模型，并向图文模型提交测试图片。验证并保存后，收取论文将自动生成中文导读。</p></div></>:tab==='delivery'?<><div className="settings-section-title"><div><h3>按你的节奏收取论文</h3><p>订阅来自 PubMed，重复论文自动合并。</p></div></div><label className="toggle-row"><span><strong>每天自动收取</strong><small>登录后后台服务会持续运行。</small></span><input type="checkbox" checked={auto} onChange={e=>setAuto(e.target.checked)}/></label><div className="model-fields"><label className="field">送达时间<input type="time" value={time} onChange={e=>setTime(e.target.value)}/></label><label className="field">时区<select value={zone} onChange={e=>setZone(e.target.value)}><option value="Asia/Shanghai">北京时间 UTC+8</option><option value="Asia/Tokyo">东京 UTC+9</option><option value="America/New_York">纽约</option><option value="Europe/London">伦敦</option><option value="UTC">UTC</option></select></label></div><label className="field">每个方向每次检查最新篇数<input type="number" min="1" max="100" value={count} onChange={e=>setCount(Number(e.target.value))}/><small>按 PubMed 最新收录排序，检查前 N 篇；列表分页不会限制收录篇数。</small></label><div className="form-hint"><Clock size={18}/><p>电脑休眠或服务关闭时不会收取。唤醒或启动后，如果已过当天时间，会补执行当天更新。</p></div><details className="delivery-history"><summary>最近收信记录</summary><table><thead><tr><th>完成时间</th><th>状态</th><th>新入库</th></tr></thead><tbody>{state.recentDailyRuns?.map(run=><tr key={run.id}><td>{formatDate(run.finished_at||run.started_at)} {new Date(run.finished_at||run.started_at).toLocaleTimeString('zh-CN',{timeZone:state.settings.timezone,hour:'2-digit',minute:'2-digit'})}</td><td title={run.error||undefined}>{run.status==='success'?'成功':run.status==='running'?'进行中':'失败'}</td><td>{run.added} 篇</td></tr>)}</tbody></table><small>入库后仍会进行相关性质控。收信日期与论文发表、PubMed 收录日期可能不同。</small></details></>:<><div className="settings-section-title"><div><h3>数据与导出</h3><p>论文、方向标签、笔记和阅读状态均保存在本机。</p></div></div><StorageSettings storage={state.storage} notify={notify}/><InstitutionSettings enabled={state.settings.nature_institution==='true'} onSaved={onSaved}/>{!state.download.available&&<div className="form-hint"><AlertCircle size={16}/><p>{state.download.note} <a href="https://github.com/caid6/paper-mail#安装与启动" target="_blank" rel="noreferrer">安装说明</a></p></div>}<a className="export-card" href="/api/export" download><FileText size={26}/><span><strong>导出星标论文（Markdown）</strong><small>中文概要、全文链接与我的笔记</small></span><ArrowUpRight size={20}/></a><div className="export-grid"><a className="export-card compact" href="/api/export?format=bibtex" download><FileText size={20}/><span><strong>BibTeX (.bib)</strong><small>适用于 Zotero / LaTeX</small></span><ArrowUpRight size={17}/></a><a className="export-card compact" href="/api/export?format=ris" download><FileText size={20}/><span><strong>RIS (.ris)</strong><small>适用于 EndNote / NoteExpress</small></span><ArrowUpRight size={17}/></a></div><div className="dedup-note"><h4>论文与标签如何保存</h4><p>同一 PMID 对应一条论文记录，跨方向共享已读、收藏和笔记。研究方向作为独立标签关联，删除方向不会删除论文。</p></div></>}
 {error&&<div className="error-message" role="alert"><AlertCircle size={17}/>{error}</div>}{!['data','library'].includes(tab)&&<div className="settings-footer"><span>{tab==='api'?'先验证模型，再保存到本机':'更改后从下次收取生效'}</span><button className="button primary" disabled={!!busy} onClick={save}>{busy==='save'?<LoaderCircle size={15} className="spin"/>:<Check size={15}/>} {tab==='api'?'验证并保存':'保存设置'}</button></div>}
 </div></div>;
}
export function TopicsPanel({state,onSaved,notify}:{state:State;onSaved:()=>Promise<void>;notify:(s:string)=>void}){
 const [active,setActive]=useState<string>('new');
 const [mode,setMode]=useState<'ai'|'manual'>(state.ai.configured?'ai':'manual');
 const [description,setDescription]=useState(''),[generatedFor,setGeneratedFor]=useState('');
 const [name,setName]=useState(''),[query,setQuery]=useState(''),[explanation,setExplanation]=useState('');
 const [color,setColor]=useState('#3b6cf4'),[enabled,setEnabled]=useState(true);
 const [plan,setPlan]=useState<SearchPlan|null>(null),[validatedQuery,setValidatedQuery]=useState('');
 const [busy,setBusy]=useState(''),[error,setError]=useState(''),[deleting,setDeleting]=useState(false);

 function select(topic?:Subscription){
  const text=topic?.description||'';
  setActive(topic?.id||'new');
  setDescription(text);setGeneratedFor(text);
  setName(topic?.name||'');setQuery(topic?.query||'');setValidatedQuery(topic?.query||'');
  setExplanation(topic?.query_explanation||'');setColor(topic?.color||'#3b6cf4');
  setEnabled(topic?!!topic.enabled:true);
  setPlan(null);setError('');setDeleting(false);
 }
 async function generate(){
  setBusy('generate');setError('');
  try{
   const result=await api<SearchPlan>('/subscriptions/generate','POST',{description});
   setPlan(result);setName(result.name);setQuery(result.query);
   setExplanation(result.explanation);setGeneratedFor(description);setValidatedQuery(result.query);
  }catch(e:any){setError(e.message);}finally{setBusy('');}
 }
 function editQuery(value:string){
  setQuery(value);
  setValidatedQuery('');
  setPlan(null);
  setExplanation('');
 }
 async function preview(){
  setBusy('preview');setError('');
  try{
   const result=await api<Pick<SearchPlan,'count'|'translation'|'warnings'>>('/subscriptions/preview','POST',{query});
   setPlan({name,query,explanation,concepts:[],scope_notes:[],...result});
   setValidatedQuery(query);
  }catch(e:any){setError(e.message);}finally{setBusy('');}
 }
 async function save(){
  setBusy('save');setError('');
  try{
   const path=active==='new'?'/subscriptions':'/subscriptions/'+active;
   const result=await api<{id:string;added:number}>(path,active==='new'?'POST':'PUT',{name,query,color,enabled,description,query_explanation:explanation});
   await onSaved();setActive(result.id);
   notify(result.added?`方向已保存，收到 ${result.added} 篇论文`:'方向已保存');
  }catch(e:any){setError(e.message);}finally{setBusy('');}
 }
 async function remove(){
  setBusy('delete');
  try{await api('/subscriptions/'+active,'DELETE');await onSaved();select();notify('研究方向已删除，论文仍保留');}
  catch(e:any){setError(e.message);}finally{setBusy('');}
 }

 const manual=mode==='manual';
 const staleDescription=!manual&&description!==generatedFor;
 const staleQuery=query!==validatedQuery;
 const canSave=name.trim()&&query.trim()&&!staleDescription&&!staleQuery&&!plan?.warnings.length;
 const queryField=<>
  <label className="field">PubMed 检索式
   <textarea aria-label="PubMed 检索式" disabled={!!busy} value={query} maxLength={5000} onChange={e=>editQuery(e.target.value)}/>
  </label>
  <button className="button secondary small" disabled={!!busy||!query.trim()} onClick={preview}>
   {busy==='preview'?<LoaderCircle className="spin" size={14}/>:<Search size={14}/>}验证检索式
  </button>
  {plan&&<p className="query-translation">PubMed 实际检索 · {plan.translation}</p>}
 </>;

 return <div className="topics-layout">
  <aside className="topics-sidebar">
   <button className="button primary add-topic" onClick={()=>select()} disabled={!!busy}><Plus size={16}/>新建研究方向</button>
   {state.subscriptions.map(topic=><button key={topic.id} className={'topic-editor-item '+(active===topic.id?'active':'')} onClick={()=>select(topic)} disabled={!!busy}>
    <i style={{background:topic.color}}/><span>{topic.name}<small>{topic.enabled?'订阅中':'已暂停'} · {state.topic_counts.find(x=>x.id===topic.id)?.total||0} 篇</small></span><ChevronRight size={14}/>
   </button>)}
  </aside>
  <div className="topic-editor">
   <div className="settings-section-title"><h3>{active==='new'?'添加研究方向':'编辑研究方向'}</h3></div>
   <div className="segmented topic-mode" role="group" aria-label="检索式录入方式">
    <button type="button" disabled={!!busy||!state.ai.configured} aria-pressed={!manual} className={!manual?'active':''} onClick={()=>setMode('ai')}>AI 生成</button>
    <button type="button" disabled={!!busy} aria-pressed={manual} className={manual?'active':''} onClick={()=>setMode('manual')}>手动输入</button>
   </div>
   {!manual&&<>
    <label className="field">我想关注什么研究？
     <textarea className="research-description" aria-label="研究方向描述" disabled={!!busy} value={description} onChange={e=>setDescription(e.target.value)} maxLength={3000} placeholder="例如，我想追踪成人高血压的家庭监测和远程管理研究。"/>
    </label>
    <div className="generate-row"><button className="button primary" onClick={generate} disabled={!!busy||description.trim().length<4}>{busy==='generate'?<LoaderCircle className="spin" size={16}/>:<Sparkles size={16}/>}生成检索方案</button>
     {busy==='generate'&&<span>正在生成并向 PubMed 验证…</span>}
    </div>
   </>}
   {(manual||query)&&<div className="query-plan">
    {plan&&<div className="query-plan-heading"><span><Search size={16}/>检索方案</span><strong>全库匹配 {plan.count.toLocaleString()} 篇</strong></div>}
    <label className="field">方向名称<input aria-label="方向名称" disabled={!!busy} value={name} maxLength={40} onChange={e=>setName(e.target.value)}/></label>
    {!manual&&<>
     {explanation&&<p className="query-explanation">{explanation}</p>}
     {plan?.concepts.map((concept,i)=><div className="concept-row" key={i}><strong>{concept.name}</strong><div>{concept.terms.map((term,j)=><span key={j}>{term}</span>)}</div></div>)}
     {plan?.scope_notes.map((note,i)=><p className="scope-note" key={i}>{note}</p>)}
    </>}
    {manual?<div className="manual-query">{queryField}</div>:<details className="query-details"><summary>查看和编辑 PubMed 检索式</summary>{queryField}</details>}
    {!!plan?.warnings.length&&<div className="query-warnings"><strong>存在未被识别的检索词，请调整并重新验证后保存</strong>{plan.warnings.map((warning,i)=><p key={i}>{warning}</p>)}</div>}
    <div className="topic-options">
     <div>标签颜色<div className="color-choices">{['#3b6cf4','#8057d9','#d05d91','#d88c2b','#29978a','#67758b'].map(choice=><button key={choice} aria-label={'标签颜色 '+choice} aria-pressed={color===choice} className={color===choice?'selected':''} style={{background:choice}} disabled={!!busy} onClick={()=>setColor(choice)}>{color===choice&&<Check size={12}/>}</button>)}</div></div>
     <label className="inline-checkbox"><input type="checkbox" checked={enabled} disabled={!!busy} onChange={e=>setEnabled(e.target.checked)}/>启用每日订阅</label>
    </div>
   </div>}
   {staleDescription&&query&&<p className="field-warning">研究方向已修改，请重新生成检索方案后保存。</p>}
   {staleQuery&&<p className="field-warning">检索式已修改，请先验证。</p>}
   {error&&<div className="error-message" role="alert"><AlertCircle size={17}/>{error}</div>}
   <div className="topic-editor-footer">
    {active!=='new'?<button className="text-button danger" disabled={!!busy} onClick={()=>setDeleting(true)}><Trash2 size={14}/>删除方向</button>:<span/>}
    <button className="button primary" disabled={!!busy||!canSave} onClick={save}>{busy==='save'?<LoaderCircle className="spin" size={16}/>:<Check size={16}/>}保存研究方向</button>
   </div>
   {deleting&&<div className="delete-confirm"><p>删除这个方向及其标签关联？已收取的论文和笔记会保留。</p><button className="button secondary small" onClick={()=>setDeleting(false)}>取消</button><button className="button danger-button small" disabled={!!busy} onClick={remove}>确认删除</button></div>}
  </div>
 </div>;
}
