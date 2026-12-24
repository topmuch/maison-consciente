"use client";

/* ═══════════════════════════════════════════════════════════════
   AMINA — PORTAIL « PARLER À AMINA » (Phase 4, v24.0)
   Conversation libre avec l'assistante du foyer (moteur vocal
   complet : connaissances, recettes, infos, mémoire…), réglages
   de la voix et historique des demandes.
   ═══════════════════════════════════════════════════════════════ */

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import {
  Sparkles, Send, Volume2, VolumeX, Settings2, History, Trash2,
  RefreshCw, Bell, Brain, Check, Mic,
} from "lucide-react";

interface ChatMsg { role: "user" | "assistant"; text: string; at: number; actionType?: string }
interface HistoryEntry { id: string; question: string; answer: string; actionType: string; createdAt: string }
interface VoiceProfile { assistantName: string; volume: number; wakeWordEnabled: boolean } // volume : 0→1

const SUGGESTIONS = [
  "Quel temps fait-il ?",
  "C'est quoi au menu ce soir ?",
  "Raconte une blague",
  "Aide-moi",
];

const FRENCH_VOICE = (): SpeechSynthesisVoice | null => {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang?.toLowerCase().startsWith("fr")) ?? null;
};

export default function AminaPortalPage() {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);

  const [profile, setProfile] = useState<VoiceProfile>({ assistantName: "Maellis", volume: 0.8, wakeWordEnabled: true });
  const [autoRead, setAutoRead] = useState(false);
  const [speakingId, setSpeakingId] = useState<number | null>(null);

  const [showSettings, setShowSettings] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [draft, setDraft] = useState<VoiceProfile>({ assistantName: "", volume: 0.8, wakeWordEnabled: true });
  const [savingCfg, setSavingCfg] = useState(false);
  const [savedCfg, setSavedCfg] = useState(false);
  const [clearing, setClearing] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const loadedRef = useRef(false);

  /* ── Chargement : profil + historique → bulles d'accueil ── */
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/amina/chat");
      const data = await res.json();
      if (data.success) {
        setProfile(data.profile);
        setDraft(data.profile);
        if (!loadedRef.current) {
          loadedRef.current = true;
          setMsgs([{
            role: "assistant",
            text: `Bonjour ! Je suis ${data.profile.assistantName}, l'assistante de votre maison. Demandez-moi la météo, le menu du soir, une recette, une blague… ou tout ce que vous voulez savoir sur le foyer.`,
            at: Date.now(),
          }]);
        }
      }
    } catch { /* réseau */ }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, sending]);

  /* ── Envoi d'une demande ── */
  const send = async (text?: string) => {
    const message = (text ?? input).trim();
    if (!message || sending) return;
    setInput("");
    setMsgs((m) => [...m, { role: "user", text: message, at: Date.now() }]);
    setSending(true);
    try {
      const res = await fetch("/api/amina/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      });
      const data = await res.json();
      const reply = data.success ? data.answer : (data.error ?? "Erreur, réessayez");
      setMsgs((m) => [...m, { role: "assistant", text: reply, at: Date.now(), actionType: data.actionType }]);
      if (autoRead && data.success) speak(reply, Date.now());
    } catch {
      setMsgs((m) => [...m, { role: "assistant", text: "Je n'ai pas réussi à joindre le serveur. Réessayez.", at: Date.now() }]);
    }
    setSending(false);
  };

  /* ── Voix du navigateur (TTS local, fr-FR) ── */
  const speak = (text: string, id: number) => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[*#_`]/g, ""));
    u.lang = "fr-FR";
    u.volume = profile.volume;
    u.rate = 1;
    const v = FRENCH_VOICE();
    if (v) u.voice = v;
    u.onend = () => setSpeakingId(null);
    u.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(u);
  };
  const stopSpeak = () => { window.speechSynthesis?.cancel(); setSpeakingId(null); };
  const toggleAutoRead = () => { if (autoRead) stopSpeak(); setAutoRead(!autoRead); };

  /* ── Réglages de la voix ── */
  const saveSettings = async () => {
    setSavingCfg(true);
    try {
      const res = await fetch("/api/household/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          voiceSettings: {
            assistantName: draft.assistantName.trim() || profile.assistantName,
            volume: draft.volume,
            wakeWordEnabled: draft.wakeWordEnabled,
          },
        }),
      });
      const data = await res.json();
      if (data.success !== false) {
        setProfile(draft);
        setSavedCfg(true);
        setTimeout(() => setSavedCfg(false), 2500);
        setShowSettings(false);
      }
    } catch { /* réseau */ }
    setSavingCfg(false);
  };

  /* ── Historique ── */
  const openHistory = async () => {
    setShowHistory(true);
    try {
      const res = await fetch("/api/amina/chat");
      const data = await res.json();
      if (data.success) setHistory(data.history ?? []);
    } catch { /* réseau */ }
  };
  const clearHistory = async () => {
    setClearing(true);
    try {
      await fetch("/api/amina/chat", { method: "DELETE" });
      setHistory([]);
    } catch { /* réseau */ }
    setClearing(false);
  };

  const inputCls = "w-full bg-card/60 border border-border rounded-xl px-4 py-2.5 text-foreground text-sm";
  const timeFmt = (ts: number) => new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* ── En-tête ── */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
              <Sparkles className="w-6 h-6 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-serif text-foreground">{profile.assistantName}</h1>
              <p className="text-sm text-foreground/75 mt-1">Parlez-lui comme à un membre de la maison</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/dashboard/amina/notifications" className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
              <Bell className="w-4 h-4" /> Notifications
            </Link>
            <Link href="/dashboard/amina/habits" className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
              <Brain className="w-4 h-4" /> Habitudes
            </Link>
            <button onClick={() => setShowSettings(true)} className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
              <Settings2 className="w-4 h-4" /> Voix
            </button>
            <button onClick={openHistory} className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
              <History className="w-4 h-4" /> Historique
            </button>
          </div>
        </div>

        {/* ── Conversation ── */}
        <div className="bg-card/60 border border-border rounded-2xl flex flex-col" style={{ minHeight: "420px" }}>
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <p className="text-sm font-medium text-foreground/85 flex items-center gap-2">
              <Mic className="w-4 h-4 text-cyan-400" /> Conversation
            </p>
            <button
              onClick={toggleAutoRead}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs border min-h-[40px] ${autoRead ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-300" : "border-border text-muted-foreground"}`}
              aria-pressed={autoRead}
            >
              {autoRead ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />} Lecture auto {autoRead ? "on" : "off"}
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4" style={{ maxHeight: "55vh" }}>
            {loading ? (
              <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
            ) : (
              msgs.map((m, i) => (
                <div key={m.at} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${m.role === "user" ? "bg-cyan-600/90 text-white rounded-br-sm" : "bg-muted/60 border border-border rounded-bl-sm"}`}>
                    <p className="text-sm whitespace-pre-wrap leading-relaxed">{m.text}</p>
                    <div className={`flex items-center gap-2 mt-1.5 ${m.role === "user" ? "justify-end" : "justify-between"}`}>
                      <span className={`text-[10px] ${m.role === "user" ? "text-white/70" : "text-muted-foreground"}`}>{timeFmt(m.at)}</span>
                      {m.role === "assistant" && (
                        speakingId === m.at ? (
                          <button onClick={stopSpeak} className="text-[11px] text-cyan-300 hover:underline">stop</button>
                        ) : (
                          <button onClick={() => speak(m.text, m.at)} className="text-cyan-400 hover:text-cyan-300" aria-label="Écouter">
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
            {sending && (
              <div className="flex justify-start">
                <div className="bg-muted/60 border border-border rounded-2xl rounded-bl-sm px-4 py-3">
                  <span className="flex gap-1">
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                    <span className="w-2 h-2 rounded-full bg-cyan-400 animate-bounce" style={{ animationDelay: "300ms" }} />
                  </span>
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Suggestions */}
          <div className="px-4 pb-2 flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} onClick={() => send(s)} className="px-3 py-1.5 rounded-full border border-border text-xs text-foreground/80 hover:border-cyan-500/40 hover:text-cyan-300 min-h-[36px]">
                {s}
              </button>
            ))}
          </div>

          {/* Saisie */}
          <form
            className="flex gap-2 p-4 border-t border-border"
            onSubmit={(e) => { e.preventDefault(); send(); }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Écrivez à ${profile.assistantName}…`}
              className={`${inputCls} flex-1`}
              maxLength={500}
            />
            <button
              type="submit"
              disabled={!input.trim() || sending}
              className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-700 rounded-xl text-sm font-medium text-white disabled:opacity-40 min-h-[48px]"
            >
              <Send className="w-4 h-4" /> Envoyer
            </button>
          </form>
        </div>

        {/* ── Réglages de la voix (panneau) ── */}
        {showSettings && (
          <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 p-4" onClick={() => setShowSettings(false)}>
            <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 space-y-5" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Réglages de la voix">
              <h2 className="text-lg font-serif text-foreground">Réglages de la voix</h2>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Nom de l&apos;assistante</label>
                <input value={draft.assistantName} onChange={(e) => setDraft({ ...draft, assistantName: e.target.value })} className={inputCls} maxLength={20} placeholder={profile.assistantName} />
                <p className="text-xs text-muted-foreground">Utilisé partout dans la maison et comme mot d&apos;éveil.</p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Volume de la voix ({Math.round(draft.volume * 100)} %)</label>
                <input type="range" min={0} max={100} step={5} value={Math.round(draft.volume * 100)} onChange={(e) => setDraft({ ...draft, volume: Number(e.target.value) / 100 })} className="w-full accent-cyan-500" />
              </div>
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-sm text-foreground">Mot d&apos;éveil activé</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.wakeWordEnabled}
                  onClick={() => setDraft({ ...draft, wakeWordEnabled: !draft.wakeWordEnabled })}
                  className={`relative w-11 h-6 rounded-full transition-colors min-h-[24px] ${draft.wakeWordEnabled ? "bg-cyan-600" : "bg-muted"}`}
                >
                  <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${draft.wakeWordEnabled ? "translate-x-5.5" : "translate-x-0.5"}`} style={{ transform: draft.wakeWordEnabled ? "translateX(22px)" : "translateX(2px)" }} />
                </button>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setShowSettings(false)} className="px-4 py-2.5 rounded-xl border border-border text-sm min-h-[48px]">Annuler</button>
                <button onClick={saveSettings} disabled={savingCfg} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-700 rounded-xl text-sm text-white min-h-[48px]">
                  {savedCfg ? <Check className="w-4 h-4" /> : <Settings2 className="w-4 h-4" />} {savingCfg ? "Enregistrement…" : "Enregistrer"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Historique des demandes (panneau) ── */}
        {showHistory && (
          <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/50 p-4" onClick={() => setShowHistory(false)}>
            <div className="bg-card border border-border rounded-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Historique des demandes">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-serif text-foreground">Historique des demandes</h2>
                <button onClick={clearHistory} disabled={clearing || history.length === 0} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 text-xs min-h-[40px] disabled:opacity-40">
                  <Trash2 className="w-3.5 h-3.5" /> Effacer
                </button>
              </div>
              {history.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">Aucune demande enregistrée pour l&apos;instant.</p>
              ) : (
                <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                  {history.map((h) => (
                    <div key={h.id} className="border border-border rounded-xl p-3">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <p className="text-sm font-medium text-foreground truncate">{h.question}</p>
                        <span className="text-[10px] text-muted-foreground whitespace-nowrap">{new Date(h.createdAt).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</span>
                      </div>
                      <p className="text-xs text-foreground/70 line-clamp-2">{h.answer}</p>
                      <span className="inline-block mt-1.5 text-[10px] px-1.5 py-0.5 rounded border border-cyan-500/20 bg-cyan-500/10 text-cyan-300">{h.actionType}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
