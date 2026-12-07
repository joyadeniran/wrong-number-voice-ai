import test from "node:test";import assert from "node:assert/strict";
import {createStory,advanceStory,recallGreeting,STATES} from "../src/story.js";
import {callXml,anonymizePhone} from "../src/voice.js";
test("opening playable",()=>{const s=createStory("guest");assert.equal(s.stage,STATES.INTRO);assert.match(recallGreeting(s),/2046|forty-six/);});
test("archive publication",()=>{let s=createStory("guest");for(const m of ["I trust you","check archive","publish file"])s=advanceStory(s,m).story;assert.equal(s.ending,"truth");assert.deepEqual(s.choices,["archive","publish"]);});
test("tower warning",()=>{let s=createStory("guest");for(const m of ["yes","radio tower","broadcast warning"])s=advanceStory(s,m).story;assert.equal(s.ending,"evacuation");});
test("no silent decision",()=>{let s=createStory("guest");s=advanceStory(s,"yes").story;s=advanceStory(s,"bananas").story;assert.equal(s.stage,STATES.TRUST);});
test("phone pseudonymization",()=>{const a=anonymizePhone("+12025550123","secret");assert.equal(a,anonymizePhone("+12025550123","secret"));assert.ok(!a.includes("2025550123"));});
test("secure TwiML",()=>assert.match(callXml("https://example.com"),/wss:\/\/example.com\/relay/));
