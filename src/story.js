export const OPENING = "Hello? You actually answered. My name is Mara, and I am calling from December seventh, twenty forty-six. I have three minutes before the signal disappears. Someone in your time left me this number. Can I trust you?";
export const STATES = Object.freeze({INTRO:"intro",TRUST:"trust",ARCHIVE:"archive",TOWER:"tower",RESOLVED:"resolved"});
export const createStory = id => ({id,stage:STATES.INTRO,trust:0,clues:[],choices:[],ending:null,turns:0,updatedAt:Date.now()});
const has=(s,...words)=>words.some(w=>s.includes(w));
export function advanceStory(story,utterance){
 const text=String(utterance||"").toLowerCase().replace(/[^a-z0-9 ]/g," ");
 const next={...story,clues:[...story.clues],choices:[...story.choices],turns:story.turns+1,updatedAt:Date.now()};
 let response;
 if(next.stage===STATES.INTRO){
  if(has(text,"no","dont trust","cannot trust","not trust","why trust")){next.trust--;response="Fair. You should not trust a stranger. The city loses power at midnight, and one person can change it. Ask me what proof I have, or tell me to stop.";}
  else {next.trust++;next.stage=STATES.TRUST;response="Thank you. Look at the clock. This call should be impossible. The blackout begins at midnight. We have two leads: the city archive or the radio tower. Which should I investigate?";}
 }else if(next.stage===STATES.TRUST){
  if(has(text,"proof","evidence","how","why")){next.clues.push("future blackout");response="Proof? The clock tower will stop at eleven fifty-nine. I watched it happen. We can inspect the archive or the radio tower. Choose one.";}
  else if(has(text,"archive","records","library","documents")){next.stage=STATES.ARCHIVE;next.choices.push("archive");response="I am in the archive. A sealed file says someone intentionally disabled the city grid. The file is marked CHIME. Should I reveal it publicly or keep it secret?";}
  else if(has(text,"tower","radio","signal","antenna")){next.stage=STATES.TOWER;next.choices.push("tower");response="I reached the radio tower. A transmission repeats the word CHIME. I can broadcast a warning or trace the signal. Which should I do?";}
  else response="We have two leads. The city archive holds records, and the radio tower has a strange signal. Which do you choose?";
 }else if(next.stage===STATES.ARCHIVE){
  if(has(text,"reveal","publish","public","share","release")){next.stage=STATES.RESOLVED;next.ending="truth";next.choices.push("publish");response="I published the CHIME file. The truth is out, and people are leaving the blackout zone. You changed everything. When you call again, I will remember.";}
  else if(has(text,"secret","hide","keep","protect")){next.stage=STATES.RESOLVED;next.ending="silence";next.choices.push("hide");response="I hid the file. The city stays calm, but the people behind CHIME remain free. I hope we chose well. I will remember.";}
  else response="Should I reveal the CHIME file publicly or keep it secret?";
 }else if(next.stage===STATES.TOWER){
  if(has(text,"warn","broadcast","tell","alert")){next.stage=STATES.RESOLVED;next.ending="evacuation";next.choices.push("warn");response="The warning is live. People are getting to safety. The signal is fading, but you changed the outcome. I will remember.";}
  else if(has(text,"trace","track","follow","locate","source")){next.stage=STATES.RESOLVED;next.ending="source";next.choices.push("trace");response="I traced the signal. It comes from inside the city grid, and the sender knows your name. I saved the coordinates. Next time, we follow them.";}
  else response="Time is almost gone. Should I broadcast a warning or trace the source?";
 }else response="You are back. I remember our choice: "+(next.choices.join(", ")||"none")+". The outcome was "+next.ending+". But the CHIME signal has started again. This story is not over.";
 return {story:next,response};
}
export const recallGreeting=story=>!story||!story.turns?OPENING:"You called back. I remember you. Last time, we chose "+(story.choices.join(" then ")||"to keep talking")+". "+(story.ending?"The outcome was "+story.ending+".":"We still have a decision to make.")+" Are you there?";
