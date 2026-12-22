// Optional server-side TTS. Keys live ONLY in Vercel env vars, never in
// the browser: FISH_API_KEY (+ FISH_VOICE_ID, FISH_MODEL) or
// ELEVENLABS_API_KEY (+ ELEVENLABS_VOICE_ID). Without them the app keeps
// the manual upload flow. POST { text, provider, password } ->
// { audioBase64, mime, alignment? } (alignment when provider returns it).
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  const { text, provider = 'fish', password } = req.body || {};
  if (process.env.APP_PASSWORD && password !== process.env.APP_PASSWORD) {
    return res.status(401).json({ error: 'Wrong password' });
  }
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) {
    return res.status(400).json({ error: 'Text must be 1-2000 characters.' });
  }
  try {
    if (provider === 'elevenlabs') return res.json(await elevenLabs(text));
    return res.json(await fishAudio(text));
  } catch (e) {
    return res.status(e.status || 502).json({ error: e.message });
  }
}

async function fishAudio(text) {
  const key = process.env.FISH_API_KEY;
  if (!key) throw Object.assign(new Error('FISH_API_KEY is not set on the server. Add it in Vercel env vars, or upload voice audio manually.'), { status: 501 });
  const r = await fetch('https://api.fish.audio/v1/tts', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', model: process.env.FISH_MODEL || 's3-pro-free' },
    body: JSON.stringify({ text, reference_id: process.env.FISH_VOICE_ID || undefined, format: 'mp3', speed: 1.2 })
  });
  if (!r.ok) throw Object.assign(new Error(`Fish Audio error ${r.status}`), { status: r.status });
  const buf = Buffer.from(await r.arrayBuffer());
  return { audioBase64: buf.toString('base64'), mime: 'audio/mpeg' };
}

async function elevenLabs(text) {
  const key = process.env.ELEVENLABS_API_KEY, voice = process.env.ELEVENLABS_VOICE_ID;
  if (!key || !voice) throw Object.assign(new Error('ELEVENLABS_API_KEY / ELEVENLABS_VOICE_ID are not set on the server. Add them in Vercel env vars, or upload voice audio manually.'), { status: 501 });
  // with-timestamps returns audio + character alignment in one call.
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, model_id: process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2' })
  });
  if (!r.ok) throw Object.assign(new Error(`ElevenLabs error ${r.status}`), { status: r.status });
  const d = await r.json();
  return { audioBase64: d.audio_base64, mime: 'audio/mpeg', alignment: d.alignment || null };
}
