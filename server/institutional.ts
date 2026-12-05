import {spawn} from 'node:child_process';
import {homedir} from 'node:os';
import path from 'node:path';
import {createInterface} from 'node:readline';
import {pythonExecutable} from '../scripts/python-runtime.mjs';
import {scriptPath} from './storage-paths.ts';
import type {DB} from './core.ts';

export function institutionEnabled(db:DB) {
  return db.prepare("SELECT value FROM settings WHERE key='nature_institution'").get()?.value === 'true';
}

export function institutionProfile() {
  const override = process.env.PAPER_MAIL_INSTITUTION_PROFILE;
  if (override) {
    if (!path.isAbsolute(override)) throw new Error('机构专用 Chrome 目录须使用绝对路径');
    return override;
  }
  const local = process.platform === 'darwin' ? path.join(homedir(),'Library','Application Support')
    : process.platform === 'win32' ? (process.env.LOCALAPPDATA || path.join(homedir(),'AppData','Local'))
    : (process.env.XDG_DATA_HOME || path.join(homedir(),'.local','share'));
  return path.join(local,'Paper-mail-Institution','Chrome');
}

export function openInstitutionLogin(root:string):Promise<void> {
  return new Promise((resolve,reject)=>{
    const child = spawn(pythonExecutable(),[scriptPath(root,'scripts','institutional_login.py')],{stdio:['pipe','pipe','ignore']});
    const timer = setTimeout(()=>child.kill(),60000);
    const fail = ()=>{ clearTimeout(timer); reject(new Error('无法打开机构登录窗口，请检查 Google Chrome 和 PDF 组件是否已安装')); };
    const lines = createInterface({input:child.stdout});
    lines.on('line',line=>{
      if(line==='opened'){ clearTimeout(timer); resolve(); }
      if(line==='busy'){ clearTimeout(timer); reject(new Error('机构会话正在使用，请关闭已有登录窗口或等待下载完成')); }
    });
    child.on('error',fail);
    child.on('close',fail);
    child.stdin.on('error',fail);
    child.stdin.end(JSON.stringify({profile:institutionProfile()}));
  });
}
