import http from "node:http";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {WebSocketServer,WebSocket} from "ws";
import {advanceStory,createStory,recallGreeting} from "./story.js";
import {initStore,getStory,setStory,listStories} from "./store.js";
import {callXml,anonymizePhone,verifyTwilioSignature} from "./voice.js";
const cfg={port:Number(process.env.PORT||3000),base:process.env.PUBLIC_BASE_URL||"",auth:process.env.TWILIO_AUTH_TOKEN||"",hash:process.env.CALLER_HASH_SECRET||"",admin:process.env.ADMIN_TOKEN||"",model:process.env.OPENAI_MODEL||"gpt-4.1-mini",key:process.env.OPENAI_API_KEY||""};
const active=new Map(),wss=new WebSocketServer({noServer:true,maxPayload:32768});
const reply=(res,status,body,type="application/json")=>{res.writeHead(status,{"content-type":type,"cache-control":"no-store"});res.end(typeof body==="string"?body:JSON.stringify(body));};
async function readBody(req){let body="";for await(const chunk of req){body+=chunk;if(body.length>16384)throw Error("Body too large");}return body;}
const adminOK=req=>Boolean(cfg.admin)&&req.headers.authorization==="Bearer "+cfg.admin;
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,"http://localhost");
 if(u.pathname==="/health")return reply(res,200,{ok:true});
 if(u.pathname==="/voice"&&req.method==="POST"){
  const body=Object.fromEntries(new URLSearchParams(await readBody(req)));
  if(!cfg.base||!cfg.auth)return reply(res,503,{error:"Twilio not configured"});
  if(!verifyTwilioSignature(cfg.base.replace(/\/$/,"")+"/voice",body,req.headers["x-twilio-signature"],cfg.auth))return reply(res,403,{error:"Invalid signature"});
  return reply(res,200,callXml(cfg.base),"text/xml");
 }
 if(u.pathname==="/api/sessions"){if(!adminOK(req))return reply(res,401,{error:"Unauthorized"});return reply(res,200,{sessions:listStories(),active:active.size});}
 if(u.pathname==="/"||u.pathname==="/app.js"){const name=u.pathname==="/"?"index.html":"app.js";return reply(res,200,await readFile(path.join(process.cwd(),"public",name),"utf8"),name==="index.html"?"text/html":"text/javascript");}
 return reply(res,404,{error:"Not found"});
 }catch(e){console.error(e);return reply(res,500,{error:"Internal server error"});}});
async function naturalize(input,canonical,story,signal){
 if(!cfg.key)return canonical;
 const history=(story.history||[]).slice(-10,-2).map(turn=>({role:turn.role==="caller"?"user":"assistant",content:turn.text}));
 const instructions=[
  "You are Mara, a grounded fictional voice character calling from 2046.",
  "You are frightened, resourceful, observant and empathetic, never robotic.",
  "Your response will be heard over a live telephone call. Use natural spoken English, one or two short sentences, at most 55 words.",
  "Directly address the caller's latest question or emotion before continuing the story.",
  "Keep the meaning and outcome of the CANONICAL_RESPONSE exactly. Do not change an irreversible decision, invent additional story events or claim to perform something that wasn't selected.",
  "Do not quote the caller. Do not narrate stage directions, use markdown, or overexplain.",
  "Never pretend this fictional scenario is a real emergency.",
  "CURRENT_STAGE: "+story.stage,
  "CANONICAL_RESPONSE: "+canonical
 ].join("\n");
 const timeout=AbortSignal.timeout(2800);
 const combined=AbortSignal.any([signal,timeout]);
 try{
  const res=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+cfg.key,"Content-Type":"application/json"},signal:combined,body:JSON.stringify({model:cfg.model,temperature:0.55,max_tokens:110,messages:[{role:"system",content:instructions},...history,{role:"user",content:String(input||"").slice(0,500)}]})});
  if(!res.ok)throw Error("LLM HTTP "+res.status);
  const data=await res.json();
  const line=data.choices?.[0]?.message?.content?.trim();
  return line&&line.length<=500?line:canonical;
 }catch(err){
  if(signal.aborted)throw err;
  console.warn("Dialogue model fallback:",err.name||err.message);
  return canonical;
 }
}
const send=(ws,text)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify({type:"text",token:text,last:true}));};
wss.on("connection",ws=>{
 const session={id:null,story:null,generation:0,controller:null,callSid:null};
 ws.on("message",async raw=>{try{
  const m=JSON.parse(raw.toString());
  if(m.type==="setup"){
   const phone=m.from||m.customParameters?.callerId||m.callSid;if(!phone||!cfg.hash){ws.close(1008,"Missing identity");return;}
   session.id=anonymizePhone(phone,cfg.hash);session.callSid=m.callSid||session.id;session.story=getStory(session.id)||createStory(session.id);active.set(session.callSid,session.id);send(ws,recallGreeting(session.story));
  }else if(m.type==="prompt"&&m.last===true&&session.story){
   session.generation++;const generation=session.generation;session.controller?.abort();session.controller=new AbortController();
   const {story,response}=advanceStory(session.story,m.voicePrompt);session.story=story;await setStory(session.id,story);
   let line=response;try{line=await naturalize(m.voicePrompt,response,story,session.controller.signal);}catch(e){if(e.name==="AbortError")return;console.error("LLM fallback:",e.message);}
   if(generation===session.generation)send(ws,line);
  }else if(m.type==="interrupt"){session.generation++;session.controller?.abort();}
 }catch(e){console.error("WebSocket:",e);send(ws,"The signal is unstable. Please say that again.");}});
 ws.on("close",()=>{session.controller?.abort();if(session.callSid)active.delete(session.callSid);});
});
server.on("upgrade",(req,socket,head)=>{
 const u=new URL(req.url,"http://localhost");if(u.pathname!=="/relay"||!cfg.auth||!cfg.base){socket.destroy();return;}
 const expected=cfg.base.replace(/^https:/,"wss:").replace(/\/$/,"")+"/relay";
 if(!verifyTwilioSignature(expected,{},req.headers["x-twilio-signature"],cfg.auth)){socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");socket.destroy();return;}
 wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req));
});
await initStore();server.listen(cfg.port,()=>console.log("Wrong Number listening on port "+cfg.port));
