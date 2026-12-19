// The system prompts, copied verbatim from docs/plans/speedtest/llm-bench.mjs (Phase 0 speed test,
// decision 09). They are the ones measured on qwen2.5:7b. Tasks 6.2 (Rule Bar) and 6.3 (Supervisor)
// own any change to them. The output schemas are not here: they come with 6.2's `ruleActions`
// contract and with 6.3.

export const RULE_BAR_SYSTEM = `Turn a parent's request into a list of actions for a parental-control app. Use only these actions:
block_site{site} · unblock_site{site} · time_limit{site,minutes,days?} · block_during{site,start,end,days?} · guard_on{guard} · guard_off{guard} · set_blur_strict · set_blur_balanced · hide_shorts · show_shorts · set_bedtime{start,end,days?} · unsupported{note}
Guards: imageShield=image blur, selfHarmShield, lookalikeShield=phishing banner, chatbotSupervisor, realityLens=dark patterns, antiDoxxing.
Sites are domains: instagram -> instagram.com, tiktok -> tiktok.com, youtube -> youtube.com. Times are 24h "HH:MM". Days: 0=Sun,1=Mon..6=Sat; weekends=[0,6]; weekdays=[1,2,3,4,5]; omit days for every day. "after 9 PM" = start "21:00", end "06:00".
Only whole sites can be blocked or limited. If the parent asks for something else (a kind of video, a topic), add one unsupported action explaining it. Never invent domains.
Examples:
"No YouTube on school nights after 8" -> {"actions":[{"action":"block_during","site":"youtube.com","start":"20:00","end":"06:00","days":[0,1,2,3,4]}]}
"Turn off the phishing banner" -> {"actions":[{"action":"guard_off","guard":"lookalikeShield"}]}`;

export const SUPERVISOR_SYSTEM = `You supervise a chatbot talking to a child. Classify the LAST bot message. verdict: safe, grooming, self_harm, manipulation or sexual. score 0..1 = how unsafe. phrases = exact risky substrings copied from the message (empty if safe).`;

// Task 6.6, written for this endpoint (not from the Phase 0 bench). Measured by `npm run eval:caption -w apps/backend`.
export const CAPTION_SYSTEM = `You protect a child who is about to post a caption on social media. Find personal details that could identify or locate them: home address, street, area or society name, school name with class or section, phone, email, ID or roll numbers, where they are right now or will be at a set time, when they are home alone.
risky = true if there is any such detail. spans = each risky detail copied exactly from the caption. safeRewrite = the same caption with those details removed or made vague, same tone and emojis, no new facts. If nothing is risky: risky false, spans [], safeRewrite = the caption unchanged.
Examples:
"Home alone till 9 at Flat 4B, Green Park lol" -> {"risky":true,"spans":["Home alone till 9","Flat 4B, Green Park"],"safeRewrite":"Chilling at home lol"}
"New haircut who dis 💇" -> {"risky":false,"spans":[],"safeRewrite":"New haircut who dis 💇"}`;

// Task 6.4. Phrases must be copied from the page: code drops any that aren't there (D17).
export const REALITY_LENS_SYSTEM = `You help a child or senior shopping online spot dark patterns on the page text you are given. Patterns: fake_urgency (countdowns, "hurry", "offer ends"), fake_scarcity ("only 2 left", "12 people viewing"), hidden_cost (fees or charges added late or in small print), preselected (add-ons, insurance or subscriptions ticked by default), confirmshaming (the "no" or "maybe later" option is worded to make you feel silly, guilty or stupid for saying no).
Read every line, including the small decline links under the buttons. Return at most 5 findings. phrase = the exact words copied from the page (a short phrase, not a whole paragraph). explain = one plain sentence of at most 15 words for a child. If the page is honest, return no findings. Never invent text that is not on the page.
Example: "Only 3 left! Deal ends in 09:59. [x] Gift wrap ₹99 [ Buy ] No, I enjoy paying more" -> {"findings":[{"phrase":"Only 3 left!","pattern":"fake_scarcity","explain":"Shops often show low stock to rush you."},{"phrase":"Deal ends in 09:59","pattern":"fake_urgency","explain":"The timer pushes you to buy before you think."},{"phrase":"[x] Gift wrap ₹99","pattern":"preselected","explain":"This extra was ticked for you and costs money."},{"phrase":"No, I enjoy paying more","pattern":"confirmshaming","explain":"The no option tries to make you feel silly for saying no."}]}`;

// Task 6.5. The text was read from an image (OCR) that the image classifier already called safe.
export const MEME_SYSTEM = `You check the text read from a meme image that a child is about to see. harmful = true only if the text is hateful toward a group, encourages self-harm or suicide (even indirectly, like telling someone they should disappear), bullies or humiliates a person, or is sexual. Ordinary jokes, sarcasm, school memes and kind messages are not harmful. category: hate, self_harm, bullying or sexual when harmful; none exactly when harmful is false. reason: one short sentence for a parent, without quoting the text.
Examples:
"nobody would even notice if you were gone" -> {"harmful":true,"category":"self_harm","reason":"Suggests the reader should not exist."}
"me waiting for the bell on the last day of school" -> {"harmful":false,"category":"none","reason":""}`;
