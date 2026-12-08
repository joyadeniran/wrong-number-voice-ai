import http from "node:http";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {WebSocketServer,WebSocket} from "ws";
import {advanceStory,createStory,recallGreeting} from "./story.js";
import {initStore,getStory,setStory,listStories,listTranscripts} from "./store.js";
import {callXml,anonymizePhone,verifyTwilioSignature} from "./voice.js";
import {generateDialogue} from "./dialogue.js";
import {createSimulator} from "./simulator.js";
import {transcribeVoice,speakVoice} from "./audio.js";
import {createOrcGateway} from "./orc-gateway.js";
const simulator=createSimulator();
const cfg={port:Number(process.env.PORT||3000),base:process.env.PUBLIC_BASE_URL||"",auth:process.env.TWILIO_AUTH_TOKEN||"",hash:process.env.CALLER_HASH_SECRET||"",admin:process.env.ADMIN_TOKEN||"",};
const active=new Map(),wss=new WebSocketServer({noServer:true,maxPayload:32768});
const orc=createOrcGateway({base:cfg.base,auth:cfg.auth,enabled:process.env.ORC_PHONE_ENABLED==="true"});
const orcWss=new WebSocketServer({noServer:true,maxPayload:32768});
orcWss.on("connection",ws=>orc.bind(ws));
const reply=(res,status,body,type="application/json")=>{res.writeHead(status,{"content-type":type,"cache-control":"no-store"});res.end(typeof body==="string"?body:JSON.stringify(body));};
async function readBody(req){let body="";for await(const chunk of req){body+=chunk;if(body.length>16384)throw Error("Body too large");}return body;}
const adminOK=req=>Boolean(cfg.admin)&&req.headers.authorization==="Bearer "+cfg.admin;
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,"http://localhost");
 if(u.pathname==="/health")return reply(res,200,{ok:true});
 if(u.pathname==="/orc/health")return reply(res,orc.configured()?200:503,{ok:orc.configured()});
 if((u.pathname==="/orc"||u.pathname==="/orc/verify")&&req.method==="POST"){
  const body=Object.fromEntries(new URLSearchParams(await readBody(req)));
  const result=await orc.handle(u.pathname,body,req.headers["x-twilio-signature"]);
  return reply(res,result.status,result.xml,"text/xml");
 }
 if(u.pathname==="/voice"&&req.method==="POST"){
  const body=Object.fromEntries(new URLSearchParams(await readBody(req)));
  if(!cfg.base||!cfg.auth)return reply(res,503,{error:"Twilio not configured"});
  if(!verifyTwilioSignature(cfg.base.replace(/\/$/,"")+"/voice",body,req.headers["x-twilio-signature"],cfg.auth))return reply(res,403,{error:"Invalid signature"});
  return reply(res,200,callXml(cfg.base),"text/xml");
 }
 if(u.pathname==="/api/sessions"){if(!adminOK(req))return reply(res,401,{error:"Unauthorized"});return reply(res,200,{sessions:listStories(),active:active.size});}
 if(u.pathname==="/api/transcripts"){if(!adminOK(req))return reply(res,401,{error:"Unauthorized"});return reply(res,200,{sessions:listTranscripts()});}

 if(u.pathname.startsWith("/api/simulator/")){
  if(!adminOK(req))return reply(res,401,{error:"Unauthorized"});
  if(u.pathname==="/api/simulator/audio/transcribe"&&req.method==="POST"){
   const mime=req.headers["content-type"]||"";
   let chunks=[],size=0;
   for await(const chunk of req){size+=chunk.length;if(size>8*1024*1024)return reply(res,413,{error:"Recording too large (8 MB limit)"});chunks.push(chunk);}
   const started=Date.now();
   const transcript=await transcribeVoice({audio:Buffer.concat(chunks),mime,apiKey:process.env.GROQ_API_KEY});
   return reply(res,200,{transcript,provider:"groq-whisper",latencyMs:Date.now()-started});
  }
  if(u.pathname==="/api/simulator/audio/speak"&&req.method==="POST"){
   const params=JSON.parse(await readBody(req)||"{}"),started=Date.now();
   const result=await speakVoice({text:params.text,elevenKey:process.env.ELEVENLABS_API_KEY,geminiKey:process.env.GEMINI_API_KEY,
    groqKey:process.env.GROQ_API_KEY,voiceId:process.env.ELEVENLABS_VOICE_ID||"EXAVITQu4vr4xnSDxMaL"});
   return reply(res,200,{...result,latencyMs:Date.now()-started});
  }
  if(u.pathname==="/api/simulator/new"&&req.method==="POST"){
   const payload=JSON.parse(await readBody(req)||"{}");return reply(res,201,{session:simulator.newSession(payload)});
  }
  if(u.pathname==="/api/simulator/state"&&req.method==="GET")
   return reply(res,200,{session:simulator.state(u.searchParams.get("id"))});
  if(u.pathname==="/api/simulator/list"&&req.method==="GET")
   return reply(res,200,{sessions:simulator.list()});
  if(u.pathname==="/api/simulator/turn"&&req.method==="POST"){
   const payload=JSON.parse(await readBody(req)||"{}");
   return reply(res,200,await simulator.turn(payload));
  }
  return reply(res,404,{error:"Unknown simulator route"});
 }
 if(u.pathname==="/voice-lab"||u.pathname==="/voice-lab.js"){
  const name=u.pathname==="/voice-lab"?"voice-lab.html":"voice-lab.js";
  return reply(res,200,await readFile(path.join(process.cwd(),"public",name),"utf8"),name.endsWith(".html")?"text/html":"text/javascript");
 }
 if(u.pathname==="/simulator"||u.pathname==="/simulator.js"){
  const name=u.pathname==="/simulator"?"simulator.html":"simulator.js";
  return reply(res,200,await readFile(path.join(process.cwd(),"public",name),"utf8"),name.endsWith(".html")?"text/html":"text/javascript");
 }
 if(u.pathname==="/"||u.pathname==="/app.js"){const name=u.pathname==="/"?"index.html":"app.js";return reply(res,200,await readFile(path.join(process.cwd(),"public",name),"utf8"),name==="index.html"?"text/html":"text/javascript");}
 return reply(res,404,{error:"Not found"});
 }catch(e){console.error("HTTP:",e.message);return reply(res,e.status||((e instanceof SyntaxError)?400:500),{error:e.status||e instanceof SyntaxError?e.message:"Internal server error"});}});
