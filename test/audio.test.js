import test from "node:test";import assert from "node:assert/strict";import {segmentSpeech,transcribeVoice,speakVoice} from "../src/audio.js";
test("long speech is split into whole word chunks under Groq character limit",()=>{const text="The city needs help. ".repeat(22);const parts=segmentSpeech(text);assert.ok(parts.length>2);assert.ok(parts.every(x=>x.length<=185));assert.equal(parts.join(" "),text.trim());});
test("speech recognition uses private Groq credential and audio file",async()=>{const audio=Buffer.alloc(400,1);const text=await transcribeVoice({audio,mime:"audio/webm;codecs=opus",apiKey:"secret",fetcher:async(u,o)=>{assert.match(u,/groq/);assert.equal(o.headers.Authorization,"Bearer secret");assert.equal(o.body.get("model"),"whisper-large-v3-turbo");assert.equal(o.body.get("file").name,"caller.webm");return {ok:true,json:async()=>({text:"Radio tower"})}}});assert.equal(text,"Radio tower");});
test("reject unsupported and empty audio",async()=>{await assert.rejects(()=>transcribeVoice({audio:Buffer.alloc(400),mime:"text/plain",apiKey:"yes"}),/Unsupported/);await assert.rejects(()=>transcribeVoice({audio:Buffer.alloc(0),mime:"audio/webm",apiKey:"yes"}),/No recorded/);});
test("ElevenLabs Sarah is preferred",async()=>{const result=await speakVoice({text:"Mara here",elevenKey:"key",groqKey:"groq",fetcher:async(url,opts)=>{assert.match(url,/elevenlabs/);assert.equal(opts.headers["xi-api-key"],"key");return {ok:true,arrayBuffer:async()=>Uint8Array.from([1,2,3]).buffer}}});assert.equal(result.provider,"elevenlabs-sarah");assert.equal(result.segments[0].mime,"audio/mpeg");});
test("Groq Hannah voice works without ElevenLabs key",async()=>{const r=await speakVoice({text:"Hello there",geminiKey:"",groqKey:"key",fetcher:async(url,opts)=>{assert.match(url,/groq/);assert.equal(JSON.parse(opts.body).voice,"hannah");return {ok:true,arrayBuffer:async()=>Uint8Array.from([3,4,5]).buffer}}});assert.equal(r.provider,"groq-hannah");assert.equal(r.segments[0].mime,"audio/wav");});
test("ElevenLabs failure falls back to Groq",async()=>{let calls=0;const r=await speakVoice({text:"Hello",elevenKey:"key",geminiKey:"",groqKey:"other",logger:{warn(){}},fetcher:async url=>{calls++;return url.includes("elevenlabs")?{ok:false,status:500}:{ok:true,arrayBuffer:async()=>Uint8Array.from([2]).buffer}}});assert.equal(calls,2);assert.equal(r.provider,"groq-hannah");});
test("both speech providers unavailable returns browser playback fallback",async()=>{const r=await speakVoice({text:"Hello",elevenKey:"",groqKey:""});assert.equal(r.provider,"browser-fallback");});

test("Gemini Kore produces correctly wrapped WAV PCM audio",async()=>{
 const pcm=Buffer.alloc(800,5);
 const result=await speakVoice({text:"Hello Mara",geminiKey:"gemini-key",groqKey:"groq-key",fetcher:async(url,opts)=>{
  assert.match(url,/gemini/);assert.equal(opts.headers["x-goog-api-key"],"gemini-key");
  return {ok:true,json:async()=>({candidates:[{content:{parts:[{inlineData:{mimeType:"audio/L16;codec=pcm;rate=24000",data:pcm.toString("base64")}}]}}]})};
 }});
 assert.equal(result.provider,"gemini-kore");const wave=Buffer.from(result.segments[0].base64,"base64");assert.equal(wave.toString("utf8",0,4),"RIFF");assert.equal(wave.toString("utf8",8,12),"WAVE");assert.equal(wave.readUInt32LE(24),24000);
});
test("Gemini failure falls through to Groq speech",async()=>{
 const result=await speakVoice({text:"Hello",geminiKey:"google",groqKey:"groq",logger:{warn(){}},fetcher:async(url)=>url.includes("generativelanguage")?{ok:false,status:429}:{ok:true,arrayBuffer:async()=>Uint8Array.from([1,2,3]).buffer}});
 assert.equal(result.provider,"groq-hannah");
});
