import test from "node:test";
import assert from "node:assert/strict";
import {createSimulator} from "../src/simulator.js";
const config=()=>({GEMINI_API_KEY:"primary-key",GROQ_API_KEY:"fallback-key"});
const make=(generate)=>createSimulator({generator:generate|| (async ({canonical})=>({text:"Natural: "+canonical,provider:"gemini"})),config});
test("new session starts with Mara opening and empty trace",()=>{
 const sim=make();const s=sim.newSession();assert.match(s.opening,/Mara/);assert.equal(s.trace.length,0);assert.equal(s.stage,"intro");
});
test("natural responses, canonical, latency, intent and stage are observable",async()=>{
 let time=1000;const sim=createSimulator({clock:()=>++time,config,generator:async ({canonical})=>({text:"Natural: "+canonical,provider:"gemini"})});
 const s=sim.newSession();const result=await sim.turn({id:s.id,utterance:"yes"});
 assert.equal(result.turn.provider,"gemini");assert.equal(result.turn.fromStage,"intro");assert.equal(result.turn.toStage,"trust");assert.ok(result.turn.latencyMs>=0);assert.match(result.turn.response,/Natural:/);assert.notEqual(result.turn.canonical,result.turn.response);
});
test("simulator supplies actual previous Mara response in history",async()=>{
 const requests=[];const sim=make(async ({story,canonical})=>{requests.push(story.history.map(x=>x.text));return {text:"AI says "+canonical,provider:"gemini"};});
 const s=sim.newSession();await sim.turn({id:s.id,utterance:"yes"});await sim.turn({id:s.id,utterance:"radio tower"});
 assert.match(requests[1][1],/^AI says/);
});
test("scripted mode never invokes remote AI",async()=>{
 const sim=make(async()=>{throw Error("should not call")});const s=sim.newSession({mode:"scripted"});
 const r=await sim.turn({id:s.id,utterance:"yes"});assert.equal(r.turn.provider,"scripted");assert.equal(r.turn.response,r.turn.canonical);
});
test("model modes select only intended provider keys",async()=>{
 const keys=[];const sim=make(async ({geminiKey,groqKey,canonical})=>{keys.push([geminiKey,groqKey]);return {text:canonical,provider:geminiKey?"gemini":"groq"};});
 const s=sim.newSession();await sim.turn({id:s.id,mode:"gemini",utterance:"yes"});await sim.turn({id:s.id,mode:"groq",utterance:"tower"});
 assert.deepEqual(keys,[["primary-key",""],["","fallback-key"]]);
});
test("session stays intact if AI request fails",async()=>{
 let fail=true;const sim=make(async ({canonical})=>{if(fail)throw Error("provider failure");return {text:canonical,provider:"gemini"};});
 const s=sim.newSession();await assert.rejects(()=>sim.turn({id:s.id,utterance:"yes"}),/provider failure/);
 assert.equal(sim.state(s.id).turns,0);
 fail=false;assert.equal((await sim.turn({id:s.id,utterance:"yes"})).session.turns,1);
});
test("sim sessions are independent",async()=>{
 const sim=make();const a=sim.newSession(),b=sim.newSession();
 await sim.turn({id:a.id,utterance:"radio tower"});
 assert.equal(sim.state(b.id).stage,"intro");assert.equal(sim.state(a.id).stage,"tower");
});
test("rejects malformed inputs and unknown sessions",async()=>{
 const sim=make();const a=sim.newSession();
 await assert.rejects(()=>sim.turn({id:a.id,utterance:" "}),/Enter a message/);
 await assert.rejects(()=>sim.turn({id:"no",utterance:"yes"}),/not found/);
 assert.throws(()=>sim.newSession({mode:"invalid"}),/Invalid testing mode/);
});
test("existing phone story is unaffected by simulator",async()=>{
 const sim=make();const a=sim.newSession();await sim.turn({id:a.id,utterance:"yes"});
 assert.deepEqual(sim.list().map(x=>x.id),[a.id]);
});
