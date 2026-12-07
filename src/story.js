export const STATES=Object.freeze({INTRO:"intro",TRUST:"trust",ARCHIVE:"archive",TOWER:"tower",RESOLVED:"resolved"});
export const OPENING="Hello? Oh, thank goodness. I'm Mara. I know you don't know me, but this call shouldn't be possible. I'm calling from twenty forty-six. Can I tell you what's happening?";
export const createStory=id=>({id,stage:STATES.INTRO,trust:0,clues:[],choices:[],ending:null,turns:0,updatedAt:Date.now(),lastPrompt:"",lastResponse:"",lastIntent:"",repeat:0,history:[],focus:"",chapter:1});
const clean=s=>String(s||"").toLowerCase().replace(/[’]/g,"'").replace(/[^a-z0-9' ]/g," ").replace(/\s+/g," ").trim();
const match=(s,patterns)=>patterns.some(p=>p.test(s));
const rules={
 goodbye:[/\b(goodbye|bye|hang up|leave me alone|stop calling|not interested|end the call)\b/],
 identity:[/\b(who are you|what is your name|what's your name|i don't (even )?know you|i dont (even )?know you|who is this|why (are you )?calling me)\b/],
 doubt:[/\b(you('re| are) (not|lying)|not from the future|fake|don't believe|dont believe|can't believe|cant believe|prove it|proof|evidence|how can i trust|how do i know|why should i trust|is this real|is this a prank|are you a robot)\b/],
 empathy:[/\b(scared|afraid|terrified|worried|nervous|creepy|freaking out|this is crazy)\b/],
 time:[/\b(what (time|year|date)|when (is|does)|how (much|long).*time|what day|midnight|twenty forty six|2046)\b/],
 mission:[/\b(what (do you|should i|is happening|happened|is going on|do you need)|why (me|this number)|how can i help|what can i do|what's the plan|what is the problem)\b/],
 chime:[/\b(chime|what is the signal|what's the signal|signal mean|what does it mean)\b/],
 location:[/\b(where (are you|is it|is the|should)|which city|what city)\b/],
 advice:[/\b(what (would you|do you) (recommend|think|choose)|which is better|what should (we|i) (do|choose)|what would you do|what would you choose|you decide|your choice)\b/],
 repeat:[/\b(repeat|again|say that again|what did you say|didn't hear|couldn't hear|pardon)\b/],
 archive:[/\b(archive|archives|library|record|records|documents|files|paperwork)\b/],
 tower:[/\b(radio tower|tower|antenna|transmitter|radio station)\b/],
 reveal:[/\b(publish|reveal|release|share|expose|make public|publicize|publicise|show everyone|tell the city)\b/],
 conceal:[/\b(hide|conceal|keep (it )?secret|keep it quiet|don't release|do not release|don't reveal)\b/],
 warn:[/\b(broadcast|warn|warning|alert|evacuat|send it out|send the warning|tell everyone|put it on air)\b/],
 trace:[/\b(trace|track|triangulate|locate|follow the signal|find (the )?source|investigate the signal)\b/],
 affirmative:[/^(yes|yeah|yep|okay|ok|sure|go ahead|do it|please|alright|fine|let's do it|lets do it|carry on|continue)(\b|$)/],
 negative:[/^(no|nope|not yet|wait|hold on)(\b|$)/],
};
const is=(t,k)=>match(t,rules[k]||[]);
const says={
 identity:["I'm Mara. I work on the city's communications network, or I did before the blackout started. I didn't choose your number. It was written on a message that arrived twenty years too early.","Mara. That's my name. I'm in a communications room with a dying radio and a list of numbers. Yours is the only one that answered."],
 doubt:["You shouldn't believe me just because I say so. At eleven fifty-nine, the old clock tower stops. I heard the same prediction before the blackout. That's the only proof I can offer right now.","I can't prove the year over a phone line. All I know is the city goes dark at midnight, and this signal predicted it. Please judge me by what we uncover."],
 empathy:["I know. I'm frightened too. You don't have to make a decision immediately. I can explain what I know.","That's fair. A stranger calling from the future would scare me too. I can slow down. What do you want to know?"],
 mission:["There will be a blackout at midnight. An old radio keeps repeating CHIME, and a file at the archive might explain why. I need someone outside this timeline to help me decide what to do.","I need your judgment, not blind trust. I can investigate the city archive or go to the radio tower. You can ask questions before we choose."],
 time:["It's December seventh, twenty forty-six where I am. The last message said the blackout starts at midnight. I don't know exactly how much time this connection has.","Midnight is the deadline. The call might end sooner. I know that's not much to work with."],
 location:["I'm in the city communications room. The archive is downstairs near the old courthouse; the radio tower is on the hill. I can't tell you which city without losing the signal.","Somewhere the grid is already failing. I can reach the archive or the radio tower, but not both before midnight."],
 chime:["CHIME. That's all the transmission says. Every seven seconds, exactly the same word. I think it's a code, not a person's voice.","The word is CHIME. I don't know who is sending it. The repetition is too precise to be an accident."],
 advice:["I want to go to the tower. If there's still a live signal, we may be able to warn people. But you make the call.","I'd start with the archive. Evidence lasts longer than a radio signal. Still, you might see something I'm missing."],
};
const promptOptions={
 intro:["Can I tell you what I know?","Will you hear me out?"],
 trust:["The archive has the records. The tower has the signal. Where should I go?","I can check the archive or the radio tower. Which one?","We have time for one lead. Do you want evidence from the archive, or the signal at the tower?"],
 archive:["Do I release the file, or hide it for now?","Would you make the CHIME report public, or keep it quiet?","I need a clear choice: publish the evidence, or conceal it?"],
 tower:["Should I broadcast a warning, or trace the signal?","Do I warn everyone now, or find out who's transmitting?","One chance. Broadcast the warning, or trace the source?"],
};
function contextQuestion(next,tag){
 const a=promptOptions[tag]||promptOptions.trust;return a[Math.min(next.repeat,a.length-1)];
}
function pick(list,n){return list[Math.min(n,list.length-1)];}
function lead(next,text){next.stage=STATES.TRUST;return text+" "+contextQuestion(next,"trust");}
function archiveScene(next){next.stage=STATES.ARCHIVE;next.choices.push("archive");next.focus="archive";return "I'm in the archive. There's a sealed report marked CHIME. It says the power failure was deliberate. Someone signed it, then scratched out the name. "+contextQuestion(next,"archive");}
function towerScene(next){next.stage=STATES.TOWER;next.choices.push("tower");next.focus="tower";return "I'm at the tower. There's static everywhere. Wait, I can hear one word: CHIME. It repeats every seven seconds. I could transmit a warning, or trace the source. Which?";}
function ending(next,key,choice,line){next.stage=STATES.RESOLVED;next.ending=key;next.choices.push(choice);next.focus="";return line;}
function ask(next,tag){const n=(next.repeat||0)+(next.lastIntent==="clarify"?1:0);const a=promptOptions[tag]||promptOptions.trust;const prompt=a[Math.min(n,a.length-1)];return prompt+(n>=2?" You can ask me questions first if you'd rather.":"");}
export function advanceStory(story,utterance){
 const t=clean(utterance),next={...story,clues:[...(story.clues||[])],choices:[...(story.choices||[])],history:[...(story.history||[])],turns:(story.turns||0)+1,updatedAt:Date.now()};
 const respond=(line,intent="unknown",prompt=next.stage)=>{if(next.lastIntent===intent&&intent!=="choice")next.repeat=(next.repeat||0)+1;else next.repeat=0;next.lastIntent=intent;next.lastResponse=line;next.lastPrompt=prompt;next.history.push({role:"caller",text:String(utterance||"").slice(0,350)},{role:"mara",text:line});next.history=next.history.slice(-60);if(next.stage===STATES.INTRO&&next.turns>=2&&["identity","doubt","empathy","time","chime","location","mission","advice"].includes(intent))next.stage=STATES.TRUST;return {story:next,response:line,intent};};
 if(!t)return respond("Sorry, the line crackled. Can you repeat that?","silence");
 if(is(t,"goodbye"))return respond("Of course. Thank you for answering. I'll be here if you call again.","goodbye");
 if(next.stage===STATES.RESOLVED){
  if(is(t,"identity")||is(t,"doubt"))return respond("It's still Mara. I remember the choice we made. "+(next.ending==="evacuation"?"The evacuation warning went through.":"The outcome was "+next.ending+".")+" Something else is coming through on the radio.","memory");
  return respond("I remember what you did. We chose "+next.choices.join(" and ")+". It changed the city. But there's a new transmission and it has your number. We need another chapter.","memory");
 }
 // Interpret explicit decisions before general conversational questions.
 if(next.stage===STATES.ARCHIVE){
  if(is(t,"conceal")&&!is(t,"reveal"))return respond(ending(next,"silence","hide","I've hidden the report. The city is quiet, but whoever wrote CHIME is still out there. I hope we did the right thing."),"choice");
  if(is(t,"reveal")&&!is(t,"conceal"))return respond(ending(next,"truth","publish","I'm releasing the report. People can finally see the truth. Wait... I can hear people moving outside. Your decision gave them a chance."),"choice");
 }
 if(next.stage===STATES.TOWER){
  if(is(t,"warn")&&!is(t,"trace"))return respond(ending(next,"evacuation","warn","It's broadcasting. The warning is out. I can hear sirens. People are getting clear of the grid. You did that. Thank you."),"choice");
  if(is(t,"trace")&&!is(t,"warn"))return respond(ending(next,"source","trace","I've traced it. The broadcast came from inside the power grid. The sender... they know your name. I've saved the location. We need to talk again."),"choice");
 }
 if(next.stage===STATES.INTRO||next.stage===STATES.TRUST){
  if(is(t,"archive")&&!is(t,"tower"))return respond(archiveScene(next),"choice","archive");
  if(is(t,"tower")&&!is(t,"archive"))return respond(towerScene(next),"choice","tower");
 }
 // Questions get answers before the conversation asks for any decision.
 if(is(t,"identity"))return respond(pick(says.identity,next.repeat)+" "+(next.stage===STATES.INTRO?"Can I explain what's going on?":"What would help you trust me?"),"identity");
 if(is(t,"doubt")){next.trust--;return respond(pick(says.doubt,next.repeat)+" "+(next.stage===STATES.INTRO?"Can I tell you more?":"What should I check to convince you?"),"doubt");}
 if(is(t,"empathy"))return respond(pick(says.empathy,next.repeat),"empathy");
 if(is(t,"time"))return respond(pick(says.time,next.repeat)+" "+(next.stage===STATES.INTRO?"Can I tell you what's happening?":""),"time");
 if(is(t,"chime"))return respond(pick(says.chime,next.repeat)+(next.stage===STATES.TOWER?" Do you want to warn the city or trace it?":""),"chime");
 if(is(t,"location"))return respond(pick(says.location,next.repeat),"location");
 if(is(t,"mission"))return respond(pick(says.mission,next.repeat),"mission");
 if(is(t,"advice"))return respond(next.stage===STATES.TOWER?"I'd warn people now. Tracing it could wait, but an evacuation can't. The decision is yours.":next.stage===STATES.ARCHIVE?"I'd publish it. If CHIME is real, people deserve to know. But you decide.":pick(says.advice,next.repeat),"advice");
 if(is(t,"repeat"))return respond(next.lastResponse||"I'm Mara. There's a blackout coming. Can I explain?","repeat");
 if(next.stage===STATES.INTRO){
  if(is(t,"affirmative")){next.trust++;return respond(lead(next,"Thank you. I work with the city's radio network. There's a blackout coming at midnight. A clue points to the archive and another to the radio tower."),"consent","trust");}
  if(is(t,"negative"))return respond("That's okay. I know this sounds impossible. Ask me anything before you decide.","decline");
  return respond("I'm sorry, I didn't quite follow that. I'm Mara, and there's a blackout coming. What would you like to know?","unknown");
 }
 if(next.stage===STATES.TRUST){
  if(is(t,"affirmative"))return respond("I appreciate it. Let me be specific. Do you want me to check the archive, or the radio tower?","clarify");
  if(is(t,"negative"))return respond("All right. We don't have to choose yet. Is there something you're worried about?","decline");
  return respond(ask(next,"trust"),"clarify");
 }
 if(next.stage===STATES.ARCHIVE){
  if(is(t,"affirmative"))return respond("I want to be sure which action you mean. Release the report, or keep it hidden?","clarify");
  if(is(t,"negative"))return respond("All right. I won't touch it yet. Tell me what you're thinking.","decline");
  return respond(ask(next,"archive"),"clarify");
 }
 if(next.stage===STATES.TOWER){
  if(is(t,"affirmative"))return respond("I can do it, but I need to know what you mean: broadcast the evacuation warning, or trace the signal?","clarify");
  if(is(t,"negative"))return respond("Okay, I'm holding. What would you like to know before we decide?","decline");
  return respond(ask(next,"tower"),"clarify");
 }
 return respond("The line broke up. Could you say that again?","unknown");
}
export const recallGreeting=story=>!story||!(story.turns||0)?OPENING:story.ending?"Mara here. You called back. I remember you. We chose "+story.choices.join(" and ")+". The city changed, but there's something new on the radio.":"Oh, it's you. I'm so glad you're back. We were "+(story.stage===STATES.TOWER?"at the radio tower":story.stage===STATES.ARCHIVE?"in the archive":"trying to understand the blackout")+". I remember. Where should we pick up?";
