// tone.js — HOW A SENTENCE IS SAID: plain, happy, sad, urgent or whisper (row 2.294, note GU 2; Mike: "Tone buttons would be
// great!"). Step 1 of Code's order (answers_gx_to_hd_20261128.md, GU 1): THE TONE TRAVELS WITH `say`, and every speaker
// either honours it or says the sentence plain. Pure data and pure functions.
//
// HOW IT TRAVELS: `output.say(text, { data: { tone: 'happy' } })`. The speech channel (output_channels.js) hands the browser's
// voice small changes of speed, pitch and loudness (BROWSER_TONES); the voice program on a computer (local_voice.js ->
// tts_service.py) is sent the tone by name and says it plain until it has an engine that can do tones (Chatterbox Turbo was
// measured on 2026-11-28: about 3 s of work per second of speech on Mike's processor, so pre-recorded per tone, later).
//
// THE TONES, and what is honest about them: these five are what the engines measured can really do (Chatterbox's tags and its
// emotion dial; a browser's pitch and speed). There is NO "sarcastic": no engine has it, and a button promising it would be a
// guess (GU 1).
//
// THE BROWSER'S VERSION, each number argued: small, because a browser voice pushed far sounds broken, not happy or sad.
//   happy    pitch x1.15, speed x1.05: brighter and a little quicker
//   sad      pitch x0.9, speed x0.9: lower and slower
//   urgent   pitch x1.05, speed x1.15: quicker, a little higher
//   whisper  loudness x0.75, speed x0.95: a browser cannot whisper; quieter is the honest nearest. Not quieter than that, so a
//            whispered word is still heard (the board's words keep their own level's floor before this is applied).
export const TONES = Object.freeze(['plain', 'happy', 'sad', 'urgent', 'whisper']);
export const TONE_DEFAULT = 'plain';
export const TONE_LABELS = Object.freeze({ plain: 'Plain', happy: 'Happy', sad: 'Sad', urgent: 'Urgent', whisper: 'Whisper' });
export const BROWSER_TONES = Object.freeze({
  plain: Object.freeze({ pitch: 1, rate: 1, volume: 1 }),
  happy: Object.freeze({ pitch: 1.15, rate: 1.05, volume: 1 }),
  sad: Object.freeze({ pitch: 0.9, rate: 0.9, volume: 1 }),
  urgent: Object.freeze({ pitch: 1.05, rate: 1.15, volume: 1 }),
  whisper: Object.freeze({ pitch: 1, rate: 0.95, volume: 0.75 }),
});

// *** AN ASIDE: QUIETER AND QUICKER (2026-12-02, the reaction strip's step 3; proposal_reaction_strip_20261127.md: "Reactions
// quieter and shorter"). *** Not a tone: a "mm-hmm" may be happy and still an aside. `output.say(text, { data: { aside: true }})`.
// Its numbers, argued like the tones': loudness x0.75 (the whisper's, so it is still heard, and applied after the board's own
// floor, as the whisper is) and speed x1.15 (the urgent tone's: a browser voice pushed further sounds broken). A recorded
// sound is played quieter (its speed is its own). The voice program on a computer is asked for the quicker speed only
// (local_voice.js).
export const ASIDE = Object.freeze({ rate: 1.15, volume: 0.75 });
/** A voice preference and a volume, said as an aside (after any tone). Same clamps as withTone. PURE. */
export function withAside(pref = {}, volume) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rate = clamp((Number.isFinite(Number(pref?.rate)) ? Number(pref.rate) : 1) * ASIDE.rate, 0.5, 2);
  const vol = volume === undefined ? ASIDE.volume : clamp(Number(volume) * ASIDE.volume, 0, 1);
  return { pref: { ...(pref || {}), rate }, volume: vol };
}

/** A tone name, or plain for anything else. PURE. */
export const toneOf = (v) => (TONES.includes(v) ? v : TONE_DEFAULT);

/**
 * A browser voice preference ({ rate, pitch, ... }) and a volume, with the tone applied. Speed stays within 0.5-2 and pitch
 * within 0-2 (what speechSynthesis takes). Plain returns them unchanged. PURE.
 */
export function withTone(pref = {}, volume, tone) {
  const t = BROWSER_TONES[toneOf(tone)];
  if (t === BROWSER_TONES.plain) return { pref, volume };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const rate = clamp((Number.isFinite(Number(pref?.rate)) ? Number(pref.rate) : 1) * t.rate, 0.5, 2);
  const pitch = clamp((Number.isFinite(Number(pref?.pitch)) ? Number(pref.pitch) : 1) * t.pitch, 0, 2);
  const vol = volume === undefined ? (t.volume === 1 ? undefined : t.volume) : clamp(Number(volume) * t.volume, 0, 1);
  return { pref: { ...(pref || {}), rate, pitch }, volume: vol };
}
