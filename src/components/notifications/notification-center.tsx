'use client';

/* ═══════════════════════════════════════════════════════
   CENTRE DE NOTIFICATIONS — Bell + Feed + Voice (TTS)

   Bug 5  : un centre visible dans le header (cloche + badge),
            tri par priorité, heures silencieuses, "tout marquer lu".
   Ext. 2 : bouton 🔊 qui lit les notifications non lues à voix
            haute via speechSynthesis (préférence persistée).

   Source de vérité : Household.notificationLog (Json) +
   /api/household/notifications (GET / PATCH).
   ═══════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Volume2, VolumeX, CheckCheck, RefreshCw, MoonStar } from 'lucide-react';
import type { NotificationLogEntry, NotificationPrefs } from '@/lib/notification-config';

/* ─── Priorité → poids (emergency en premier) ─── */
const PRIORITY_WEIGHT: Record<string, number> = {
  emergency: 0,
  high: 1,
  normal: 2,
  low: 3,
};

/* ─── Type → emoji ─── */
const TYPE_EMOJI: Record<string, string> = {
  morning: '🌅', meal: '🍽️', evening: '🌆', night: '🌙', anniversary: '🎉',
  rainAlert: '🌧️', extremeTemp: '🌡️', severeAlert: '⚠️', sunEvents: '☀️',
  reminder15min: '⏰', immediate: '📌', travelPrep: '🧳', checkout: '🛒', holiday: '🎊',
  doorWindow: '🚪', autoArm: '🔒', deviceBattery: '🔋', leak: '💧',
  stockLow: '📦', deals: '🏷️', autoReorder: '🛍️',
  routineStart: '🔄', phaseChange: '🔀', sleepMode: '😴',
  medication: '💊', emergency: '🚨', airQuality: '🫁',
  updateDone: '✅', lowBattery: '🔌', connectivity: '📡',
  dailyTip: '💡', quote: '📖', wellnessChallenge: '🧘',
};

/* ─── Priorité → couleur ─── */
const PRIORITY_STYLE: Record<string, string> = {
  emergency: 'border-red-500/40 bg-red-500/10 text-red-300',
  high: 'border-orange-500/30 bg-orange-500/10 text-orange-300',
  normal: 'border-cyan-500/20 bg-cyan-500/10 text-cyan-200',
  low: 'border-white/[0.06] bg-white/[0.03] text-foreground/60',
};

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

