import {EnvHttpProxyAgent} from 'undici';

let cachedAgent:EnvHttpProxyAgent|undefined;
let cachedEnvKey='';

function proxyEnvSignature(){
  return [
    process.env.HTTP_PROXY||'',
    process.env.HTTPS_PROXY||'',
    process.env.http_proxy||'',
    process.env.https_proxy||'',
    process.env.NO_PROXY||'',
    process.env.no_proxy||'',
  ].join('|');
}

export function getProxyDispatcher():EnvHttpProxyAgent|undefined{
  const hasProxy=Boolean(process.env.HTTP_PROXY||process.env.HTTPS_PROXY||process.env.http_proxy||process.env.https_proxy);
  if(!hasProxy)return undefined;
  const sig=proxyEnvSignature();
  if(!cachedAgent||cachedEnvKey!==sig){
    cachedAgent=new EnvHttpProxyAgent({connectTimeout:40000,autoSelectFamily:true});
    cachedEnvKey=sig;
  }
  return cachedAgent;
}

export function withProxy<T extends RequestInit>(options:T):T&{dispatcher?:EnvHttpProxyAgent}{
  const dispatcher=getProxyDispatcher();
  return dispatcher?{...options,dispatcher}:options;
}
