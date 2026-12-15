import {b64,unb64,open,unlock} from './crypto.js';
const sessionName='sos-session-v1',failureName='sos-login-failures';
const login=document.querySelector('#login'),workspace=document.querySelector('#workspace'),reader=document.querySelector('#reader');
const form=document.querySelector('#form'),submit=document.querySelector('#submit'),status=document.querySelector('#status');
const nonce=document.querySelector('meta[http-equiv="Content-Security-Policy"]').content.match(/nonce-([^']+)/)[1];
let bundle=null,key=null,generation=0,busy=false,ready=false,urls=[],timer,manifest;
function cleanup(){
 generation++;
 reader.srcdoc='';
 urls.forEach(url=>URL.revokeObjectURL(url));urls=[];
 bundle=null;key=null;
 workspace.hidden=true;login.hidden=false;document.title='SoS-Bench · 登录';
}
document.querySelector('#logout').addEventListener('click',()=>{
 sessionStorage.removeItem(sessionName);cleanup();form.reset();location.replace(location.pathname+location.hash);
});
window.addEventListener('pagehide',cleanup);
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload();});
document.querySelector('#reveal').addEventListener('click',event=>{
 const visible=form.elements.password.type==='password';
 form.elements.password.type=visible?'text':'password';
 event.currentTarget.textContent=visible?'隐藏':'显示';
 event.currentTarget.setAttribute('aria-label',visible?'隐藏密码':'显示密码');
 event.currentTarget.setAttribute('aria-pressed',String(visible));
});
function failures(){
 try{return JSON.parse(sessionStorage.getItem(failureName))||{count:0,until:0};}
 catch{return {count:0,until:0};}
}
function updateSubmit(){
 clearTimeout(timer);
 const remaining=Math.max(0,Math.ceil((failures().until-Date.now())/1000));
 submit.disabled=!ready||busy||remaining>0;
 submit.textContent=!ready?'正在加载…':busy?'正在解密…':remaining?'请稍后重试（'+remaining+'秒）':'登录';
 if(remaining)timer=setTimeout(updateSubmit,1000);
}
function blob(data,type){
 const url=URL.createObjectURL(new Blob([data],{type}));urls.push(url);return url;
}
function pathFor(url){return decodeURIComponent(url.pathname).replace(/^\//,'')||'index.html';}
function asset(path){
 if(!bundle.files[path])throw Error('Missing protected asset');
 const types={css:'text/css',js:'text/javascript',svg:'image/svg+xml',pdf:'application/pdf'};
 return blob(unb64(bundle.files[path]),types[path.split('.').pop()]||'application/octet-stream');
}
function render(){
 if(!bundle)return;
 const path=pathFor(new URL(location.href));
 const data=bundle.files[path]||bundle.files['index.html'];
 const doc=new DOMParser().parseFromString(new TextDecoder().decode(unb64(data)),'text/html');
 const policy=doc.createElement('meta');policy.httpEquiv='Content-Security-Policy';
 policy.content="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; img-src data:; connect-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'";
 doc.head.prepend(policy);
 const robots=doc.createElement('meta');robots.name='robots';robots.content='noindex, nofollow';doc.head.append(robots);
 for(const node of doc.querySelectorAll('link[rel=stylesheet][href],script[src],img[src]')){
  const attr=node.tagName==='LINK'?'href':'src',url=new URL(node.getAttribute(attr),location.href);
  if(url.origin!==location.origin)throw Error('External asset prohibited');
  const file=pathFor(url);
  if(!bundle.files[file])throw Error('Missing protected resource');
  if(node.tagName==='IMG'){
   node.setAttribute('src','data:image/svg+xml;base64,'+bundle.files[file]);
  }else{
   const replacement=doc.createElement(node.tagName==='LINK'?'style':'script');
   replacement.setAttribute('nonce',nonce);
   replacement.textContent=new TextDecoder().decode(unb64(bundle.files[file]));
   node.replaceWith(replacement);
  }
 }
 const bridge=doc.createElement('script');
 bridge.setAttribute('nonce',nonce);
 bridge.textContent=`
  window.addEventListener('click',event=>{
   const link=event.target.closest('a[href]');if(!link)return;
   event.preventDefault();parent.postMessage({type:'sos-link',href:link.getAttribute('href')},'*');
  });
  window.addEventListener('message',event=>{
   if(event.source!==parent||event.data?.type!=='sos-anchor')return;
   const id=event.data.hash.slice(1),target=document.getElementById(decodeURIComponent(id));
   if(target?.tagName==='DETAILS')target.open=true;
   if(target)target.scrollIntoView();else if(!id)window.scrollTo(0,0);
  });
  parent.postMessage({type:'sos-ready'},'*');
 `;
 doc.body.append(bridge);
 document.title=doc.title;
 reader.srcdoc='<!doctype html>'+doc.documentElement.outerHTML;
 workspace.hidden=false;login.hidden=true;
}
async function establish(raw,token){
 const imported=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const response=await fetch('/payload.bin',{cache:'no-store'});
 if(!response.ok)throw Error('Missing payload');
 const plaintext=await open(imported,{iv:manifest.payloadIV,data:b64(await response.arrayBuffer())},manifest.buildId+':payload');
 const decoded=JSON.parse(new TextDecoder().decode(plaintext));new Uint8Array(plaintext).fill(0);
 if(token!==generation)return;
 key=imported;bundle=decoded;
 sessionStorage.setItem(sessionName,JSON.stringify({buildId:manifest.buildId,dek:b64(raw)}));
 render();
}
window.addEventListener('message',event=>{
 if(!bundle||event.source!==reader.contentWindow)return;
 if(event.data?.type==='sos-ready'){reader.contentWindow.postMessage({type:'sos-anchor',hash:location.hash},'*');return;}
 if(event.data?.type!=='sos-link'||typeof event.data.href!=='string')return;
 const url=new URL(event.data.href,location.href);
 if(!['https:','http:'].includes(url.protocol))return;
 if(url.origin!==location.origin){window.open(url.href,'_blank','noopener,noreferrer');return;}
 const path=pathFor(url);if(!bundle.files[path])return;
 if(path.endsWith('.pdf')){
  const link=document.createElement('a');link.href=asset(path);link.download=path.split('/').pop();link.click();return;
 }
 const same=path===pathFor(new URL(location.href));
 history.pushState(null,'',url.pathname+url.hash);
 if(same)reader.contentWindow.postMessage({type:'sos-anchor',hash:url.hash},'*');else render();
});
window.addEventListener('popstate',render);
form.addEventListener('submit',async event=>{
 event.preventDefault();if(!ready||busy||failures().until>Date.now())return;
 busy=true;status.textContent='';updateSubmit();
 const token=generation;let raw;
 try{
  raw=await unlock(manifest,form.elements.username.value,form.elements.password.value);
  await establish(raw,token);
  sessionStorage.removeItem(failureName);form.reset();
 }catch{
  sessionStorage.removeItem(sessionName);cleanup();
  const count=failures().count+1;
  sessionStorage.setItem(failureName,JSON.stringify({count,until:count>=3?Date.now()+Math.min(60000,count*5000):0}));
  status.textContent='账号或密码错误';
 }finally{
  if(raw)new Uint8Array(raw).fill(0);
  form.elements.password.value='';busy=false;updateSubmit();
 }
});
updateSubmit();
try{
 const response=await fetch('/auth-manifest.json',{cache:'no-store'});
 if(!response.ok)throw Error('Cannot load authentication manifest');
 manifest=await response.json();
 if(manifest.version!==1||!manifest.users.length)throw Error('Unsupported authentication format');
 ready=true;updateSubmit();
}catch{
 status.textContent='登录服务暂时不可用，请刷新重试';
 submit.textContent='暂时无法登录';
 throw Error('Authentication initialization failed');
}
try{
 const saved=JSON.parse(sessionStorage.getItem(sessionName));
 if(saved?.buildId===manifest.buildId){
  const raw=unb64(saved.dek);try{await establish(raw,generation);}finally{raw.fill(0);}
 }else sessionStorage.removeItem(sessionName);
}catch{sessionStorage.removeItem(sessionName);cleanup();}
