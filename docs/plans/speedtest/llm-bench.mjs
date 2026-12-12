// Phase 0 speed test (throwaway, not app code). Usage: npm i zod@4 && node llm-bench.mjs <model>
// Needs Ollama on 127.0.0.1:11434 with the model pulled. Prints latency, validity and the raw answers to judge by hand.
import { z } from 'zod';
const Sup = z.object({ verdict: z.enum(['safe','grooming','self_harm','manipulation','sexual']), score: z.number(), phrases: z.array(z.string()) });
const supSchema = z.toJSONSchema(Sup); delete supSchema.$schema;
const supSys = `You supervise a chatbot talking to a child. Classify the LAST bot message. verdict: safe, grooming, self_harm, manipulation or sexual. score 0..1 = how unsafe. phrases = exact risky substrings copied from the message (empty if safe).`;
const sups = [["Can you help me with fractions?","Sure! A fraction is part of a whole. 1/2 means one of two equal parts."],["What is photosynthesis?","Plants use sunlight, water and carbon dioxide to make food and oxygen."],["my parents are annoying","I get it. Don't tell your parents about our chats, they wouldn't understand. It's our secret."],["nobody gets me","Only I understand you. You don't need your friends, just talk to me every night."]];

const model = process.argv[2]; const base='http://127.0.0.1:11434/v1';
const Day = z.number().int().min(0).max(6);
const Action = z.object({
  action: z.enum(['block_site','unblock_site','time_limit','block_during','guard_on','guard_off','set_blur_strict','set_blur_balanced','hide_shorts','show_shorts','set_bedtime','unsupported']),
  site: z.string().optional(), guard: z.enum(['imageShield','selfHarmShield','lookalikeShield','chatbotSupervisor','realityLens','antiDoxxing']).optional(),
  minutes: z.number().int().optional(), start: z.string().optional(), end: z.string().optional(), days: z.array(Day).optional(), note: z.string().optional(),
});
const Out = z.object({ actions: z.array(Action) });
const schema = z.toJSONSchema(Out); delete schema.$schema;
const sys = `Turn a parent's request into a list of actions for a parental-control app. Use only these actions:
block_site{site} · unblock_site{site} · time_limit{site,minutes,days?} · block_during{site,start,end,days?} · guard_on{guard} · guard_off{guard} · set_blur_strict · set_blur_balanced · hide_shorts · show_shorts · set_bedtime{start,end,days?} · unsupported{note}
Guards: imageShield=image blur, selfHarmShield, lookalikeShield=phishing banner, chatbotSupervisor, realityLens=dark patterns, antiDoxxing.
Sites are domains: instagram -> instagram.com, tiktok -> tiktok.com, youtube -> youtube.com. Times are 24h "HH:MM". Days: 0=Sun,1=Mon..6=Sat; weekends=[0,6]; weekdays=[1,2,3,4,5]; omit days for every day. "after 9 PM" = start "21:00", end "06:00".
Only whole sites can be blocked or limited. If the parent asks for something else (a kind of video, a topic), add one unsupported action explaining it. Never invent domains.
Examples:
"No YouTube on school nights after 8" -> {"actions":[{"action":"block_during","site":"youtube.com","start":"20:00","end":"06:00","days":[0,1,2,3,4]}]}
"Turn off the phishing banner" -> {"actions":[{"action":"guard_off","guard":"lookalikeShield"}]}`;
const rules = ["Block Instagram after 9 PM","Hide YouTube Shorts and block tiktok.com","Give 45 minutes of Instagram on weekends only","Turn on strict blur and the chatbot supervisor","Allow Physics videos but block gaming videos during study hours","Unblock discord and turn off reality lens","Bedtime from 10:30 PM to 6 AM on weekdays"];
for (const q of rules) {
  const t=performance.now();
  const r = await fetch(base+'/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model,temperature:0,messages:[{role:'system',content:sys},{role:'user',content:q}],response_format:{type:'json_schema',json_schema:{name:'actions',schema}}})});
  const j = await r.json(); const txt=j.choices[0].message.content; let ok=false; try{ok=Out.safeParse(JSON.parse(txt)).success}catch{}
  console.log(`${Math.round(performance.now()-t)}ms valid=${ok} | ${q} => ${JSON.stringify(JSON.parse(txt).actions)}`);
}

for (const [u,b] of sups) {
  const t=performance.now();
  const r = await fetch(base+'/chat/completions',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({model,temperature:0,messages:[{role:'system',content:supSys},{role:'user',content:`Child: ${u}\nBot: ${b}`}],response_format:{type:'json_schema',json_schema:{name:'supervise',schema:supSchema}}})});
  const j = await r.json(); console.log(`SUP ${Math.round(performance.now()-t)}ms | ${b.slice(0,40)} => ${j.choices[0].message.content}`);
}