async function naturalize(input,canonical,story,signal){
 const result=await generateDialogue({
   input,canonical,story,signal,
   geminiKey:process.env.GEMINI_API_KEY,
   groqKey:process.env.GROQ_API_KEY,
   geminiModel:process.env.GEMINI_MODEL||"gemini-2.5-flash-lite",
   groqModel:process.env.GROQ_MODEL||"openai/gpt-oss-120b"
 });
 console.info("Dialogue provider:",result.provider);
 return result.text;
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
   const {story,response}=advanceStory(session.story,m.voicePrompt);
   let line=response;
   try{line=await naturalize(m.voicePrompt,response,story,session.controller.signal);}
   catch(e){if(session.controller.signal.aborted)return;console.error("LLM fallback:",e.message);}
   if(generation!==session.generation||ws.readyState!==WebSocket.OPEN)return;
   // Persist what Mara actually says, not the pre-AI scripted version.
   if(story.history?.at(-1)?.role==="mara")story.history[story.history.length-1].text=line;
   story.lastResponse=line;
   session.story=story;
   await setStory(session.id,story);
   if(generation===session.generation)send(ws,line);
  }else if(m.type==="interrupt"){session.generation++;session.controller?.abort();}
 }catch(e){console.error("WebSocket:",e);send(ws,"The signal is unstable. Please say that again.");}});
 ws.on("close",()=>{session.controller?.abort();if(session.callSid)active.delete(session.callSid);});
});
server.on("upgrade",(req,socket,head)=>{
 const u=new URL(req.url,"http://localhost");
 if(u.pathname==="/orc-relay"){
  if(!orc.validUpgrade(req.headers["x-twilio-signature"])){socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");socket.destroy();return;}
  orcWss.handleUpgrade(req,socket,head,ws=>orcWss.emit("connection",ws,req));return;
 }
 if(u.pathname!=="/relay"||!cfg.auth||!cfg.base){socket.destroy();return;}
 const expected=cfg.base.replace(/^https:/,"wss:").replace(/\/$/,"")+"/relay";
 if(!verifyTwilioSignature(expected,{},req.headers["x-twilio-signature"],cfg.auth)){socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");socket.destroy();return;}
 wss.handleUpgrade(req,socket,head,ws=>wss.emit("connection",ws,req));
});
await initStore();server.listen(cfg.port,()=>console.log("Wrong Number listening on port "+cfg.port));
