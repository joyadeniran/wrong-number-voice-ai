import test from "node:test";import assert from "node:assert/strict";
import {createStory,advanceStory,recallGreeting,STATES} from "../src/story.js";
import {callXml,anonymizePhone} from "../src/voice.js";
const play=(...lines)=>lines.reduce((r,line)=>advanceStory(r.story,line),{story:createStory("guest"),response:""});
test("greeting introduces Mara without assuming consent",()=>assert.match(recallGreeting(createStory("guest")),/Can I tell you/));
test("archival route and ending",()=>{const r=play("yes","check the archive","publish the evidence");assert.equal(r.story.ending,"truth");});
test("tower warns",()=>assert.equal(play("yes","radio tower","broadcast the warning").story.ending,"evacuation"));
test("tower traces",()=>assert.equal(play("yes","radio tower","trace the source").story.ending,"source"));
test("scepticism is answered",()=>{const r=play("You're not from the future");assert.match(r.response,/believe|prove|proof/i);assert.equal(r.story.stage,STATES.INTRO);});
test("identity challenged",()=>assert.match(play("yes","I don't even know you").response,/Mara/));
test("who are you at opening",()=>assert.match(play("who are you").response,/Mara/));
test("don't jump to action on go ahead",()=>{const r=play("yes","radio tower","go ahead");assert.equal(r.story.stage,STATES.TOWER);});
test("word chime explained",()=>assert.match(play("yes","radio tower","Chime").response,/seven seconds/));
test("asks for opinion",()=>assert.match(play("yes","radio tower","what would you do").response,/I'd warn/i));
test("natural warning phrasing",()=>assert.equal(play("yes","radio tower","send it out").story.ending,"evacuation"));
test("call transcript replay",()=>{const r=play("thank you","You're not from the future","I don't even know you","radio tower it is","Chime","Yes, go ahead","Broadcast it");assert.equal(r.story.ending,"evacuation");});
test("unrelated utterance preserves stage",()=>assert.equal(play("yes","saffron").story.stage,STATES.TRUST));
test("saying no avoids automatic choice",()=>assert.equal(play("yes","radio tower","no, wait").story.stage,STATES.TOWER));
test("does not keep repeating identical prompt",()=>{const a=play("yes","random").response;const b=play("yes","random","random").response;assert.notEqual(a,b);});
test("natural no inside know doesn't trigger decline",()=>assert.notEqual(play("I know").intent,"decline"));
test("follows caller end request",()=>assert.match(play("goodbye").response,/thank you/i));
test("memory retains history",()=>{const r=play("yes","radio tower");assert.equal(r.story.history.length,4);assert.match(recallGreeting(r.story),/remember/i)});
test("phone anonymization",()=>assert.equal(anonymizePhone("+12025550123","secret"),anonymizePhone("+12025550123","secret")));
test("ElevenLabs voice configured",()=>assert.match(callXml("https://example.com"),/ttsProvider="ElevenLabs"/));

test("semantic turn detection enabled",()=>{const xml=callXml("https://example.com");assert.match(xml,/turnDetection="true"/);assert.match(xml,/speechTimeout="1100"/);});

test("extended natural inquiry progresses beyond intro",()=>{const result=play("who are you","how do i know you're real");assert.equal(result.story.stage,STATES.TRUST);});
test("seven question turns cannot remain indefinitely at introduction",()=>{const result=play("who are you","prove it","where are you","what time is it","what do you need","what is chime","what would you do");assert.notEqual(result.story.stage,STATES.INTRO);assert.equal(result.story.turns,7);});
