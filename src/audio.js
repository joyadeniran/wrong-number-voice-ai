// Private browser voice rehearsal: Groq Whisper STT; ElevenLabs Sarah TTS when key exists;
// otherwise Groq female Orpheus voice. No public audio or API key exposure.
const STT_URL="https://api.groq.com/openai/v1/audio/transcriptions";
const GROQ_TTS_URL="https://api.groq.com/openai/v1/audio/speech";
const VOICE_ID="EXAVITQu4vr4xnSDxMaL";
const AUDIO_TYPES={"audio/webm":"webm","audio/ogg":"ogg","audio/mp4":"m4a","audio/wav":"wav","audio/mpeg":"mp3"};
export function segmentSpeech(input,max=185){
 const text=String(input||"").replace(/\s+/g," ").trim();if(!text)return [];
 const result=[];let remaining=text;
 while(remaining.length>max){
  const prefix=remaining.slice(0,max);
  let cut=Math.max(prefix.lastIndexOf(". "),prefix.lastIndexOf("? "),prefix.lastIndexOf("! "));
  if(cut>max*0.35)cut+=1;else{cut=prefix.lastIndexOf(" ");if(cut<max*0.35)cut=max;}
  result.push(remaining.slice(0,cut).trim());remaining=remaining.slice(cut).trim();
 }
 if(remaining)result.push(remaining);return result;
}
export async function transcribeVoice({audio,mime,apiKey,fetcher=fetch,signal}){
 if(!apiKey)throw Object.assign(new Error("Groq speech recognition is not configured"),{status:503});
 if(!Buffer.isBuffer(audio)||audio.length<100)throw Object.assign(new Error("No recorded audio received"),{status:400});
 const type=String(mime||"").split(";")[0].trim();
 const extension=AUDIO_TYPES[type];
 if(!extension)throw Object.assign(new Error("Unsupported recording format"),{status:415});
 const form=new FormData();form.append("file",new Blob([audio],{type}),"caller."+extension);
 form.append("model","whisper-large-v3-turbo");form.append("response_format","json");form.append("language","en");
 const res=await fetcher(STT_URL,{method:"POST",headers:{"Authorization":"Bearer "+apiKey},body:form,signal});
 if(!res.ok)throw Object.assign(new Error("Speech recognition failed (HTTP "+res.status+")"),{status:502});
 const json=await res.json();return String(json.text||"").trim();
}
async function elevenSpeech(text,key,voiceId,fetcher,signal){
 const res=await fetcher("https://api.elevenlabs.io/v1/text-to-speech/"+encodeURIComponent(voiceId)+"/stream?output_format=mp3_44100_128",{
  method:"POST",headers:{"xi-api-key":key,"Content-Type":"application/json","Accept":"audio/mpeg"},signal,
  body:JSON.stringify({text,model_id:"eleven_flash_v2_5",voice_settings:{stability:0.48,similarity_boost:0.8}})
 });
 if(!res.ok)throw new Error("ElevenLabs HTTP "+res.status);
 return [{mime:"audio/mpeg",base64:Buffer.from(await res.arrayBuffer()).toString("base64")}];
}
function pcmWav(pcm,sampleRate=24000){
 const wav=Buffer.alloc(44+pcm.length);
 wav.write("RIFF",0);wav.writeUInt32LE(36+pcm.length,4);wav.write("WAVE",8);
 wav.write("fmt ",12);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);
 wav.writeUInt16LE(1,22);wav.writeUInt32LE(sampleRate,24);
 wav.writeUInt32LE(sampleRate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);
 wav.write("data",36);wav.writeUInt32LE(pcm.length,40);pcm.copy(wav,44);
 return wav;
}
async function geminiSpeech(text,key,fetcher,signal){
 if(!key)throw new Error("Gemini speech unavailable");
 const res=await fetcher("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent",{
  method:"POST",signal,headers:{"x-goog-api-key":key,"Content-Type":"application/json"},
  body:JSON.stringify({
   contents:[{parts:[{text:"Speak exactly the following dialogue naturally, as a calm but concerned woman. Do not add any words: "+text}]}],
   generationConfig:{responseModalities:["AUDIO"],speechConfig:{voiceConfig:{prebuiltVoiceConfig:{voiceName:"Kore"}}}}
  })
 });
 if(!res.ok)throw new Error("Gemini speech HTTP "+res.status);
 const data=await res.json();
 const part=data.candidates?.[0]?.content?.parts?.find(x=>x.inlineData)?.inlineData;
 if(!part?.data)throw new Error("Gemini returned no voice audio");
 const raw=Buffer.from(part.data,"base64");
 const rate=Number(String(part.mimeType||"").match(/rate=(\d+)/)?.[1]||24000);
 if(raw.length<100)throw new Error("Gemini voice audio was empty");
 const audio=pcmWav(raw,rate);
 return [{mime:"audio/wav",base64:audio.toString("base64")}];
}
async function groqSpeech(text,key,fetcher,signal){
 if(!key)throw new Error("Groq TTS unavailable");
 const segments=segmentSpeech(text);if(!segments.length)throw Error("Empty speech");
 const result=[];
 for(const part of segments.slice(0,5)){
  const res=await fetcher(GROQ_TTS_URL,{method:"POST",signal,headers:{"Authorization":"Bearer "+key,"Content-Type":"application/json"},body:JSON.stringify({
   model:"canopylabs/orpheus-v1-english",voice:"hannah",input:part,response_format:"wav"
  })});
  if(!res.ok)throw new Error("Groq TTS HTTP "+res.status);
  result.push({mime:"audio/wav",base64:Buffer.from(await res.arrayBuffer()).toString("base64")});
 }
 return result;
}
export async function speakVoice({text,elevenKey,geminiKey,groqKey,voiceId=VOICE_ID,fetcher=fetch,signal,logger=console}){
 const phrase=String(text||"").trim();
 if(!phrase||phrase.length>700)throw Object.assign(new Error("Speech must be 1 to 700 characters"),{status:400});
 if(elevenKey){
  try{return {provider:"elevenlabs-sarah",segments:await elevenSpeech(phrase,elevenKey,voiceId,fetcher,signal)};}
  catch(e){logger.warn("ElevenLabs audio fallback:",e.message);}
 }
 if(geminiKey){
  try{return {provider:"gemini-kore",segments:await geminiSpeech(phrase,geminiKey,fetcher,signal)};}
  catch(e){logger.warn("Gemini speech fallback:",e.message);}
 }
 if(groqKey){
  try{return {provider:"groq-hannah",segments:await groqSpeech(phrase,groqKey,fetcher,signal)};}
  catch(e){logger.warn("Groq audio unavailable:",e.message);}
 }
 return {provider:"browser-fallback",segments:[]};
}
