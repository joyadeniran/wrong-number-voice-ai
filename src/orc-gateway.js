import {randomBytes} from 'node:crypto';
import {xmlEscape,verifyTwilioSignature} from './voice.js';
const CALL=/^CA[0-9a-f]{32}$/i, TOKEN=/^[0-9a-f]{64}$/;
const response=(inner)=>'<?xml version="1.0" encoding="UTF-8"?><Response>'+inner+'</Response>';
const reject=(message='Phone access was not verified. Generate a new pairing code in Crost settings and call again.')=>response('<Say>'+xmlEscape(message)+'</Say><Hangup/>');
export function createOrcGateway({base,auth,enabled=false,number='+16206043286',fetcher=fetch,now=Date.now,voiceId=process.env.ELEVENLABS_VOICE_ID||'EXAVITQu4vr4xnSDxMaL',crostOrigin='https://crosthq.com'}={}){
 const pending=new Map(),root=String(base||'').replace(/\/$/,'');
 const configured=()=>enabled&&!!auth&&/^https:\/\/[^/]+$/.test(root)&&crostOrigin==='https://crosthq.com';
 const clearExpired=()=>{for(const [key,s] of pending)if(s.pendingUntil<=now())pending.delete(key)};
 const signed=(path,body,signature)=>configured()&&verifyTwilioSignature(root+path,body,signature,auth);
 async function crost(action,body,token,timeout=8000){
  const r=await fetcher(crostOrigin+'/api/phone/'+action,{method:'POST',headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(timeout),redirect:'error'});
  if(!r.ok)return {ok:false,status:r.status};
  return {ok:true,data:await r.json()};
 }
 async function handle(path,body,signature){
  if(!configured())return {status:503,xml:reject('Orc phone access is not enabled yet.')};
  if(!signed(path,body,signature))return {status:403,xml:reject('Invalid call.')};
  if(!CALL.test(body.CallSid||'')||body.To!==number)return {status:403,xml:reject('Invalid call.')};
  if(path==='/orc')return {status:200,xml:response('<Gather input="dtmf" numDigits="16" timeout="20" finishOnKey="" actionOnEmptyResult="true" method="POST" action="'+xmlEscape(root+'/orc/verify')+'"><Say>Welcome to Orc. Open Crost settings, generate your phone pairing code, and enter all sixteen digits on your keypad. Do not speak the code aloud.</Say></Gather><Hangup/>')};
  if(path!=='/orc/verify')return {status:404,xml:reject()};
  if(!/^\d{16}$/.test(body.Digits||''))return {status:200,xml:reject()};
  clearExpired();
  if(pending.size>=8||[...pending.values()].some(s=>s.callSid===body.CallSid))return {status:200,xml:reject('A connection is already being established. Please call again.')};
  let result;
  try{result=await crost('redeem',{code:body.Digits,callSid:body.CallSid})}catch{return {status:200,xml:reject('Crost could not verify your call. Please try a new code.')};}
  const token=result.data?.token,expiresAt=result.data?.expiresAt;
  if(!result.ok||typeof token!=='string'||!TOKEN.test(token)||!Number.isFinite(expiresAt)||expiresAt<=now()||expiresAt>now()+16*60000)return {status:200,xml:reject()};
  const nonce=randomBytes(32).toString('hex');
  pending.set(nonce,{token,callSid:body.CallSid,expiresAt,pendingUntil:now()+45000});
  const wsUrl=root.replace(/^https:/,'wss:')+'/orc-relay';
  return {status:200,xml:response('<Connect><ConversationRelay url="'+xmlEscape(wsUrl)+'" language="en-US" ttsProvider="ElevenLabs" voice="'+xmlEscape(voiceId)+'" interruptible="speech" interruptSensitivity="medium" reportInputDuringAgentSpeech="speech" turnDetection="true" turnMinSilence="350" speechTimeout="1100" dtmfDetection="true"><Parameter name="relayNonce" value="'+nonce+'"/></ConversationRelay></Connect><Hangup/>')};
 }
 function consume(callSid,nonce){
  clearExpired();
  if(!CALL.test(callSid||'')||!TOKEN.test(nonce||''))return null;
  const session=pending.get(nonce);
  if(!session||session.callSid!==callSid||session.expiresAt<=now())return null;
  pending.delete(nonce);
  return session;
 }
 const validUpgrade=signature=>configured()&&verifyTwilioSignature(root.replace(/^https:/,'wss:')+'/orc-relay',{},signature,auth);
 function bind(ws){
  let session=null,busy=false,closed=false,epoch=0,expiryTimer=null,digits='',digitTimer=null;
  const send=text=>{if(ws.readyState===1)ws.send(JSON.stringify({type:'text',token:text,last:true}));};
  const setupTimer=setTimeout(()=>{if(!session)ws.close(1008,'Pairing required');},10000);
  setupTimer.unref?.();
  const end=()=>{if(closed)return;closed=true;clearTimeout(setupTimer);clearTimeout(expiryTimer);clearTimeout(digitTimer);epoch++;if(session)void crost('end',{callSid:session.callSid},session.token,5000).catch(()=>{});};
  ws.on('close',end);
  ws.on('message',async raw=>{
   try{
    const m=JSON.parse(raw.toString());
    if(m.type==='setup'){
     if(session||closed){ws.close(1008,'Invalid setup');return;}
     session=consume(m.callSid,m.customParameters?.relayNonce);
     if(!session){ws.close(1008,'Pairing required');return;}
     clearTimeout(setupTimer);
     expiryTimer=setTimeout(()=>{send('This private call session has expired. Please generate a new pairing code.');ws.close(1000,'Session expired');},Math.max(1,session.expiresAt-now()));
     expiryTimer.unref?.();
     console.info('Orc paired call established');
     send('You are connected to Orc, your Crost chief of staff. How can I help?');
     return;
    }
    if(!session||closed){ws.close(1008,'Pairing required');return;}
    if(m.type==='interrupt'){epoch++;return;}
    // Keypad: four digits confirm the action Orc just read back. * clears what was typed.
    if(m.type==='dtmf'){
     const d=String(m.digit||'');clearTimeout(digitTimer);
     if(d==='*'||d==='#'){digits='';return;}
     if(!/^[0-9]$/.test(d))return;
     digits+=d;digitTimer=setTimeout(()=>{digits='';},10000);digitTimer.unref?.();
     if(digits.length<4)return;
     const code=digits;digits='';clearTimeout(digitTimer);
     if(busy){send('One moment, I am still working on your last request.');return;}
     await run('confirm',{callSid:session.callSid,digits:code},'Checking that code in Crost.');
     return;
    }
    if(m.type!=='prompt'||m.last!==true)return;
    if(busy)return;
    const message=typeof m.voicePrompt==='string'?m.voicePrompt.trim().slice(0,1800):'';
    if(!message)return;
    await run('turn',{callSid:session.callSid,message},'I am checking that in Crost.');
   }catch{if(!session)ws.close(1008,'Invalid message');else send('I could not understand that. Please try again.');}
  });
  async function run(action,body,fillerText){
    if(session.expiresAt<=now()){ws.close(1000,'Session expired');return;}
    busy=true;const turn=++epoch;
    let filler;
    try{
     filler=setTimeout(()=>{if(!closed&&epoch===turn)send(fillerText);},2200);
     const r=await crost(action,body,session.token,58000);
     if(closed||turn!==epoch)return;
     if(!r.ok){
      if(r.status===401){send('Your call session has ended. Please generate a new code and call again.');ws.close(1000,'Session ended');return;}
      send('Crost could not confirm that request. Please check your conversation in Crost before trying it again.');return;
     }
     const reply=typeof r.data?.reply==='string'?r.data.reply.trim().slice(0,1400):'';
     send(reply||'Please check the conversation in Crost.');
    }catch{if(!closed&&turn===epoch)send('I could not confirm the result. Please check Crost before retrying.');}
    finally{clearTimeout(filler);busy=false;}
  }
 }
 return {configured,handle,validUpgrade,consume,bind};
}
