export const OPENING = "Hello? You answered. I'm Mara. I know this sounds impossible, but I'm calling from December seventh, twenty forty-six. I need your help. Please, just hear me out.";
export const STATES=Object.freeze({INTRO:"intro",TRUST:"trust",ARCHIVE:"archive",TOWER:"tower",RESOLVED:"resolved"});
export const createStory=id=>({id,stage:STATES.INTRO,trust:0,clues:[],choices:[],ending:null,turns:0,updatedAt:Date.now(),lastPrompt:""});
const contains=(s,...phrases)=>phrases.some(p=>new RegExp("\\b"+p.replace(/[.*+?^$()|[\]{}]/g,"\\$&").replace(/\\ /g,"\\s+")+"\\b","i").test(s));
const disbelief=s=>contains(s,"not from the future","you are lying","you're lying","dont believe","don't believe","i dont believe","i don't believe","prove it","proof","evidence","who are you","dont know you","don't know you","i dont know you","i don't know you","i don't even know you","i dont even know you","why should i trust","how do i know");
const pause=s=>contains(s,"stop","hang up","goodbye","leave me alone","not interested");
const archive=s=>contains(s,"archive","archives","library","records","file room","documents");
const tower=s=>contains(s,"radio tower","tower","antenna","transmitter");
const publicize=s=>contains(s,"publish","reveal","release","make public","share the file","tell everyone","expose");
const conceal=s=>contains(s,"hide","keep secret","keep it secret","conceal","don't reveal","do not reveal");
const warn=s=>contains(s,"broadcast","broadcast it","broadcast the warning","warn","warning","send the warning","alert","evacuate","tell everyone");
const trace=s=>contains(s,"trace","track","follow the signal","find the source","locate","source");
const clarify={
 intro:"I know this is a strange call. You can ask who I am, or tell me whether you're willing to listen.",
 trust:"I can check the archive for clues, or climb the radio tower to investigate the signal. Which sounds safer to you?",
 archive:"The file could help people, but publishing it might expose us. Should I reveal it or keep it hidden?",
 tower:"There are two different actions: warn the city right now, or trace the signal to learn who sent it. Which one?",
};
const responses={
 doubt:"You shouldn't trust me yet. I wouldn't either. At eleven fifty-nine, the clock tower stops. It's the first sign of the blackout. You can ask me something, or help me investigate the city archive or the radio tower.",
 archive:"I'm at the archive. There's a sealed report marked CHIME. It says the power failure was deliberate. I can release the evidence, or hide it until we know who wrote it. What do you think?",
 tower:"I made it to the radio tower. A voice keeps repeating one word: CHIME. I can broadcast an evacuation warning, or trace the transmission back to its source. Your call.",
};
export function advanceStory(story,utterance){
 const t=String(utterance||"").toLowerCase().replace(/[’]/g,"'").replace(/[^a-z0-9' ]/g," ").replace(/\s+/g," ").trim();
 const next={...story,clues:[...(story.clues||[])],choices:[...(story.choices||[])],turns:(story.turns||0)+1,updatedAt:Date.now()};
 const say=(response,lastPrompt="")=>{next.lastPrompt=lastPrompt;return {story:next,response};};
 if(!t)return say("I couldn't make that out. Could you say it again?",story.lastPrompt);
 if(pause(t))return say("Okay. I'm sorry I startled you. I won't keep you. If you call back, I'll remember where we left off.");
 if(next.stage===STATES.RESOLVED)return say("I remember you. We chose "+(next.choices.join(" and ")||"to help")+". The outcome was "+next.ending+". A second signal is coming through. I think our story is only beginning.");
 if(next.stage===STATES.INTRO){
  if(disbelief(t)){next.trust--;next.stage=STATES.TRUST;return say(responses.doubt,"leads");}
  if(archive(t)){next.stage=STATES.ARCHIVE;next.choices.push("archive");return say(responses.archive,"archive");}
  if(tower(t)){next.stage=STATES.TOWER;next.choices.push("tower");return say(responses.tower,"tower");}
  if(contains(t,"yes","okay","ok","sure","go on","listening","go ahead","help","trust")){next.trust++;next.stage=STATES.TRUST;return say("Thank you. The blackout begins at midnight. We have two leads, the city archive and the radio tower. Where should I start?","leads");}
  return say("I know this is a lot. My name is Mara, and I don't expect you to believe me. Do you want to hear the evidence?","intro");
 }
 if(next.stage===STATES.TRUST){
  if(disbelief(t)){next.trust--;return say(responses.doubt,"leads");}
  if(archive(t)){next.stage=STATES.ARCHIVE;next.choices.push("archive");return say(responses.archive,"archive");}
  if(tower(t)){next.stage=STATES.TOWER;next.choices.push("tower");return say(responses.tower,"tower");}
  if(contains(t,"how","why","what happened","what is chime","who","evidence"))return say("The city grid is about to fail. I found a signal that predicts it. The archive may explain who's responsible. The radio tower might lead us to the source. Which would you investigate?","leads");
  if(contains(t,"go ahead","yes","do it","okay","sure"))return say("I can go to either location, but I need your choice. The archive, or the radio tower?","leads");
  return say(clarify.trust,"leads");
 }
 if(next.stage===STATES.ARCHIVE){
  if(publicize(t)){next.stage=STATES.RESOLVED;next.ending="truth";next.choices.push("publish");return say("I'm releasing the CHIME report now. People can see what was hidden. They're leaving the blackout zone. You made a difference. I'll remember this call.");}
  if(conceal(t)){next.stage=STATES.RESOLVED;next.ending="silence";next.choices.push("hide");return say("I've hidden the report. The city is calm for now, but CHIME's authors remain unknown. I hope we chose well. I'll remember you.");}
  if(contains(t,"what is chime","chime","what does it mean"))return say("CHIME is written on the sealed report. I don't know whether it's a person's name or a code. Should I reveal this file or keep it secret?","archive");
  if(disbelief(t))return say("I understand. I can read the report aloud, but the decision is still yours. Publish the evidence, or protect it for now?","archive");
  if(contains(t,"yes","go ahead","do it","okay"))return say("I don't want to make the wrong choice for you. Do you mean reveal the report, or keep it hidden?","archive");
  return say(clarify.archive,"archive");
 }
 if(next.stage===STATES.TOWER){
  if(warn(t)){next.stage=STATES.RESOLVED;next.ending="evacuation";next.choices.push("warn");return say("The warning is broadcasting. People are moving out of danger. I hear sirens in the distance. The signal is fading, but you changed what happened tonight. I'll remember.");}
  if(trace(t)){next.stage=STATES.RESOLVED;next.ending="source";next.choices.push("trace");return say("I traced the transmission to the city grid. The sender knows your name. I saved the location, but the signal is breaking apart. We have to talk again.");}
  if(contains(t,"chime","what is chime","what does chime mean"))return say("CHIME is the only word I can hear. It's repeated every seven seconds. It might be a code. Should I warn the city now, or trace where it's coming from?","tower");
  if(disbelief(t))return say("I know. I'd doubt me too. But there's a signal in my headphones, and time is running out. Do I warn everyone, or trace it?","tower");
  if(contains(t,"yes","go ahead","do it","okay","sure"))return say("I need to be certain. Should I broadcast the warning, or trace the signal first?","tower");
  return say(clarify.tower,"tower");
 }
 return say("The signal's breaking up. Can you say that again?");
}
export const recallGreeting=story=>!story||!story.turns?OPENING:"You're back. I remember you. "+(story.ending?"Last time, you helped me choose "+story.ending+".":"We were investigating "+(story.stage===STATES.TOWER?"the radio tower":story.stage===STATES.ARCHIVE?"the city archive":"a blackout")+".")+" I'm glad you called.";
