import { cleanTextForTTS, generateAnnouncement } from '../src/lib/clean-text-tts';
const cases: Array<[string, string, string]> = [
  ['Message : 💕 Je t\u2019aime', cleanTextForTTS('Message : 💕 Je t\u2019aime'), 'Je t\u2019aime'],
  ['🍲 Le dîner est prêt', cleanTextForTTS('🍲 Le dîner est prêt'), 'Le dîner est prêt'],
  ['Ousmane vous appelle depuis le cuisine', cleanTextForTTS('Ousmane vous appelle depuis le cuisine'), 'Ousmane vous appelle depuis la cuisine'],
  ['Message : 🚨 URGENT : Viens tout de suite', cleanTextForTTS('Message : 🚨 Urgent, viens tout de suite'), 'Urgent, viens tout de suite'],
  ['💬 Bisous', cleanTextForTTS('💬 Bisous'), 'Bisous'],
  ['depuis la maison inchangé', cleanTextForTTS('retourne à la maison'), 'Retourne à la maison'],
  ['10 min → minutes', cleanTextForTTS('On éteint les lumières dans 10 min'), 'On éteint les lumières dans 10 minutes'],
  ['entrée élision', cleanTextForTTS("viens à l'entrée"), "Viens à l'entrée"],
];
let fail = 0;
for (const [label, got, want] of cases) {
  const ok = got === want;
  if (!ok) fail++;
  console.log(ok ? 'PASS' : 'FAIL', label, '→', JSON.stringify(got), ok ? '' : `attendu ${JSON.stringify(want)}`);
}
// Annonce complète (expéditeur zone)
const ann = generateAnnouncement({
  id: 'x', fromMemberId: null, fromName: 'Salon', fromRoomLabel: 'Salon',
  toMemberId: 'a', toName: 'Aminata', toRoomLabel: 'Cuisine', kind: 'quick',
  categoryId: 'repas', messageId: 'dinner_ready', text: '🍲 Le dîner est prêt',
  audioBase64: null, audioDuration: 0, urgent: false, silent: false,
  createdAt: new Date().toISOString(),
});
const okAnn = ann === 'Aminata, on vous appelle depuis le Salon. Le dîner est prêt';
console.log(okAnn ? 'PASS' : 'FAIL', 'annonce zone →', JSON.stringify(ann));
if (!okAnn) fail++;
const ann2 = generateAnnouncement({
  id: 'y', fromMemberId: 'o', fromName: 'Ousmane', fromRoomLabel: 'Salon',
  toMemberId: 'a', toName: 'Aminata', toRoomLabel: 'Cuisine', kind: 'quick',
  categoryId: 'affection', messageId: 'love_you', text: 'Message : 💕 Je t\u2019aime',
  audioBase64: null, audioDuration: 0, urgent: false, silent: false,
  createdAt: new Date().toISOString(),
});
const okAnn2 = ann2 === 'Aminata, Ousmane vous appelle depuis le Salon. Je t\u2019aime';
console.log(okAnn2 ? 'PASS' : 'FAIL', 'annonce membre →', JSON.stringify(ann2));
if (!okAnn2) fail++;
console.log(fail === 0 ? 'UNIT_TTS_OK (10/10)' : `UNIT_TTS_FAIL (${fail})`);
process.exit(fail === 0 ? 0 : 1);