export default function NotificationCenter() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<NotificationLogEntry[]>([]);
  const [prefs, setPrefs] = useState<NotificationPrefs | null>(null);
  const [loading, setLoading] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const spokenIdsRef = useRef<Set<string>>(new Set());
  const voiceEnabledRef = useRef(false);

  /* ─── Load feed ─── */
  const fetchFeed = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/household/notifications');
      if (res.ok) {
        const data = await res.json();
        setEntries(Array.isArray(data.log) ? data.log : []);
        setPrefs(data.prefs || null);
      }
    } catch {
      // silently fail — le centre reste utilisable en offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchFeed();
    const interval = setInterval(fetchFeed, 60000); // rafraîchissement 1 min
    return () => clearInterval(interval);
  }, [fetchFeed]);

  /* ─── Voice preference (persistée) ─── */
  useEffect(() => {
    try {
      setVoiceEnabled(localStorage.getItem('mc-voice-notifications') === 'true');
    } catch { /* SSR / private mode */ }
  }, []);

  useEffect(() => {
    voiceEnabledRef.current = voiceEnabled;
  }, [voiceEnabled]);

  const toggleVoice = useCallback(() => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('mc-voice-notifications', String(next));
      } catch { /* ignore */ }
      if (next) {
        // Confirmation vocale immédiate
        try {
          const u = new SpeechSynthesisUtterance('Notifications vocales activées');
          u.lang = 'fr-FR';
          u.volume = 0.8;
          u.rate = 1.05;
          window.speechSynthesis.speak(u);
        } catch { /* TTS indisponible */ }
      } else {
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
      return next;
    });
  }, []);

  /* ─── Lecture vocale des non-lues (Ext. 2) ─── */
  const speakUnread = useCallback((items: NotificationLogEntry[]) => {
    if (!voiceEnabledRef.current) return;
    try {
      const unread = items
        .filter((e) => !e.consumed)
        .sort((a, b) =>
          (PRIORITY_WEIGHT[a.priority] ?? 2) - (PRIORITY_WEIGHT[b.priority] ?? 2) ||
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 3); // max 3 à chaque passe

      for (const e of unread) {
        const key = e.createdAt + e.type;
        if (spokenIdsRef.current.has(key)) continue;
        spokenIdsRef.current.add(key);
        const u = new SpeechSynthesisUtterance(e.message);
        u.lang = 'fr-FR';
        u.volume = 0.8;
        u.rate = 1.05;
        // les urgences passent en priorité : speechSynthesis les fera
        // partir dès la fin de l'énoncé courant
        if (e.priority === 'emergency') u.volume = 1;
        window.speechSynthesis.speak(u);
      }
    } catch { /* TTS indisponible */ }
  }, []);

  useEffect(() => {
    speakUnread(entries);
  }, [entries, speakUnread]);

  /* ─── Click outside ─── */
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  /* ─── Mark all read ─── */
  const markAllRead = useCallback(async () => {
    try {
      const res = await fetch('/api/household/notifications', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark-all-consumed' }),
      });
      if (res.ok) {
        setEntries((prev) => prev.map((e) => ({ ...e, consumed: true })));
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
      }
    } catch { /* ignore */ }
  }, []);

  /* ─── Derived ─── */
  const unreadCount = entries.filter((e) => !e.consumed).length;
  const quietHours = (() => {
    if (!prefs?.quietHours?.enabled) return false;
    const now = new Date();
    const { start, end } = prefs.quietHours;
    const h = now.getHours();
    return start <= end ? h >= start && h < end : h >= start || h < end;
  })();

  const sorted = [...entries].sort((a, b) =>
    (PRIORITY_WEIGHT[a.priority] ?? 2) - (PRIORITY_WEIGHT[b.priority] ?? 2) ||
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return (
    <div className="relative" ref={containerRef}>
      {/* ─── Bell trigger ─── */}
      <button
        onClick={() => {
          setOpen((o) => !o);
          if (!open) fetchFeed();
        }}
        className="relative h-9 w-9 flex items-center justify-center rounded-lg text-[#94a3b8] hover:text-[var(--accent-primary)] hover:bg-white/[0.04] transition-all duration-300 cursor-pointer"
        aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} non lues)` : ''}`}
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center animate-pulse">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
        {quietHours && (
          <span className="absolute -bottom-0.5 -right-0.5 text-[10px]" title="Heures silencieuses">
            🌙
          </span>
        )}
      </button>

      {/* ─── Panel ─── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="absolute right-0 top-11 w-[340px] max-w-[calc(100vw-2rem)] z-50 glass rounded-xl border border-white/[0.08] shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.06]">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[var(--accent-primary)]" />
                <span className="text-sm font-medium text-foreground">Notifications</span>
                {unreadCount > 0 && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-500/20 text-red-300">
                    {unreadCount} nouvelle{unreadCount > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1">
                {/* Voice toggle (Ext. 2) */}
                <button
                  onClick={toggleVoice}
                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                    voiceEnabled
                      ? 'text-emerald-400 bg-emerald-500/10'
                      : 'text-[#94a3b8] hover:text-foreground'
                  }`}
                  title={voiceEnabled ? 'Lecture vocale activée' : 'Activer la lecture vocale'}
                  aria-label={voiceEnabled ? 'Désactiver la lecture vocale' : 'Activer la lecture vocale'}
                >
                  {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                </button>
                <button
                  onClick={fetchFeed}
                  className="p-1.5 rounded-lg text-[#94a3b8] hover:text-foreground transition-colors cursor-pointer"
                  title="Rafraîchir"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
              </div>
            </div>

            {/* Quiet hours banner */}
            {quietHours && (
              <div className="flex items-center gap-2 px-4 py-2 bg-violet-500/10 border-b border-violet-500/20 text-violet-300 text-xs">
                <MoonStar className="w-3.5 h-3.5 shrink-0" />
                Heures silencieuses ({prefs?.quietHours.start}h–{prefs?.quietHours.end}h)
              </div>
            )}

            {/* Feed */}
            <div className="max-h-[360px] overflow-y-auto scrollbar-luxe">
              {sorted.length === 0 ? (
                <div className="py-10 text-center">
                  <Bell className="w-8 h-8 text-foreground/20 mx-auto mb-2" />
                  <p className="text-xs text-foreground/50 italic">Aucune notification</p>
                </div>
              ) : (
                sorted.map((e, i) => (
                  <div
                    key={`${e.createdAt}-${e.type}-${i}`}
                    className={`flex gap-3 px-4 py-3 border-b border-white/[0.04] transition-colors ${
                      e.consumed ? 'opacity-55' : ''
                    } ${PRIORITY_STYLE[e.priority] || PRIORITY_STYLE.normal}`}
                  >
                    <span className="text-base leading-none mt-0.5 shrink-0">
                      {TYPE_EMOJI[e.type] || '🔔'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs leading-snug break-words ${e.consumed ? '' : 'font-medium'}`}>
                        {e.message}
                      </p>
                      <p className="text-[10px] mt-1 opacity-60 flex items-center gap-1.5">
                        {timeAgo(e.createdAt)}
                        {!e.consumed && e.priority === 'emergency' && (
                          <span className="text-red-400 font-semibold">• URGENT</span>
                        )}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            {entries.length > 0 && (
              <div className="px-4 py-2.5 border-t border-white/[0.06]">
                <button
                  onClick={markAllRead}
                  disabled={unreadCount === 0}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-lg text-xs text-cyan-300 hover:bg-cyan-500/10 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  Tout marquer comme lu
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
