import {mkdir,readFile,writeFile,rename} from "node:fs/promises";
import path from "node:path";
const file=path.join(process.cwd(),".data","stories.json");let stories={};let queue=Promise.resolve();
export async function initStore(){try{stories=JSON.parse(await readFile(file,"utf8"));}catch(e){if(e.code!=="ENOENT")throw e;stories={};}}
export const getStory=id=>stories[id]||null;
export async function setStory(id,story){stories[id]=story;queue=queue.catch(()=>{}).then(async()=>{await mkdir(path.dirname(file),{recursive:true});await writeFile(file+".tmp",JSON.stringify(stories,null,2));await rename(file+".tmp",file);});await queue;}
export const listTranscripts=()=>Object.values(stories).map(s=>({session:s.id,stage:s.stage,turns:s.turns,ending:s.ending,updatedAt:s.updatedAt,history:(s.history||[]).slice(-60)})).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,20);
export const listStories=()=>Object.values(stories).map(s=>({id:s.id,stage:s.stage,ending:s.ending,turns:s.turns,updatedAt:s.updatedAt,choices:s.choices})).sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,50);
