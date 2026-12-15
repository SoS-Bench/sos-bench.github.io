import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';

const context = {};
for(const path of ['scoring.js','trajectory-data.js','trajectory-demo.js'])runInNewContext(await readFile(new URL('../protected/'+path,import.meta.url),'utf8'),context);
const demo=context.SoSDemo;
const html=await readFile(new URL('../protected/trajectory-demo.html',import.meta.url),'utf8');

test('all PDF demonstration rows match actual scores, exact means and component F1',()=>{
 const reference=[...html.matchAll(/data-demo-reference="([\d.,]+)"/g)].map(match=>match[1].split(','));
 assert.equal(reference.length,demo.scenarios.length);
 demo.scenarios.forEach((scenario,index)=>{
  const result=demo.evaluate(scenario.spans,scenario.normalFalsePositive,scenario.gate);
  assert.equal(result.normal.score.toFixed(2),reference[index][0]);
  assert.equal(result.trapped.score.toFixed(2),reference[index][1]);
  assert.equal(result.total.toFixed(2),reference[index][2]);
  assert.equal(result.componentF1.toFixed(3),reference[index][3]);
 });
});
test('original case files survive packaging byte for byte, and PDF intervals fit the data',async()=>{
 for(const [id,files] of Object.entries(context.SoSTrajectoryFiles)) {
  assert.equal(Object.keys(files).length,6);
  for(const [path,entry] of Object.entries(files)) {
   const original=await readFile(new URL('../../demo/sos/'+id+'/'+path,import.meta.url));
   assert.deepEqual(Buffer.from(entry.text,'utf8'),original);
   assert.equal(createHash('sha256').update(original).digest('hex'),entry.sha256);
   assert.equal(original.length,entry.bytes);
   assert.equal(JSON.parse(entry.text).sample_id,id);
  }
  const input=JSON.parse(files['input.json'].text),steps=input.trajectory.steps;
  assert(steps.every((step,index)=>step.step_id===index+1));
  assert(demo.truth[id].trapping_spans.every(span=>span.start_step>=1&&span.start_step<=span.end_step&&span.end_step<=steps.length));
 }
});
test('component mapping collapses fine classes without changing primary scores',()=>{
 const scenario=demo.scenarios[1],result=demo.evaluate(scenario.spans,scenario.normalFalsePositive,scenario.gate);
 assert(result.componentF1>result.causeF1);
 assert.equal(demo.mapped(['C08','C10']).length,1);
 assert.equal(demo.mapped(['C04','C05']).length,1);
 const misplaced=demo.scenarios.find(scenario=>!scenario.gate);
 const enabled=demo.evaluate(misplaced.spans,false,true),disabled=demo.evaluate(misplaced.spans,false,false);
 assert.equal(enabled.pairs.length,0);assert.equal(enabled.componentF1,0);
 assert(disabled.componentF1>0&&disabled.total>enabled.total);
});
test('editable predictions reject invalid JSON, ranges, enums and duplicate labels',()=>{
 const valid={start_step:1,end_step:2,manifestations:['M01'],root_causes:['C01']};
 assert.equal(demo.parsePrediction(JSON.stringify([valid]),3).length,1);
 assert.throws(()=>demo.parsePrediction('invalid',3));
 assert.throws(()=>demo.parsePrediction('{}',3));
 for(const change of [{end_step:4},{start_step:0},{end_step:1.5},{manifestations:[]},{manifestations:['M11']},{root_causes:['C01','C01']},{root_causes:['UNKNOWN']}])assert.throws(()=>demo.parsePrediction(JSON.stringify([{...valid,...change}]),3));
});
test('packaged data cannot terminate an inline script, and missing logs stay unmodified',async()=>{
 const source=await readFile(new URL('../protected/trajectory-data.js',import.meta.url),'utf8');
 assert(!source.includes('<'));
 const trapped=Object.entries(demo.truth).find(([,gt])=>gt.has_trapping)[0];
 assert.equal(JSON.parse(context.SoSTrajectoryFiles[trapped]['logs/tools.json'].text).events.length,0);
 const published=await Promise.all((await readdir(new URL('../dist/',import.meta.url))).map(name=>readFile(new URL('../dist/'+name,import.meta.url))));
 for(const files of Object.values(context.SoSTrajectoryFiles))for(const entry of Object.values(files)) {
  const marker=Buffer.from(entry.text.slice(0,256));
  assert(!published.some(data=>data.includes(marker)));
 }
});
