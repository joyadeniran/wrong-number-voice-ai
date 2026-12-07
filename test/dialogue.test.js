import test from "node:test";
import assert from "node:assert/strict";
import {generateDialogue} from "../src/dialogue.js";
const story={stage:"tower",choices:["tower"],history:[{role:"caller",text:"Hello"},{role:"mara",text:"Hi"},{role:"caller",text:"warn?"},{role:"mara",text:"Please choose"}]};
const baseline={input:"Why should I trust you?",canonical:"I don't expect you to trust me.",story,geminiKey:"test-gemini",groqKey:"test-groq",log:{warn(){}}};
const response=(data,status=200)=>({ok:status>=200&&status<300,status,json:async()=>data});
test("Gemini is primary and receives context",async()=>{
 const urls=[];
 const result=await generateDialogue({...baseline,fetcher:async(url,config)=>{urls.push(url);const body=JSON.parse(config.body);assert.equal(body.systemInstruction.parts[0].text.includes("CANONICAL_RESPONSE"),true);assert.equal(body.contents.at(-1).role,"user");return response({candidates:[{content:{parts:[{text:"I don't expect you to trust me yet."}]}}]});}});
 assert.equal(result.provider,"gemini");assert.equal(urls.length,1);assert.match(urls[0],/gemini-2.5-flash/);
});
test("Groq handles Gemini API error",async()=>{
 const called=[];
 const result=await generateDialogue({...baseline,fetcher:async(url)=>{called.push(url);return url.includes("generativelanguage")?response({},429):response({choices:[{message:{content:"I hear your concern. I can explain."}}]});}});
 assert.equal(result.provider,"groq");assert.equal(called.length,2);assert.match(called[1],/api.groq.com/);
});
test("Groq handles invalid Gemini content",async()=>{
 const result=await generateDialogue({...baseline,fetcher:async(url)=>url.includes("generativelanguage")?response({candidates:[]}):response({choices:[{message:{content:"Give me a chance to explain."}}]})});
 assert.equal(result.provider,"groq");
});
test("Groq still works when Gemini key is absent",async()=>{
 const result=await generateDialogue({...baseline,geminiKey:"",fetcher:async(url)=>{assert.match(url,/api.groq.com/);return response({choices:[{message:{content:"There is a way to prove it."}}]});}});
 assert.equal(result.provider,"groq");
});
test("both providers failing falls back to canonical",async()=>{
 const result=await generateDialogue({...baseline,fetcher:async()=>{throw Error("offline");}});
 assert.equal(result.provider,"scripted-fallback");assert.equal(result.text,baseline.canonical);
});
test("without keys avoids network calls",async()=>{
 const result=await generateDialogue({...baseline,geminiKey:"",groqKey:"",fetcher:async()=>{throw Error("Must not call");}});
 assert.equal(result.provider,"scripted-no-keys");
});
test("Gemini timeout triggers Groq fallback",async()=>{
 const fetcher=async(url,{signal})=>{
  if(url.includes("generativelanguage"))return new Promise((resolve,reject)=>{signal.addEventListener("abort",()=>reject(new Error("timeout")),{once:true})});
  return response({choices:[{message:{content:"I hear you."}}]});
 };
 const result=await generateDialogue({...baseline,fetcher,geminiTimeoutMs:15});
 assert.equal(result.provider,"groq");
});
test("call disconnect cancels providers",async()=>{
 const abort=new AbortController();abort.abort(new Error("call ended"));
 await assert.rejects(()=>generateDialogue({...baseline,signal:abort.signal,fetcher:async()=>{throw Error("Should not reach");}}));
});
test("too long output triggers fallback",async()=>{
 const invalid="word ".repeat(75);
 const result=await generateDialogue({...baseline,fetcher:async(url)=>url.includes("generativelanguage")?response({candidates:[{content:{parts:[{text:invalid}]}}]}):response({choices:[{message:{content:"Short reply."}}]})});
 assert.equal(result.provider,"groq");
});
