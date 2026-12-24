"use client";

/* ═══════════════════════════════════════════════════════════════
   AMINA — CENTRE DE NOTIFICATIONS VOCALES (Phase 2, v22.0)
   Liste des notifications de Amina (programmées + automatiques),
   lecture vocale individuelle ou globale (TTS navigateur),
   configuration des horaires par le propriétaire (QR Maître).
   ═══════════════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Bell, RefreshCw, Play, Pause, CheckCheck, Volume2, VolumeX,
  Sunrise, Sunset, Backpack, CalendarClock, Trash2, Snowflake,
  DoorOpen, AlarmClock, Save, ShieldAlert, Brain,
} from "lucide-react";
import { getAminaVoiceConfig, saveAminaVoiceConfig } from "@/actions/amina-voice-actions";

interface VoiceNotif {
  id: string; type: string; title: string; message: string;
  priority: string; trigger: string; isRead: boolean;
  spokenAt: string | null; createdAt: string;
}

const TYPE_META: Record<string, { icon: typeof Bell; label: string }> = {
  morning_briefing: { icon: Sunrise, label: "Briefing du matin" },
  afternoon_check: { icon: Sunset, label: "Point du soir" },
  school_check: { icon: Backpack, label: "Retour école" },
  sunday_evening: { icon: CalendarClock, label: "Semaine à venir" },
  trash_tomorrow: { icon: Trash2, label: "Poubelles" },
  fridge_j3: { icon: Snowflake, label: "Frigo — J-3" },
  fridge_j1: { icon: Snowflake, label: "Frigo — J-1" },
  fridge_j0: { icon: Snowflake, label: "Frigo — aujourd'hui" },
  guest_arrival: { icon: DoorOpen, label: "Invité" },
  late_return: { icon: AlarmClock, label: "Retard" },
};

const PRIORITY_STYLE: Record<string, string> = {
  urgent: "bg-red-500/10 text-red-300 border-red-500/20",
  normal: "bg-cyan-500/10 text-cyan-300 border-cyan-500/20",
  info: "bg-muted/50 text-foreground/75 border-border",
};

const TRASH_DAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

export default function AminaNotificationsPage() {
  const [items, setItems] = useState<VoiceNotif[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [showConfig, setShowConfig] = useState(false);
  const [cfg, setCfg] = useState<Record<string, string | number | boolean>>({});
  const [savingCfg, setSavingCfg] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const notify = (ok: boolean, text: string) => {
    setNotice({ ok, text });
    setTimeout(() => setNotice(null), 3500);
  };

  const load = useCallback(async (refresh = false) => {
    setLoading(true);
    try {
      const res = await fetch(`/api/amina/notifications${refresh ? "?refresh=1" : ""}`);
      const data = await res.json();
      if (data.success) {
        setItems(data.items ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } catch { /* réseau */ }
    setLoading(false);
  }, []);
  useEffect(() => { load(true); }, [load]);

  /* ── TTS navigateur ── */
  const speak = (notif: VoiceNotif) => {
    if (!("speechSynthesis" in window)) { notify(false, "Synthèse vocale non disponible sur cet appareil"); return; }
    window.speechSynthesis.cancel();
    if (speakingId === notif.id) { setSpeakingId(null); return; }
    const utter = new SpeechSynthesisUtterance(notif.message);
    utter.lang = "fr-FR";
    utter.rate = 0.95;
    utter.onend = () => setSpeakingId(null);
    window.speechSynthesis.speak(utter);
    setSpeakingId(notif.id);
    void fetch("/api/amina/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: notif.id, isRead: true, spoken: true }),
    }).catch(() => {});
  };

  const speakAllUnread = () => {
    const unread = items.filter(i => !i.isRead);
    if (unread.length === 0) { notify(false, "Aucune notification non lue"); return; }
    const full = unread.map(n => n.message).join(" ");
    if (!("speechSynthesis" in window)) { notify(false, "Synthèse vocale non disponible"); return; }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(full);
    utter.lang = "fr-FR"; utter.rate = 0.95;
    utter.onend = () => setSpeakingId(null);
    window.speechSynthesis.speak(utter);
    setSpeakingId("all");
    void fetch("/api/amina/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: unread.map(n => n.id), isRead: true, spoken: true }),
    }).catch(() => {});
  };

  const stopSpeaking = () => {
    window.speechSynthesis?.cancel();
    setSpeakingId(null);
  };

  const markAllRead = async () => {
    for (const n of items.filter(i => !i.isRead)) {
      await fetch("/api/amina/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: n.id, isRead: true }),
      }).catch(() => {});
    }
    await load();
    notify(true, "Tout marqué comme lu");
  };

  /* ── Configuration (propriétaire) ── */
  const openConfig = async () => {
    const saved = await getAminaVoiceConfig();
    setCfg(saved);
    setShowConfig(true);
  };

  const saveCfg = async () => {
    setSavingCfg(true);
    const res = await saveAminaVoiceConfig({
      morningTime: String(cfg.morningTime ?? "07:30"),
      afternoonTime: String(cfg.afternoonTime ?? "18:00"),
      schoolCheckEnabled: Boolean(cfg.schoolCheckEnabled),
      schoolCheckTime: String(cfg.schoolCheckTime ?? "17:15"),
      trashDay: String(cfg.trashDay ?? "lundi"),
      trashTime: String(cfg.trashTime ?? "19:30"),
      sundayTime: String(cfg.sundayTime ?? "19:00"),
      quietStart: String(cfg.quietStart ?? "22:00"),
      quietEnd: String(cfg.quietEnd ?? "07:00"),
      lateThresholdMin: Number(cfg.lateThresholdMin ?? 30),
    });
    setSavingCfg(false);
    notify(res.success, res.success ? "Configuration enregistrée" : (res.error ?? "Erreur"));
    if (res.success) setShowConfig(false);
  };

  const input = "w-full bg-card/60 border border-border rounded-xl px-4 py-2.5 text-foreground text-sm";
  const label = "text-xs font-medium text-muted-foreground uppercase tracking-wider";
  const fmtTime = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* En-tête */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 relative">
              <Bell className="w-6 h-6 text-cyan-400" />
              {unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center">{unreadCount}</span>
              )}
            </div>
            <div>
              <h1 className="text-2xl md:text-3xl font-serif text-foreground">Notifications Vocales</h1>
              <p className="text-sm text-foreground/75 mt-1">Ce que Amina annonce à la maison — programmées et automatiques</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Link href="/dashboard/amina/habits" className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40">
              <Brain className="w-4 h-4" /> Habitudes
            </Link>
            <button onClick={() => openConfig()} className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border text-sm hover:border-cyan-500/40">
              <ShieldAlert className="w-4 h-4" /> Horaires
            </button>
            <button onClick={() => load(true)} className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-cyan-700 rounded-xl text-sm font-medium text-white min-h-[48px]">
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Actualiser
            </button>
          </div>
        </div>

        {notice && (
          <div className={`flex items-center gap-2 p-3 rounded-xl text-sm ${notice.ok ? "bg-emerald-500/10 border border-emerald-500/20 text-emerald-300" : "bg-red-500/10 border border-red-500/20 text-red-300"}`} role="status">
            <CheckCheck className="w-4 h-4" /> {notice.text}
          </div>
        )}

        {/* Actions vocales globales */}
        <div className="flex gap-3">
          <button onClick={() => speakingId ? stopSpeaking() : speakAllUnread()} className="flex-1 flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
            {speakingId ? <><Pause className="w-4 h-4" /> Arrêter la lecture</> : <><Volume2 className="w-4 h-4" /> Tout lire ({items.filter(i => !i.isRead).length} non lues)</>}
          </button>
          <button onClick={markAllRead} className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-border text-sm hover:border-cyan-500/40 min-h-[48px]">
            <CheckCheck className="w-4 h-4" /> Tout marquer lu
          </button>
        </div>

        {/* Configuration (proprio) */}
        {showConfig && (
          <div className="bg-card/60 border border-border rounded-2xl p-6 space-y-5">
            <h2 className="text-lg font-serif">Horaires des annonces</h2>
            <div className="grid md:grid-cols-3 gap-4">
              <div className="space-y-1.5"><label className={label}>Briefing matin</label><input type="time" value={String(cfg.morningTime ?? "07:30")} onChange={e => setCfg({ ...cfg, morningTime: e.target.value })} className={input} /></div>
              <div className="space-y-1.5"><label className={label}>Point du soir</label><input type="time" value={String(cfg.afternoonTime ?? "18:00")} onChange={e => setCfg({ ...cfg, afternoonTime: e.target.value })} className={input} /></div>
              <div className="space-y-1.5"><label className={label}>Retour école</label><input type="time" value={String(cfg.schoolCheckTime ?? "17:15")} onChange={e => setCfg({ ...cfg, schoolCheckTime: e.target.value })} className={input} /></div>
              <div className="space-y-1.5"><label className={label}>Jour des poubelles</label><select value={String(cfg.trashDay ?? "lundi")} onChange={e => setCfg({ ...cfg, trashDay: e.target.value })} className={input}>{TRASH_DAYS.map(d => <option key={d} value={d}>{d}</option>)}</select></div>
              <div className="space-y-1.5"><label className={label}>Rappel poubelles</label><input type="time" value={String(cfg.trashTime ?? "19:30")} onChange={e => setCfg({ ...cfg, trashTime: e.target.value })} className={input} /></div>
              <div className="space-y-1.5"><label className={label}>Dimanche soir</label><input type="time" value={String(cfg.sundayTime ?? "19:00")} onChange={e => setCfg({ ...cfg, sundayTime: e.target.value })} className={input} /></div>
              <div className="space-y-1.5"><label className={label}>Silence à partir de</label><input type="time" value={String(cfg.quietStart ?? "22:00")} onChange={e => setCfg({ ...cfg, quietStart: e.target.value })} className={input} /></div>
              <div className="space-y-1.5"><label className={label}>Silence jusqu&apos;à</label><input type="time" value={String(cfg.quietEnd ?? "07:00")} onChange={e => setCfg({ ...cfg, quietEnd: e.target.value })} className={input} /></div>
              <div className="space-y-1.5"><label className={label}>Seuil retard (min)</label><input type="number" min={0} max={720} value={Number(cfg.lateThresholdMin ?? 30)} onChange={e => setCfg({ ...cfg, lateThresholdMin: Number(e.target.value) })} className={input} /></div>
            </div>
            <label className="flex items-center gap-3 text-sm cursor-pointer">
              <input type="checkbox" checked={Boolean(cfg.schoolCheckEnabled)} onChange={e => setCfg({ ...cfg, schoolCheckEnabled: e.target.checked })} className="w-4 h-4 accent-cyan-600" />
              Activer la vérification du retour d&apos;école (jours ouvrés, enfants du foyer)
            </label>
            <div className="flex gap-3">
              <button onClick={saveCfg} disabled={savingCfg} className="flex-1 bg-gradient-to-r from-cyan-600 to-cyan-700 disabled:from-muted disabled:to-muted disabled:text-muted-foreground text-white rounded-xl py-3 font-medium flex items-center justify-center gap-2 min-h-[48px]">
                {savingCfg ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Enregistrer
              </button>
              <button onClick={() => setShowConfig(false)} className="px-5 rounded-xl border border-border text-sm">Fermer</button>
            </div>
            <p className="text-xs text-muted-foreground">Fuseau du foyer : {String(cfg.timezone ?? "Europe/Paris")} · Les annonces urgentes (frigo J-0, retard) passent même pendant les heures silencieuses.</p>
          </div>
        )}

        {/* Liste */}
        {loading ? (
          <div className="flex justify-center py-12"><RefreshCw className="w-6 h-6 text-cyan-400 animate-spin" /></div>
        ) : items.length === 0 ? (
          <div className="text-center py-12 text-muted-foreground">
            <Bell className="w-10 h-10 mx-auto mb-3 opacity-30" />
            <p className="text-sm">Aucune notification pour l&apos;instant — Amina annoncera le briefing matin, les produits du frigo, les poubelles la veille…</p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map(n => {
              const meta = TYPE_META[n.type] ?? { icon: Bell, label: n.type };
              const Icon = meta.icon;
              return (
                <div key={n.id} className={`bg-card/60 border rounded-xl p-4 transition-all ${n.isRead ? "border-border opacity-70" : "border-cyan-500/30"}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className={`p-2 rounded-xl shrink-0 ${PRIORITY_STYLE[n.priority] ?? PRIORITY_STYLE.info}`}>
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-0.5">
                          <span className="text-sm font-semibold text-foreground">{n.title}</span>
                          {!n.isRead && <span className="w-2 h-2 rounded-full bg-cyan-400" aria-label="non lue" />}
                          <span className="text-[10px] px-2 py-0.5 rounded-full border border-border text-muted-foreground">{n.trigger === "scheduled" ? "programmée" : "automatique"}</span>
                        </div>
                        <p className="text-sm text-foreground/85">{n.message}</p>
                        <p className="text-xs text-muted-foreground mt-1">{fmtTime(n.createdAt)} · {meta.label}{n.spokenAt ? " · annoncée ✓" : ""}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => speak(n)}
                      className={`p-2.5 rounded-lg transition-colors shrink-0 ${speakingId === n.id ? "text-red-400 bg-red-400/10" : "text-muted-foreground hover:text-cyan-400 hover:bg-cyan-400/10"}`}
                      aria-label={speakingId === n.id ? "Arrêter" : "Lire à voix haute"}
                    >
                      {speakingId === n.id ? <VolumeX className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
