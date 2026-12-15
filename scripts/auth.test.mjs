import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {iterations,bytes,b64,random,identity,derive,seal,open,unlock} from '../public/crypto.js';
test('multi-account, unknown account, wrong password and tampering',async()=>{
 const dek=await crypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']);
 const raw=await crypto.subtle.exportKey('raw',dek);
 const manifest={buildId:b64(random(24)),lookupSalt:b64(random(32)),iterations,users:[]};
 for(const username of ['alice','bob']){
  const id=await identity(username,manifest.lookupSalt),salt=b64(random(32));
  manifest.users.push({id,salt,wrapped:await seal(await derive('long-test-password-'+username,salt),raw,manifest.buildId+':dek:'+id)});
 }
 for(const username of ['alice','bob'])assert.deepEqual(new Uint8Array(await unlock(manifest,username,'long-test-password-'+username)),new Uint8Array(raw));
 await assert.rejects(unlock(manifest,'alice','incorrect-password'));
 await assert.rejects(unlock(manifest,'unknown','long-test-password-alice'));
 const encrypted=await seal(dek,bytes('protected test content'),manifest.buildId+':payload');
 const corrupt={...encrypted,data:(encrypted.data[0]==='A'?'B':'A')+encrypted.data.slice(1)};
 await assert.rejects(open(dek,corrupt,manifest.buildId+':payload'));
 await assert.rejects(open(dek,encrypted,'wrong-build-id:payload'));
});
test('no plaintext leaks and all original files survive encryption',async()=>{
 const config=JSON.parse(await readFile(new URL('../auth.users.local.json',import.meta.url)));
 const files=await readdir(new URL('../dist/',import.meta.url));
 assert(!files.some(name=>name.endsWith('.pdf')||name==='documents'||name==='protected'));
 for(const name of files){
  const data=await readFile(new URL('../dist/'+name,import.meta.url));
  for(const user of config.users){
   assert(!data.includes(Buffer.from(user.username)));
   assert(!data.includes(Buffer.from(user.password)));
  }
  assert(!data.includes(await readFile(new URL('../protected/index.html',import.meta.url))));
 }
 const manifest=JSON.parse(await readFile(new URL('../dist/auth-manifest.json',import.meta.url)));
 assert.equal(manifest.iterations,600000);
 const user=config.users[0],raw=await unlock(manifest,user.username,user.password);
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);
 const cipher=await readFile(new URL('../dist/payload.bin',import.meta.url));
 const plaintext=await open(key,{iv:manifest.payloadIV,data:b64(cipher)},manifest.buildId+':payload');
 const bundle=JSON.parse(new TextDecoder().decode(plaintext));
 const sourceFiles = await readdir(new URL('../protected/',import.meta.url), {recursive:true,withFileTypes:true});
 assert.equal(Object.keys(bundle.files).length,sourceFiles.filter(entry=>entry.isFile()).length);
 assert(bundle.files['scoring.html'] && bundle.files['scoring.css'] && bundle.files['scoring.js']);
 assert(!Object.keys(bundle.files).some(path=>path.includes('评分规则') && path.endsWith('.pdf')));
 const scoringShell=await readFile(new URL('../dist/scoring.html',import.meta.url));
 assert.deepEqual(scoringShell,await readFile(new URL('../dist/index.html',import.meta.url)));
 assert(!scoringShell.includes(Buffer.from('data-reference-score')));
 for (const route of Object.keys(bundle.files).filter(path=>path.endsWith('.html'))) {
  assert.deepEqual(await readFile(new URL('../dist/'+route,import.meta.url)),scoringShell);
 }
 for(const [path,data] of Object.entries(bundle.files))assert.deepEqual(Buffer.from(data,'base64'),await readFile(new URL('../protected/'+path,import.meta.url)));
});
