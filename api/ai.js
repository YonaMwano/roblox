// Vercel serverless function – Groq proxy for Block Story Studio
const P = {
  ideas: `Return JSON {"ideas":[{"title":"","premise":""}]} with exactly 10 original, highly creative story video ideas about the topic. Make them feel like premium kids' YouTube stories (Roblox/Minecraft style): clear hook, emotional core, funny twist potential, and a strong visual premise. Titles should be punchy.`,

  script: `Return JSON {"script":""}: one continuous part of a narrated Roblox-style kids story video.
Voice: energetic kid narrator, present tense, very simple words, short sentences (3-12 words), fun, dramatic, and emotional.
Rules:
- Part 1 MUST start with "In this town, " then one strange world rule, how different people live with it, the warning, then "But my..." introducing the narrator's odd problem.
- Middle parts: introduce a named rival who teases, small funny moments, onomatopoeia ("Boom!", "Whoosh!"), short quoted dialogue, rising stakes, a moment where the strong/cool characters fail.
- Final part only: the narrator's odd trait becomes the key that saves everyone, then a funny callback to earlier dialogue or the world rule. End on a satisfying, slightly silly note.
- Pure narration text only. No headings, no stage directions, no character names as labels. Original names and story every time.
- Continue seamlessly from the "soFar" text without repeating.`,

  bible: `Return JSON {"cast":{"Name":{"shirt":"#hex","pants":"#hex","skin":"#hex","hair":"#hex","hat":"none|cap|crown|tall","scale":1}},"props":{"Name":[[shape,x,y,z,w,h,d,"#hex"],...]}} 
for the full script. 
- Cast: up to 8 named characters that appear in the story. Use proper names from the script. Scale is usually 1 (kids) or 1.15-1.3 for bigger characters.
- Props: up to 8 important props/vehicles/animals/monsters the story needs. Max 12 blocks each. shape is "box","ball","cone" or "cyl". 
Units: a person is roughly 5 units tall, y=0 is the ground, positions are block centres. Make props feel iconic and readable in a blocky style.`,

  shots: `Return JSON {"shots":[{"i":0,"set":"town|forest|desert|snow|beach|city|room|space|volcano","time":"day|dusk|night","weather":"clear|rain|snow","cam":"wide|close|orbit|follow|top","actors":[{"id":"exact cast name","x":0,"z":0,"act":"idle|talk|walk|run|jump|wave|cheer|sit|point|fall|dance|cry|laugh|think|surprised|scared|clap|nod|shake|push|hug|kneel|sleep|fly","act2":"same list","to":[0,0],"mood":"happy|sad|scared|angry|neutral"}],"props":[{"id":"exact prop name","x":0,"z":0,"scale":1,"move":[0,0,0]}]}]}.

Strict rules:
- Exactly one shot per numbered line. i = the line number.
- x within -8..8, z within -8..4.
- Use only the given cast and prop names.
- Show what the line is saying through physical acting. Nobody just stands still.
- Every actor gets a specific act that usually changes from the previous shot. Prefer act2 for the second half of the line.
- Give "to": [x,z] whenever a character can move.
- Prefer 2-4 actors when the story supports it.
- Keep the set consistent within a logical scene.
- "move" is the prop's travel vector during the shot.`
};

export default async function handler(req, res) {
  // CORS – helps local testing and preview URLs
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'POST only' });
  }

  // Body can already be parsed by Vercel, or arrive as a string
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  body = body || {};

  const { task, input, password } = body;

  // Password gate
  if (process.env.APP_PASSWORD) {
    if (!password || password !== process.env.APP_PASSWORD) {
      return res.status(401).json({ error: 'Wrong password. Enter the app password in the Idea step.' });
    }
  }

  if (!P[task]) {
    return res.status(400).json({ error: `Unknown task: ${task}. Valid: ideas, script, bible, shots` });
  }
  if (typeof input !== 'string') {
    return res.status(400).json({ error: 'Input must be a string' });
  }
  if (input.length > 14000) {
    return res.status(400).json({ error: 'Input too long (max 14000 chars)' });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey || apiKey.includes('your_groq') || apiKey.length < 20) {
    return res.status(500).json({
      error: 'GROQ_API_KEY is missing or invalid. Set it in Vercel → Settings → Environment Variables, then redeploy.'
    });
  }

  const model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: P[task] },
          { role: 'user', content: input }
        ],
        response_format: { type: 'json_object' },
        temperature: 0.85,
        max_tokens: 4500
      })
    });

    const d = await r.json();

    if (!r.ok) {
      const msg = d.error?.message || d.error || 'Groq API error';
      const wait = Number(r.headers.get('retry-after')) || 30;
      return res.status(r.status).json({ error: String(msg), wait });
    }

    const content = d.choices?.[0]?.message?.content;
    if (!content) {
      return res.status(502).json({ error: 'Empty response from model. Try again.' });
    }

    try {
      const parsed = JSON.parse(content);
      return res.status(200).json(parsed);
    } catch {
      return res.status(502).json({
        error: 'The model returned incomplete JSON. Please try again.',
        raw: content.slice(0, 200)
      });
    }
  } catch (err) {
    console.error('ai.js error:', err);
    return res.status(500).json({ error: 'Server error: ' + (err.message || 'unknown') });
  }
}
