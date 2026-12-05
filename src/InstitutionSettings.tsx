import {useState} from 'react';
import {api} from './api';

export function InstitutionSettings({enabled,onSaved}:{enabled:boolean;onSaved:()=>Promise<void>}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 async function change(login:boolean){
  setBusy(true);setMessage('');setError('');
  try{
   if(login){
    await api('/institution/login','POST');
    setMessage('请在 Chrome 中选择机构并登录，完成后关闭该窗口。');
   }else{
    await api('/institution','PUT',{enabled:!enabled});
    await onSaved();
   }
  }catch(e){setError(e instanceof Error?e.message:'操作失败，请重试');}
  finally{setBusy(false);}
 }
 return <section className="storage-settings" aria-label="机构全文下载">
  <label className="toggle-row"><span><strong>机构全文下载</strong><small>公开来源没有 PDF 时，通过机构订阅获取 Nature Portfolio 全文。</small></span>
   <input type="checkbox" checked={enabled} disabled={busy} onChange={()=>void change(false)}/>
  </label>
  {enabled&&<><p className="storage-location-note">首次使用或授权过期时，在专用 Chrome 窗口登录。登录完成后关闭窗口，之前失败的论文可点「重新获取全文」。</p>
   <button type="button" className="button secondary" disabled={busy} onClick={()=>void change(true)}>打开机构登录</button></>}
  {message&&<p className="storage-location-note" role="status">{message}</p>}
  {error&&<p className="storage-location-error" role="alert">{error}</p>}
 </section>;
}
