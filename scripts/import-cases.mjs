import {readFile, writeFile, readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const source = resolve(process.argv[2] || '../demo/sos');
const result = {};
const files = ['input.json', ...['knowledge','memory','tools','harness','llm'].map(name=>'logs/'+name+'.json')];
for (const entry of await readdir(source, {withFileTypes:true})) {
  if (!entry.isDirectory()) continue;
  const packaged = {};
  for (const path of files) {
    const bytes = await readFile(resolve(source,entry.name,path));
    const text = new TextDecoder('utf-8', {fatal:true}).decode(bytes);
    const data = JSON.parse(text);
    if (data.sample_id !== entry.name) throw Error('Case sample_id mismatch');
    if (path === 'input.json' && data.trajectory.steps.some((step,index)=>step.step_id!==index+1)) throw Error('Nonconsecutive trajectory');
    packaged[path] = {text, sha256:createHash('sha256').update(bytes).digest('hex'), bytes:bytes.length};
  }
  result[entry.name] = packaged;
}
if (!Object.keys(result).length) throw Error('No cases found');
// Preserve original UTF-8 file text; escape raw-text HTML terminators before inline execution.
const encoded = JSON.stringify(result).replaceAll('<','\\u003c').replaceAll('\u2028','\\u2028').replaceAll('\u2029','\\u2029');
const output = fileURLToPath(new URL('../protected/trajectory-data.js',import.meta.url));
await writeFile(output,'globalThis.SoSTrajectoryFiles = '+encoded+';\n');
console.log('Packaged '+Object.keys(result).length+' cases; original file text and hashes preserved.');
