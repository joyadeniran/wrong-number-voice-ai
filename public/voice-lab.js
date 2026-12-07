const $=id=>document.getElementById(id);
let token="",session=null,connected=false,busy=false,active=false,recording=false,recorder=null,stream=null,context=null,analyser=null,vuTimer=0,stoppedAt=0,voiceStarted=false,heardSpeech=false,silenceSince=0,recordChunks=[],currentSources=[],speechEndTimer=null,sessionAbort=0,authError=false;
const voiceBars=[...$("bars").children],AudioCtx=window.AudioContext||window.webkitAudioContext;
function state(label,hint,type=""){ $("state").textContent=label;$("hint").textContent=hint;const r=$("ring");r.className="ring "+type;$("badge").textContent=label;$("badge").className="pill "+(type==="active"?"live":type==="speaking"?"on":"");}
function error(message){$("error").textContent=message;$("error").classList.toggle("show",!!message);}
function updateControls(){
 $("start").disabled=!connected||active||busy;$("mic").disabled=!active||busy;$("stop").disabled=!active;$("mode").disabled=busy||active;$("export").disabled=!session;
 $("mic").textContent=recording?"Finish speaking":"Speak now";
}
async function api(path,method="GET",body,type){const headers={"Authorization":"Bearer "+token};if(body!==undefined&&type==="json")headers["Content-Type"]="application/json";else if(type)headers["Content-Type"]=type;
 const r=await fetch("/api/simulator/"+path,{method,headers,body:body===undefined?undefined:type==="json"?JSON.stringify(body):body,cache:"no-store"});let data;
 try{data=await r.json()}catch{data={};}
 if(!r.ok)throw Error(r.status===401?"Your admin token was rejected":data.error||"Request failed (HTTP "+r.status+")");return data;
}
function transcriptRow(who,text,details,trace){
 const row=document.createElement("div");row.className="turn";
 const heading=document.createElement("div");heading.className="turn-header";
 const a=document.createElement("strong");a.textContent=who;const b=document.createElement("span");b.textContent=details||"";heading.append(a,b);
 const bubble=document.createElement("div");bubble.className="utterance "+(who==="Mara"?"mara":"");bubble.textContent=text;
 row.append(heading,bubble);
 if(trace){
  const info=document.createElement("div");info.className="trace-info";info.textContent="Intent: "+trace.intent+" · "+trace.fromStage+" → "+trace.toStage+" · "+trace.provider+" · "+trace.latencyMs+" ms";
  const toggle=document.createElement("button");toggle.className="trace-toggle";toggle.textContent="Compare scripted vs AI response";
  const detail=document.createElement("div");detail.className="trace-details";detail.textContent="Story expected: "+trace.canonical+"\n\nMara actually said: "+trace.response;
  toggle.onclick=()=>detail.classList.toggle("show");
  row.append(info,toggle,detail);
 }
 return row;
}
function render(){
 if(!session)return;$("story-stage").textContent=session.stage;$("turns").textContent=session.turns;$("session").textContent="Session "+session.id.slice(0,8);
 const target=$("transcript");target.replaceChildren();target.append(transcriptRow("Mara",session.opening,"Opening"));
 for(const t of session.trace){target.append(transcriptRow("You",t.utterance,"Caller · transcribed"));target.append(transcriptRow("Mara",t.response,"Turn "+t.number+" · "+t.provider,t));}
 target.scrollTop=target.scrollHeight;updateControls();
}
async function unlockAudio(){if(!AudioCtx)throw Error("This browser does not support Web Audio playback");context=context||new AudioCtx();if(context.state==="suspended")await context.resume();}
async function playChunks(segments){
 for(const item of segments){
  if(!active)break;
  const binary=atob(item.base64);const data=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)data[i]=binary.charCodeAt(i);
  const decoded=await context.decodeAudioData(data.buffer);
  await new Promise((resolve,reject)=>{const src=context.createBufferSource();src.buffer=decoded;src.connect(context.destination);currentSources.push(src);src.onended=()=>{currentSources=currentSources.filter(x=>x!==src);resolve()};try{src.start()}catch(e){reject(e)};});
 }
}
function browserSpeak(text){return new Promise((resolve,reject)=>{if(!speechSynthesis){reject(Error("Speech playback unavailable"));return;}const u=new SpeechSynthesisUtterance(text);u.lang="en-US";u.rate=.98;const voices=speechSynthesis.getVoices();u.voice=voices.find(x=>/female|samantha|zira|victoria|aria|jenny/i.test(x.name))||voices.find(x=>x.lang.startsWith("en"))||null;u.onend=resolve;u.onerror=reject;speechSynthesis.speak(u);});}
async function speak(text){
 if(!active)return;
 busy=true;updateControls();state("Mara is speaking","Listen to Mara's reply","speaking");
 try{
  await unlockAudio();
  const result=await api("audio/speak","POST",{text},"json");
  $("voice").textContent=result.provider==="elevenlabs-sarah"?"Sarah · ElevenLabs":result.provider==="gemini-kore"?"Kore · Gemini":result.provider==="groq-hannah"?"Hannah · Groq":"Browser voice";
  if(result.segments?.length){try{await playChunks(result.segments);}catch(e){await browserSpeak(text);}}
  else await browserSpeak(text);
 }catch(e){error("Voice synthesis: "+e.message+". Using browser speech if available.");try{await browserSpeak(text);}catch{}}
 finally{busy=false;updateControls();}
}
async function stopListening(){
 if(!recording||!recorder)return;recording=false;cancelAnimationFrame(vuTimer);stoppedAt=performance.now();
 try{if(recorder.state!=="inactive")recorder.stop()}catch{}updateControls();
}
function drawMeter(){
 if(!recording||!analyser)return;
 const a=new Uint8Array(analyser.fftSize);analyser.getByteTimeDomainData(a);
 let power=0;for(const n of a){const v=(n-128)/128;power+=v*v;}
 const rms=Math.sqrt(power/a.length),level=Math.min(1,rms*17);
 for(let i=0;i<voiceBars.length;i++)voiceBars[i].style.height=(12+Math.max(0,1-Math.abs(i-4)/5)*level*46+(i%3)*2)+"px";
 if(performance.now()-voiceStarted>400&&rms>0.020){heardSpeech=true;silenceSince=0;}
 else if(heardSpeech&&rms<0.015){if(!silenceSince)silenceSince=performance.now();}
 else if(rms>=0.015)silenceSince=0;
 if((heardSpeech&&silenceSince&&performance.now()-silenceSince>1200)||performance.now()-voiceStarted>13500)stopListening();
 else vuTimer=requestAnimationFrame(drawMeter);
}
async function startListening(){
 if(!active||busy||recording)return;
 try{
  await unlockAudio();
  if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)throw Error("Browser microphone recording is unavailable. Use a recent Chrome or Edge browser over HTTPS.");
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
  const types=["audio/webm;codecs=opus","audio/webm","audio/mp4","audio/ogg"];
  const mime=types.find(t=>MediaRecorder.isTypeSupported(t));
  if(!mime)throw Error("No supported microphone recording format.");
  recorder=new MediaRecorder(stream,{mimeType:mime});recordChunks=[];
  analyser=context.createAnalyser();analyser.fftSize=1024;const input=context.createMediaStreamSource(stream);input.connect(analyser);
  voiceStarted=performance.now();heardSpeech=false;silenceSince=0;recording=true;
  recorder.ondataavailable=e=>{if(e.data?.size)recordChunks.push(e.data);};
  recorder.onstop=async()=>{
   cancelAnimationFrame(vuTimer);stream?.getTracks().forEach(t=>t.stop());stream=null;
   if(!active)return;
   const audio=new Blob(recordChunks,{type:mime});recordChunks=[];
   if(audio.size<1500){state("I didn't hear you","Try speaking a little louder");if(active&&$("handsfree").checked)await startListening();return;}
   busy=true;updateControls();state("Understanding you","Transcribing your speech with Groq Whisper");
   const serial=sessionAbort;
   try{
    const st=performance.now();const recognized=await api("audio/transcribe","POST",audio,mime);
    if(serial!==sessionAbort||!active)return;
    if(!recognized.transcript){throw Error("No words recognized. Please try again.");}
    state("Mara is thinking","Heard: "+recognized.transcript);
    const result=await api("turn","POST",{id:session.id,utterance:recognized.transcript,mode:$("mode").value},"json");
    if(serial!==sessionAbort||!active)return;
    session=result.session;render();$("last-time").textContent="STT "+recognized.latencyMs+"ms · AI "+result.turn.latencyMs+"ms";
    busy=false;await speak(result.turn.response);
    if(serial!==sessionAbort||!active)return;
    state("Your turn","Speak naturally. I'll listen after Mara finishes.");
    if($("handsfree").checked)await startListening();
   }catch(e){if(!active)return;error(e.message);state("Let's try that again","Press Speak now, or enable automatic listening");}
   finally{busy=false;updateControls();}
  };
  recorder.start();state("Listening to you","Speak now. The mic stops after a natural pause, or tap Finish speaking.","active");updateControls();vuTimer=requestAnimationFrame(drawMeter);
 }catch(e){recording=false;busy=false;stream?.getTracks().forEach(x=>x.stop());stream=null;error(e.message);state("Microphone unavailable","Check microphone permissions and try again.");updateControls();}
}
async function begin(){
 if(!connected||active)return;error("");try{
  await unlockAudio();const r=await api("new","POST",{mode:$("mode").value},"json");session=r.session;active=true;sessionAbort++;render();updateControls();
  await speak(session.opening);
  state("Your turn","Speak into your microphone.");
  if(active&&$("handsfree").checked)await startListening();
 }catch(e){error(e.message);active=false;state("Could not start","Try again after checking your browser permissions.");updateControls();}
}
function end(){active=false;sessionAbort++;cancelAnimationFrame(vuTimer);if(recording)stopListening();stream?.getTracks().forEach(t=>t.stop());stream=null;currentSources.forEach(x=>{try{x.stop()}catch{}});currentSources=[];speechSynthesis?.cancel();busy=false;recording=false;state("Session ended","Start another conversation whenever you're ready.");updateControls();}
$("connect").onclick=async()=>{const val=$("token").value.trim();if(!val)return error("Enter your admin token to begin.");token=val;error("");try{await api("list");connected=true;$("token").value="";state("Ready to talk","Start voice conversation, then speak naturally.");updateControls();}catch(e){token="";error(e.message);}};
$("token").onkeydown=e=>{if(e.key==="Enter")$("connect").click()};
$("start").onclick=begin;$("mic").onclick=()=>recording?stopListening():startListening();$("stop").onclick=end;
$("export").onclick=()=>{if(!session)return;const body=JSON.stringify({type:"voice-rehearsal",exportedAt:new Date().toISOString(),session},null,2);const a=document.createElement("a"),u=URL.createObjectURL(new Blob([body],{type:"application/json"}));a.href=u;a.download="wrong-number-voice-"+session.id.slice(0,8)+".json";document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),500);};
updateControls();
