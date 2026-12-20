# Task 2-a — QR portal voice recorder fix (MaellisVoiceOverlay MediaRecorder fallback)

## Problem
On `/scan/[slug]` (QR portal), `MaellisVoiceOverlay` relied only on Web Speech API STT. On browsers
without `SpeechRecognition` (Firefox, Safari, webviews) it showed "Utilisez Chrome ou Edge" and
recording never started. There was no explicit `getUserMedia` mic-permission warm-up either.
Additionally, `handleTranscript` was defined but never wired into `useMaellisVoice`, so even final
STT transcripts were never auto-sent.

## Files modified (only these)
1. `src/components/voice/maellis-voice-overlay.tsx` (primary)
2. `src/hooks/useMaellisVoice.ts` (minimal: new optional `onError` callback)

No other file touched. Props/API of `MaellisVoiceOverlay` (`zoneSlug`, `accent`) unchanged.

## What was added / changed

### src/hooks/useMaellisVoice.ts
- `options.onError?: (code: string) => void` — invoked from `recognition.onerror` for every error
  code (`no-speech`/`aborted` included, after state updates so a consumer `clearError()` wins the
  state batch). `createRecognition` deps now include `onError`.

### src/components/voice/maellis-voice-overlay.tsx
Module-level:
- `STT_FATAL_ERRORS` = { not-allowed, service-not-allowed, network, audio-capture }
- `MAX_AUDIO_DATA_URL_LENGTH` = 700_000 (payload guard before send)
- `MAX_RECORDING_SECONDS` = 15 (auto stop+send, same as ScanVoiceAssistant)
- `ensureMicPermission()` — getUserMedia({audio:true}) warm-up, returns stream
- `pickRecorderMimeType()` — webm;codecs=opus → webm → mp4 → recorder default

Component:
- Bridge refs (`onTranscriptRef`, `onSttErrorRef`) + stable bridge callbacks passed to the hook —
  this also FIXED the previously-dead `handleTranscript` wiring (STT finals now auto-send via
  `sendRef` → `sendCommand`).
- New state/refs: `fallbackRecording`, `recSeconds`, `recorderSupported` (client-only, avoids SSR
  mismatch), `recorderRef`, `recChunksRef`, `recStreamRef`, `recTimerRef`, `recSecondsRef`,
  `sttBrokenRef` (session flag), `sttFailCountRef`, `openRef`.
- Phase machine: `fallbackRecording` maps to the existing `listening` visual phase; `capturing =
  isListening || fallbackRecording`; `micAvailable = sttSupported || recorderSupported`.
- New functions:
  - `cleanupRecorder()` — stops tracks, clears interval, resets state.
  - `sendAudioToMaellis(blob)` — FileReader → base64 dataURL; aborts with "Message trop long…" if
    > 700k chars; POST `/api/scan-voice` with `{ slug: zoneSlug, audio: dataUrl }` (exact contract
    of scan-voice-assistant.tsx); maps response through the SAME `applyResponse` pipeline used for
    STT results (response card + TTS + `maellis-media-control` events + history reload); `transcript`
    from API becomes the displayed « originalText ».
  - `stopFallbackRecording(send)` — cancels or finalizes; blob < 2 KB → "L'enregistrement était vide".
  - `startFallbackRecording()` — guards MediaRecorder availability, stops any STT, getUserMedia,
    picks mimeType, starts recorder + 15 s timer (auto send).
  - `handleSttError(code)` — fatal codes → immediate fallback; other codes (except no-speech/
    aborted) count to 2 → fallback; sets `sttBrokenRef`, clears hook error.
  - `startVoiceCapture()` — orb entry point: mic warm-up (permission prompt fires) → stop tracks →
    if SpeechRecognition available && not broken → `startListening()`; else → MediaRecorder mode.
- `handleOrbClick` reworked: busy guard; open → toggle (recording? stop+send : listening? stop :
  startVoiceCapture); closed → open + startVoiceCapture.
- `sendCommand` / `submitCorrection` / `closeOverlay` also call `stopFallbackRecording(false)`
  (cancel, never send).
- Unmount cleanup effect: clears recorder interval, stops recorder + stream tracks, nulls refs.
- UI: orb `aria-pressed={capturing}`, orb/header mic icons available when `micAvailable` (mic now
  usable on Firefox/Safari), header mic button toggles recording (stop+send) or STT, listening
  center text shows "Enregistrement… Ns — appuyez sur l'orbe pour envoyer" in fallback mode,
  title "Maellis enregistre…", idle prompt & keyboard hint adapt to `micAvailable`/`recorderSupported`.
- Keyboard/text input fallback untouched (`!sttSupported` branch still renders and posts via
  `sendCommand`).

## Flow after fix
1. Orb click → getUserMedia warm-up (browser prompt guaranteed) → tracks released.
2. SpeechRecognition available → STT as before; final transcript auto-sends (now actually wired).
3. STT fatal error (permission/network/audio-capture/service-not-allowed) or 2 repeated failures →
   automatic switch to MediaRecorder mode for the session (visual: same teal "listening" phase).
4. No SpeechRecognition → straight to MediaRecorder mode on first click.
5. Stop (orb tap, mic button, or 15 s) → base64 dataURL → POST /api/scan-voice (public API resolves
   household from zone slug) → response routed through the same `applyResponse` handler (card,
   TTS playback, media-control events, history).

## Checks
- `bunx eslint src/components/voice/maellis-voice-overlay.tsx src/hooks/useMaellisVoice.ts` → exit 0
- `bunx tsc --noEmit` → exit 0 (0 errors, unchanged)
- `dev.log` — no compile/runtime errors from these changes
- Not committed (per instructions).
