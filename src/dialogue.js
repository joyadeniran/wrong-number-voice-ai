// Gemini first, Groq second, deterministic story script last.
// Each call uses a strict deadline so a telephony response doesn't hang.
const GEMINI_URL="https://generativelanguage.googleapis.com/v1beta/models/";
const GROQ_URL="https://api.groq.com/openai/v1/chat/completions";
const MAX_WORDS=65,MAX_LENGTH=500;
export function systemPrompt(canonical,story){
 return [
 "You are Mara, a grounded fictional woman calling a player from the year 2046.",
 "You sound like a real human: urgent but warm, sometimes hesitant, emotionally observant, never robotic.",
 "You are speaking through a live telephone. Respond directly to the caller before moving the story.",
 "Use natural, succinct spoken English: one to three short sentences, at most 65 words.",
 "Preserve CANONICAL_RESPONSE as the source of truth. Never undo or invent story actions or endings.",
 "Do not invent names, tools, technologies or events that would contradict known story facts.",
 "Do not ask a generic menu question if the canonical response answers a real question.",
 "No markdown, stage directions, quotations of the caller, or narration.",
 "This is a fictional interactive mystery, not an actual emergency.",
 "STAGE: "+story.stage,
 "CHOICES: "+(story.choices||[]).join(", "),
 "CANONICAL_RESPONSE: "+canonical
 ].join("\n");
}
const sanitize=(value)=>typeof value==="string"?value.trim().replace(/\s+/g," "):"";
function valid(text){return text.length>0&&text.length<=MAX_LENGTH&&text.split(/\s+/).length<=MAX_WORDS;}
function latestHistory(story){
 return (story.history||[]).slice(-12,-2).filter(x=>x?.text).map(x=>({role:x.role==="caller"?"user":"assistant",text:String(x.text).slice(0,350)}));
}
async function request(url,init,limit,parentSignal,fetcher){
 const controller=new AbortController();
 let timer;
 const cancel=()=>controller.abort(parentSignal.reason);
 if(parentSignal?.aborted)throw parentSignal.reason||new Error("Call aborted");
 if(parentSignal)parentSignal.addEventListener("abort",cancel,{once:true});
 timer=setTimeout(()=>controller.abort(new Error("Provider deadline exceeded")),limit);
 try{
  const res=await fetcher(url,{...init,signal:controller.signal});
  if(!res.ok)throw new Error("HTTP "+res.status);
  return await res.json();
 }finally{
  clearTimeout(timer);
  if(parentSignal)parentSignal.removeEventListener("abort",cancel);
 }
}
export async function generateDialogue({
 input,canonical,story,signal,geminiKey,groqKey,
 geminiModel="gemini-2.5-flash-lite",groqModel="openai/gpt-oss-120b",
 fetcher=fetch,geminiTimeoutMs=2200,groqTimeoutMs=1700,log=console
}){
 const system=systemPrompt(canonical,story);
 const history=latestHistory(story);
 const lastText=String(input||"").slice(0,500);
 let attempted=false;
 if(geminiKey){
  attempted=true;
  try{
   const contents=[...history.map(h=>({role:h.role==="assistant"?"model":"user",parts:[{text:h.text}]})),{role:"user",parts:[{text:lastText}]}];
   const data=await request(GEMINI_URL+encodeURIComponent(geminiModel)+":generateContent",
    {method:"POST",headers:{"x-goog-api-key":geminiKey,"content-type":"application/json"},body:JSON.stringify({
      systemInstruction:{parts:[{text:system}]},contents,
      generationConfig:{temperature:0.5,maxOutputTokens:175,thinkingConfig:{thinkingBudget:0}}
    })},geminiTimeoutMs,signal,fetcher);
   const text=sanitize((data.candidates?.[0]?.content?.parts||[]).map(p=>p.text||"").join(" "));
   if(!valid(text))throw new Error("Invalid Gemini response");
   return {text,provider:"gemini"};
  }catch(error){
   if(signal?.aborted)throw error;
   log.warn("Gemini dialogue unavailable:",error?.message||"unknown");
  }
 }
 if(groqKey){
  attempted=true;
  try{
   const data=await request(GROQ_URL,{
    method:"POST",headers:{"authorization":"Bearer "+groqKey,"content-type":"application/json"},
    body:JSON.stringify({model:groqModel,temperature:0.5,max_tokens:145,
      messages:[{role:"system",content:system},...history.map(h=>({role:h.role,content:h.text})),{role:"user",content:lastText}]})
   },groqTimeoutMs,signal,fetcher);
   const text=sanitize(data.choices?.[0]?.message?.content);
   if(!valid(text))throw new Error("Invalid Groq response");
   return {text,provider:"groq"};
  }catch(error){
   if(signal?.aborted)throw error;
   log.warn("Groq dialogue unavailable:",error?.message||"unknown");
  }
 }
 return {text:canonical,provider:attempted?"scripted-fallback":"scripted-no-keys"};
}
