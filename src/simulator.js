import {randomUUID} from "node:crypto";
import {createStory,advanceStory,recallGreeting} from "./story.js";
import {generateDialogue} from "./dialogue.js";

const MAX_SESSIONS=30, MAX_TURNS=60;
const sanitize=s=>String(s||"").trim();
export function createSimulator({generator=generateDialogue,config=()=>process.env,clock=()=>Date.now()}={}){
 const sessions=new Map();
 function summary(session){return {id:session.id,createdAt:session.createdAt,updatedAt:session.updatedAt,stage:session.story.stage,ending:session.story.ending,choices:session.story.choices,turns:session.story.turns,mode:session.mode,opening:session.opening,trace:session.trace};}
 function get(id){if(!id||!sessions.has(id))throw Object.assign(new Error("Simulator session not found"),{status:404});return sessions.get(id);}
 function newSession({mode="auto"}={}){
  if(!["auto","gemini","groq","scripted"].includes(mode))throw Object.assign(new Error("Invalid testing mode"),{status:400});
  if(sessions.size>=MAX_SESSIONS)sessions.delete(sessions.keys().next().value);
  const id=randomUUID(),story=createStory("sim-"+id),now=clock();
  const session={id,story,opening:recallGreeting(story),trace:[],mode,createdAt:now,updatedAt:now,busy:false};
  sessions.set(id,session);return summary(session);
 }
 function state(id){return summary(get(id));}
 async function turn({id,utterance,mode},signal){
  const s=get(id),input=sanitize(utterance);
  if(!input||input.length>500)throw Object.assign(new Error("Enter a message up to 500 characters"),{status:400});
  if(s.busy)throw Object.assign(new Error("A response is still processing"),{status:409});
  if(s.trace.length>=MAX_TURNS)throw Object.assign(new Error("Start a fresh session after 60 turns"),{status:400});
  const activeMode=mode===undefined?s.mode:mode;
  if(!["auto","gemini","groq","scripted"].includes(activeMode))throw Object.assign(new Error("Invalid testing mode"),{status:400});
  s.busy=true;
  try{
   const prior=s.story,decision=advanceStory(prior,input),next=decision.story;
   const start=clock(),cfg=config();
   let result={text:decision.response,provider:"scripted"};
   if(activeMode!=="scripted"){
    result=await generator({
     input,canonical:decision.response,story:next,signal,
     geminiKey:activeMode==="groq"?"":cfg.GEMINI_API_KEY,
     groqKey:activeMode==="gemini"?"":cfg.GROQ_API_KEY,
     geminiModel:cfg.GEMINI_MODEL||"gemini-2.5-flash-lite",
     groqModel:cfg.GROQ_MODEL||"openai/gpt-oss-120b"
    });
   }
   if(signal?.aborted)throw Object.assign(new Error("Request cancelled"),{status:499});
   const actual=sanitize(result.text)||decision.response;
   if(next.history?.at(-1)?.role==="mara")next.history[next.history.length-1].text=actual;
   next.lastResponse=actual;
   const trace={number:s.trace.length+1,at:clock(),utterance:input,canonical:decision.response,response:actual,provider:result.provider,latencyMs:clock()-start,intent:decision.intent||"unknown",fromStage:prior.stage,toStage:next.stage,ending:next.ending,choices:[...next.choices]};
   s.story=next;s.mode=activeMode;s.updatedAt=clock();s.trace.push(trace);
   return {session:summary(s),turn:trace};
  }finally{s.busy=false;}
 }
 function list(){return [...sessions.values()].map(summary).sort((a,b)=>b.updatedAt-a.updatedAt);}
 return {newSession,state,turn,list};
}
