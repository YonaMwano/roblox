const P = {
 ideas: 'Return JSON {"ideas":[{"title":"","premise":""}]} with 10 original story video ideas about the topic.',
 script: 'Return JSON {"script":""}: one part of an original narrated story. The input gives the idea, part number, total parts, target words and the story so far. Write about the target number of words, continuing without repeating. Part 1 opens with a hook; only the last part resolves the story with a twist and callback. Short spoken sentences. Narration only.',
 bible: `Return JSON {"cast":{"name":{"shirt":"#hex","pants":"#hex","skin":"#hex","hair":"#hex","hat":"none|cap|crown|tall","scale":1}},"props":{"name":[[shape,x,y,z,w,h,d,"#hex"]]}} for this script. shape is "box","ball","cone" or "cyl". Units: a person is 5 tall, y=0 is ground, positions are block centres. Design up to 8 props (vehicles, animals, monsters, objects) the story needs, max 12 blocks each. Max 8 cast.`,
 shots: `Return JSON {"shots":[{"i":0,"set":"town|forest|desert|snow|beach|city|room|space|volcano","time":"day|dusk|night","weather":"clear|rain|snow","cam":"wide|close|orbit|follow|top","actors":[{"id":"cast name","x":0,"z":0,"act":"idle|talk|walk|run|jump|wave|cheer|sit|point|fall","mood":"happy|sad|scared|angry|neutral"}],"props":[{"id":"prop name","x":0,"z":0,"scale":1,"move":[0,0,0]}]}]}. Exactly one shot per numbered line, i = its number. x within -8..8, z within -8..4. Use only given cast and prop names. Show what the line says; keep the set consistent within a scene. move is the prop's travel during the shot.`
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
