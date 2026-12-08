import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {EventEmitter} from 'node:events';
import {createOrcGateway} from '../src/orc-gateway.js';
const base='https://voice.example.com',auth='fixture-only',sid='CA'+'a'.repeat(32),token='b'.repeat(64),code='1234567890123456',number='+16206043286',clock=()=>1000000;
function sign(path,body,root=base){return createHmac('sha1',auth).update(root+path+Object.keys(body).sort().map(k=>k+body[k]).join('')).digest('base64')}
const incoming={CallSid:sid,To:number,From:'+15555550123'};
function harness(fetcher=async()=>new Response(JSON.stringify({token,expiresAt:clock()+900000}))){
 return createOrcGateway({base,auth,enabled:true,fetcher,now:clock});
}
test('disabled or unsigned ingress rejects; existing number is the only allowed destination',async()=>{
 const off=createOrcGateway({base,auth});assert.equal((await off.handle('/orc',incoming,sign('/orc',incoming))).status,503);
 const g=harness();assert.equal((await g.handle('/orc',incoming,'bad')).status,403);
 const other={...incoming,To:'+15555550111'};assert.equal((await g.handle('/orc',other,sign('/orc',other))).status,403);
});
test('signed incoming call requests keypad code without speaking private context',async()=>{
 const g=harness(),r=await g.handle('/orc',incoming,sign('/orc',incoming));assert.equal(r.status,200);assert.match(r.xml,/input="dtmf" numDigits="16"/);assert.match(r.xml,/action="https:\/\/voice.example.com\/orc\/verify"/);assert.doesNotMatch(r.xml,/ConversationRelay/);
});
test('redeems pairing once and binds single-use nonce to call SID; bearer stays server-side',async()=>{
 const seen=[],g=harness(async(url,opts)=>{seen.push({url,body:JSON.parse(opts.body)});return new Response(JSON.stringify({token,expiresAt:clock()+900000}))});
 const b={...incoming,Digits:code},r=await g.handle('/orc/verify',b,sign('/orc/verify',b));assert.equal(r.status,200);assert.match(r.xml,/ConversationRelay/);assert.ok(!r.xml.includes(token));assert.ok(!r.xml.includes(code));assert.equal(seen[0].url,'https://crosthq.com/api/phone/redeem');assert.deepEqual(seen[0].body,{code,callSid:sid});
 const nonce=r.xml.match(/name="relayNonce" value="([a-f0-9]+)"/)[1];assert.equal(g.consume('CA'+'c'.repeat(32),nonce),null);assert.equal(g.consume(sid,nonce).token,token);assert.equal(g.consume(sid,nonce),null);
 assert.equal(g.validUpgrade(sign('/orc-relay',{},'wss://voice.example.com')),true);assert.equal(g.validUpgrade('bad'),false);
});
test('invalid code and failed backend cannot connect a relay',async()=>{
 let called=0;const g=harness(async()=>{called++;return new Response('{}',{status:401})});
 let b={...incoming,Digits:'1'};let r=await g.handle('/orc/verify',b,sign('/orc/verify',b));assert.doesNotMatch(r.xml,/ConversationRelay/);assert.equal(called,0);
 b={...incoming,Digits:code};r=await g.handle('/orc/verify',b,sign('/orc/verify',b));assert.doesNotMatch(r.xml,/ConversationRelay/);assert.equal(called,1);
});
test('authenticated websocket uses Crost for a turn and revokes on disconnect',async()=>{
 const calls=[];const g=harness(async(url,opts)=>{const body=JSON.parse(opts.body);calls.push({url,body,authorization:opts.headers.authorization});return new Response(JSON.stringify(url.endsWith('/redeem')?{token,expiresAt:clock()+900000}:url.endsWith('/turn')?{reply:'I verified the approved repository.'}:{ended:true}))});
 const b={...incoming,Digits:code},r=await g.handle('/orc/verify',b,sign('/orc/verify',b)),nonce=r.xml.match(/name="relayNonce" value="([a-f0-9]+)"/)[1];
 class WS extends EventEmitter{readyState=1;sent=[];send(s){this.sent.push(JSON.parse(s))}close(){this.readyState=3;this.emit('close')}}
 const ws=new WS();g.bind(ws);ws.emit('message',Buffer.from(JSON.stringify({type:'setup',callSid:sid,customParameters:{relayNonce:nonce}})));assert.match(ws.sent[0].token,/connected to Orc/);
 ws.emit('message',Buffer.from(JSON.stringify({type:'prompt',last:true,voicePrompt:'List repositories'})));await new Promise(r=>setImmediate(r));assert.equal(ws.sent.at(-1).token,'I verified the approved repository.');assert.equal(calls[1].authorization,'Bearer '+token);assert.equal(calls[1].body.message,'List repositories');
 ws.close();await new Promise(r=>setImmediate(r));assert.match(calls.at(-1).url,/\/end$/);
});
test('keypad digits confirm a pending action through Crost and the result is spoken',async()=>{
 const calls=[];const g=harness(async(url,opts)=>{const body=JSON.parse(opts.body);calls.push({url,body,authorization:opts.headers.authorization});return new Response(JSON.stringify(url.endsWith('/redeem')?{token,expiresAt:clock()+900000}:url.endsWith('/confirm')?{reply:'Done. Branch created: orc/test.'}:{ended:true}))});
 const b={...incoming,Digits:code},r=await g.handle('/orc/verify',b,sign('/orc/verify',b)),nonce=r.xml.match(/name="relayNonce" value="([a-f0-9]+)"/)[1];
 assert.match(r.xml,/dtmfDetection="true"/);
 class WS extends EventEmitter{readyState=1;sent=[];send(s){this.sent.push(JSON.parse(s))}close(){this.readyState=3;this.emit('close')}}
 const ws=new WS();g.bind(ws);ws.emit('message',Buffer.from(JSON.stringify({type:'setup',callSid:sid,customParameters:{relayNonce:nonce}})));
 for(const digit of ['4','7','1'])ws.emit('message',Buffer.from(JSON.stringify({type:'dtmf',digit})));
 await new Promise(r=>setImmediate(r));assert.equal(calls.filter(c=>c.url.endsWith('/confirm')).length,0);
 ws.emit('message',Buffer.from(JSON.stringify({type:'dtmf',digit:'9'})));await new Promise(r=>setImmediate(r));
 const c=calls.find(x=>x.url.endsWith('/confirm'));assert.deepEqual(c.body,{callSid:sid,digits:'4719'});assert.equal(c.authorization,'Bearer '+token);
 assert.equal(ws.sent.at(-1).token,'Done. Branch created: orc/test.');
 ws.emit('message',Buffer.from(JSON.stringify({type:'dtmf',digit:'*'})));ws.emit('message',Buffer.from(JSON.stringify({type:'dtmf',digit:'x'})));
 await new Promise(r=>setImmediate(r));assert.equal(calls.filter(x=>x.url.endsWith('/confirm')).length,1);
 ws.close();
});
test('keypad digits before pairing never reach Crost',async()=>{
 let called=0;const g=harness(async()=>{called++;return new Response('{}')});
 class WS extends EventEmitter{readyState=1;sent=[];send(s){this.sent.push(JSON.parse(s))}close(){this.readyState=3;this.emit('close')}}
 const ws=new WS();g.bind(ws);ws.emit('message',Buffer.from(JSON.stringify({type:'dtmf',digit:'1'})));await new Promise(r=>setImmediate(r));
 assert.equal(called,0);assert.equal(ws.readyState,3);
});
