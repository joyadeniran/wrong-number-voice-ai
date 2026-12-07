const el=id=>document.getElementById(id);
let token="",session=null,busy=false,connected=false;
const samples={
 skeptic:["Who are you?","You're not from the future.","I don't even know you.","What do you need from me?","What would you do?"],
 tower:["Yes, I'm listening.","Radio tower.","What is CHIME?","Go ahead.","Broadcast the warning."],
 archive:["Tell me what's happening.","Check the city archive.","Why should I trust this?","Reveal the report."]
};
const status=(message,isError=false)=>{const target=el("error");target.textContent=message;target.classList.toggle("show",Boolean(message));target.style.color=isError?"#f0b8a9":"#d9cbb9"};
function setConnected(value){connected=value;el("dot").classList.toggle("ready",value);el("connection").textContent=value?"Admin connected":"Not connected";el("new").disabled=!value;}
function controls(){el("message").disabled=!session||busy;el("send").disabled=!session||busy;el("export").disabled=!session;el("new").disabled=!connected||busy;el("mode").disabled=busy;}
async function api(path,method="GET",payload){
 if(!token)throw Error("Enter the admin token");
 const result=await fetch("/api/simulator/"+path,{method,headers:{"Authorization":"Bearer "+token,...(payload?{"Content-Type":"application/json"}:{})},body:payload?JSON.stringify(payload):undefined,cache:"no-store"});
 let data={};try{data=await result.json()}catch{}
 if(!result.ok)throw Error(result.status===401?"Invalid admin token":data.error||"Request failed ("+result.status+")");
 return data;
}
function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function message(role,text,meta){const r=node("div","bubble-row "+(role==="caller"?"caller":"mara"));r.append(node("div","speaker",role==="caller"?"Caller":"Mara"));r.append(node("div","bubble",text));if(meta)r.append(node("div","turn-meta",meta));return r;}
function showChat(){const root=el("chat");root.replaceChildren();if(!session)return;root.append(message("mara",session.opening,"Opening · Twilio voice not simulated"));for(const t of session.trace){root.append(message("caller",t.utterance));root.append(message("mara",t.response,t.provider+" · "+t.latencyMs+" ms"));}root.scrollTop=root.scrollHeight;}
function traceCard(t){
 const item=node("div","trace-card"),head=node("div","trace-header"),label=node("strong",null,"TURN "+t.number);label.style.fontSize="11px";
 const badge=node("span","pill "+(t.provider==="gemini"?"gemini":t.provider==="groq"?"groq":"scripted"),t.provider.toUpperCase());
 head.append(label,badge);item.append(head);
 const grid=node("div","trace-grid");
 for(const [label,value] of [["Intent",t.intent],["Stage",t.fromStage+" → "+t.toStage],["Latency",t.latencyMs+" ms"],["Ending",t.ending||"Pending"]]){
  const cell=node("div","trace-cell");cell.append(node("span",null,label),node("b",null,value));grid.append(cell);
 }item.append(grid);
 for(const [label,value,cls] of [["Caller said",t.utterance,""],["Story expected",t.canonical,""],["Mara replied",t.response,"actual"]]){item.append(node("div","trace-label",label),node("div","trace-text "+cls,value));}
 return item;
}
function render(){
 if(!session)return;
 el("session-id").textContent="Test session · "+session.id.slice(0,8);
 el("stage").textContent=session.stage;el("turns").textContent=String(session.turns);
 el("latency").textContent=session.trace.length?session.trace.at(-1).latencyMs+" ms":"—";
 const root=el("trace");root.replaceChildren();
 if(session.trace.length){for(const t of [...session.trace].reverse())root.append(traceCard(t));}
 else root.append(node("div","trace-empty","The full reasoning trace will appear here after your first message."));
 showChat();controls();
}
async function makeSession(){
 if(busy)return;busy=true;controls();status("");
 try{const data=await api("new","POST",{mode:el("mode").value});session=data.session;render();el("message").focus();}
 catch(e){status(e.message,true)}
 finally{busy=false;controls();}
}
async function send(utterance){
 const input=String(utterance||"").trim();if(!input||!session||busy)return;
 busy=true;controls();status("");el("progress").textContent="Mara is responding…";
 try{const result=await api("turn","POST",{id:session.id,utterance:input,mode:el("mode").value});session=result.session;el("message").value="";render();}
 catch(e){status(e.message,true)}
 finally{busy=false;controls();el("progress").textContent="Enter to send · Shift + Enter for a new line";}
}
el("connect").addEventListener("click",async()=>{
 token=el("token").value.trim();status("");
 try{await api("list");setConnected(true);el("token").value="";if(!session)await makeSession();}
 catch(e){token="";setConnected(false);status(e.message,true)}
});
el("token").addEventListener("keydown",e=>{if(e.key==="Enter")el("connect").click();});
el("new").addEventListener("click",makeSession);
el("send").addEventListener("click",()=>send(el("message").value));
el("message").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send(el("message").value);}});
el("mode").addEventListener("change",()=>{if(!busy&&session)status("Model change applies to the next turn. Start a new conversation for a clean comparison.");});
document.querySelectorAll("[data-scenario]").forEach(btn=>btn.addEventListener("click",async()=>{
 const lines=samples[btn.dataset.scenario]||[];
 if(!connected||busy){status("Connect securely before running a scenario.",true);return;}
 busy=true;controls();status("");
 try{
  const newData=await api("new","POST",{mode:el("mode").value});
  session=newData.session;render();
  for(let i=0;i<lines.length;i++){
   el("progress").textContent="Running scenario: turn "+(i+1)+" of "+lines.length;
   const result=await api("turn","POST",{id:session.id,utterance:lines[i],mode:el("mode").value});
   session=result.session;render();
  }
  status("Scenario completed: "+lines.length+" turns. Review the exact replies and turn trace.");
 }catch(error){status("Scenario stopped: "+error.message,true);}
 finally{busy=false;controls();el("progress").textContent="Enter to send · Shift + Enter for a new line";}
}));
el("export").addEventListener("click",()=>{
 if(!session)return;
 const contents=JSON.stringify({app:"Wrong Number",kind:"isolated-simulator",exportedAt:new Date().toISOString(),session},null,2);
 const blob=new Blob([contents],{type:"application/json"});const url=URL.createObjectURL(blob);
 const link=document.createElement("a");link.href=url;link.download="wrong-number-simulation-"+session.id.slice(0,8)+".json";document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
controls();
