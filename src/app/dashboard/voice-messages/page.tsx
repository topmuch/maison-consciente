"use client";

/* ═══════════════════════════════════════════════════════════════
   MESSAGES VOCAUX — espace de réception du foyer (v25.0)
   Choisissez qui vous êtes : vous voyez vos messages personnels
   (visibles uniquement par vous) et les messages famille.
   ═══════════════════════════════════════════════════════════════ */

import { useEffect, useState } from "react";
import { Mic, RefreshCw, User } from "lucide-react";
import { VoiceMessagesInbox } from "@/components/scan/voice-messages-inbox";

interface Member { id: string; name: string; avatarColor?: string }

export default function VoiceMessagesPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [memberId, setMemberId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/family-members");
        const data = await res.json();
        if (data.success) {
          const list: Member[] = data.members ?? [];
          setMembers(list);
          // « Je suis… » mémorisé localement
          const saved = typeof window !== "undefined" ? window.localStorage.getItem("voice-me-member") : null;
          if (saved && list.some((m) => m.id === saved)) setMemberId(saved);
        }
      } catch { /* réseau */ }
      setLoading(false);
    })();
  }, []);

  const choose = (id: string) => {
    setMemberId(id);
    if (typeof window !== "undefined") window.localStorage.setItem("voice-me-member", id);
  };

  return (
    <div className="min-h-screen bg-transparent text-foreground p-4 md:p-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* En-tête */}
        <div className="flex items-center gap-4">
          <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-500/20">
            <Mic className="w-6 h-6 text-cyan-400" />
          </div>
          <div>
            <h1 className="text-2xl md:text-3xl font-serif text-foreground">Messages vocaux</h1>
            <p className="text-sm text-foreground/75 mt-1">Les voix laissées depuis les QR Salon et QR Entrée</p>
          </div>
        </div>

        {/* Sélecteur « Je suis… » */}
        <div className="bg-card/60 border border-border rounded-xl p-4">
          <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-3">Je suis…</p>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><RefreshCw className="w-4 h-4 animate-spin" /> Chargement…</div>
          ) : members.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun membre du foyer — créez les membres dans l&apos;onglet Famille.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {members.map((m) => (
                <button
                  key={m.id}
                  onClick={() => choose(m.id)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition-colors min-h-[44px] ${memberId === m.id ? "border-cyan-500/50 bg-cyan-500/10 text-cyan-300" : "border-border text-foreground/80 hover:border-cyan-500/30"}`}
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black text-black/80" style={{ background: m.avatarColor || "#d4a853" }}>
                    {m.name.slice(0, 1).toUpperCase()}
                  </span>
                  {m.name}
                  {memberId === m.id && <User className="w-3.5 h-3.5" />}
                </button>
              ))}
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Sans sélection : seuls les messages famille s&apos;affichent. Les messages personnels d&apos;un membre ne sont visibles que par lui.
          </p>
        </div>

        {/* Boîte de réception */}
        {memberId ? (
          <VoiceMessagesInbox memberId={memberId} />
        ) : (
          <VoiceMessagesInbox />
        )}
      </div>
    </div>
  );
}
