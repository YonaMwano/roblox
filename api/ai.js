const P = {
 ideas: 'Return JSON {"ideas":[{"title":"","premise":""}]} with 10 original Roblox-style story ideas about the topic. Each has a catchy 3-7 word title and a one-sentence premise: a strange world rule plus a narrator whose odd flaw secretly matters. Make all 10 clearly different in setting and feeling; prefer things that can be shown with movement.',
 script: `Return JSON {"script":""}: one part of a narrated Roblox-style story video. The input gives idea, part, parts, target words and story so far; continue without repeating.
Voice: a kid telling it, present tense, very simple words, sentences of 3-10 words, fun and dramatic.
Part 1 MUST start with "In this town, " and state one strange world rule, show how different people live with it, give the warning, then "But my..." introducing the narrator's odd problem.
Structure: opening hook, rising action where each event is worse than the last, then payoff. Plant the clue for the ending early. Middle: a named rival teases, small funny moments, sound words like "Boom!", quoted lines, then a disaster where the strong ones fail. The narrator flaw MUST cause the payoff: the odd trait saves everyone.
Last part only: the odd trait saves everyone, then a funny callback. Original names and story. Narration text only, no headings.`,
 bible: `Return JSON {"cast":{"name":{"shirt":"#hex","pants":"#hex","skin":"#hex","hair":"#hex","hat":"none|cap|crown|tall","hairStyle":"flat|spiky|bun|long|mohawk|bald","outfit":"plain|stripes|jacket|dress","accessory":"none|glasses|scarf|backpack","scale":1}},"props":{"name":{"builder":"cupcake|candle|clock|bed|book|stall|lantern|duck|ladder|door|tree|sandwich|cake"}}} for this script. PREFER named builders for anything the script names (cupcakes, candles, clocks, beds, books, stalls, lanterns, ducks, ladders, doors, trees, sandwiches, cakes) — they render as readable glowing models. Only for other objects use blocks: "props":{"name":[[shape,x,y,z,w,h,d,"#hex"]]} with shape box/ball/cone/cyl/prism/arch/wheel/star, max 12 blocks, person is 5 tall, y=0 ground. Up to 12 props, max 8 cast, first cast entry is the narrator, clearly different colors, every number finite.`,
 beat: 'Return JSON {"line":""}: rewrite ONE sentence of a narrated Roblox-style story. Input gives the full script, the line number and the current line. Keep the same meaning and facts, simple words, 3-12 words, fun and dramatic. Narration text only.',
 shots: `Return JSON {"shots":[{"i":0,"set":"town|market|forest|desert|snow|beach|city|room|space|volcano","time":"day|dusk|night|sunrise","weather":"clear|rain|snow","cam":"wide|close|orbit|follow|top","transition":"cut|fade|zoom","effect":"none|dust|sparkles|speedlines|confetti|flash|vanish","actors":[{"id":"cast name","x":0,"z":0,"act":"idle|talk|walk|run|jump|wave|cheer|sit|point|fall|dance|cry|laugh|think|surprised|scared|clap|nod|shake|push|hug|kneel|sleep|fly","act2":"same list, used in the second half","to":[0,0],"mood":"happy|sad|scared|angry|neutral"}],"props":[{"id":"prop name","x":0,"z":0,"scale":1,"move":[0,0,0]}]}]}. Exactly one shot per numbered line, i = its number; never skip one. Put the person speaking or doing the action first in actors. Include the props the line mentions (named things MUST be in props). Use set "market" for market lines, time "sunrise" when the sun comes up, effect "vanish" when something disappears. Keep actors at least 3 apart in x, faces toward camera, props beside or behind actors never in front of their bodies. x within -8..8, z within -8..4. Use only given cast and prop names. Show what the line says as physical acting: nobody just stands. Every actor gets a specific act that differs from the previous shot, usually an act2 reaction, and "to" [x,z] whenever they can move. Use 2-4 actors when possible. Keep the set consistent within a scene. move is the prop's travel during the shot. Use transition and effect sparingly for an emotional or action beat.`
};
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { task, input, password } = req.body || {};
  if (process.env.APP_PASSWORD && password !== process.env.APP_PASSWORD) return res.status(401).json({ error: 'Wrong password' });
  if (!P[task] || typeof input !== 'string' || input.length > 12000) return res.status(400).json({ error: 'Bad request' });
  const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
      messages: [{ role: 'system', content: P[task] }, { role: 'user', content: input }],
      response_format: { type: 'json_object' }, reasoning_effort: 'low', max_completion_tokens: 4000
    })
  });
  const d = await r.json();
  if (!r.ok) return res.status(r.status).json({ error: d.error?.message, wait: Number(r.headers.get('retry-after')) || 30 });
  try { res.json(JSON.parse(d.choices[0].message.content)); }
  catch { res.status(502).json({ error: 'The model returned incomplete JSON. Try again.' }); }
}
