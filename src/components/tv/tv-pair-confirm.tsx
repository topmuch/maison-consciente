'use client';

/* ═══════════════════════════════════════════════════════════════
   TÉLÉPHONE — confirmation d'association (caméra native)

   Le QR affiché sur la TV contient /tv/pair?token=… : scanné avec
   l'appareil photo du téléphone il ouvre cette page. L'utilisateur
   confirme (prénom facultatif) → POST /api/tv/pairing/connect
   { via: "web" } → succès : la TV est associée, ouverture du
   portail de la pièce (télécommande) ou du lecteur de test.
   ═══════════════════════════════════════════════════════════════ */

import { useState } from 'react';
import { motion } from 'framer-motion';
import { Check, CircleAlert, Tv2 } from 'lucide-react';
import { QrdomotikMark } from './qrdomotik-mark';

interface PairInfo {
  zoneName: string | null;
  householdName: string | null;
  status: string;
}

type Phase = 'confirm' | 'connecting' | 'success' | 'error';

export function TvPairConfirm({ token, info }: { token: string; info: PairInfo | null }) {
  const [phase, setPhase] = useState<Phase>('confirm');
  const [name, setName] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const unknown = !info;
  const dead = info && info.status !== 'PENDING';

  const connect = async () => {
    setPhase('connecting');
    setErrorMsg(null);
    try {
      const res = await fetch('/api/tv/pairing/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, via: 'web', connectedBy: name || undefined }),
      });
      const json = (await res.json()) as { success?: boolean; error?: string };
      if (!json.success) throw new Error(json.error || 'Connexion impossible');
      setPhase('success');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau');
      setPhase('error');
    }
  };

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#0b0817] p-6 text-center">
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(560px 300px at 50% 10%, rgba(124,58,237,0.14), transparent 70%)',
        }}
      />
      <QrdomotikMark className="relative z-10 mb-8 h-12 w-auto" />

      {unknown && (
        <div className="relative z-10 max-w-md">
          <CircleAlert className="mx-auto mb-4 h-12 w-12 text-[#f87171]" />
          <p className="mb-2 text-xl font-bold text-white">QR inconnu</p>
          <p className="text-sm leading-relaxed text-white/55">
            Ce QR d&apos;association n&apos;existe pas (ou plus). Sur la TV, régénérez
            l&apos;écran « Associer cette TV » puis scannez à nouveau le QR.
          </p>
        </div>
      )}

      {dead && info && (
        <div className="relative z-10 max-w-md">
          <CircleAlert className="mx-auto mb-4 h-12 w-12 text-[#fbbf24]" />
          <p className="mb-2 text-xl font-bold text-white">
            {info.status === 'CONNECTED' ? 'TV déjà associée' : 'Session expirée'}
          </p>
          <p className="text-sm leading-relaxed text-white/55">
            {info.status === 'CONNECTED'
              ? 'Cette TV est déjà connectée à un téléphone — le code est à usage unique. « Déconnecter la TV » depuis le téléphone pour la réutiliser.'
              : 'Le QR n\'est valable que 10 minutes. Sur la TV, un nouveau QR est généré automatiquement — scannez-le à nouveau.'}
          </p>
        </div>
      )}

      {phase === 'confirm' && info && !dead && (
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative z-10 w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur"
        >
          <Tv2 className="mx-auto mb-3 h-10 w-10 text-[var(--accent-primary,#d4a853)]" />
          <h1 className="mb-1 text-xl font-black text-white">Connecter cette TV ?</h1>
          <p className="mb-6 text-sm text-white/55">
            {info.householdName ? `${info.householdName} — ` : ''}
            {info.zoneName ?? 'pièce'} : le téléphone deviendra la télécommande.
          </p>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Votre prénom (facultatif)"
            maxLength={40}
            className="mb-4 w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-base text-white placeholder:text-white/30 focus:border-white/30 focus:outline-none"
          />
          <button
            onClick={() => void connect()}
            className="w-full rounded-2xl px-6 py-4 text-base font-black text-[#0a0712]"
            style={{ background: 'linear-gradient(135deg, #d4a853, #f0c987)' }}
          >
            Connecter la TV
          </button>
          <p className="mt-3 text-[11px] text-white/35">
            Association unique — le QR expire dans 10 minutes.
          </p>
        </motion.div>
      )}

      {phase === 'connecting' && (
        <p className="relative z-10 text-lg text-white/60">Connexion à la TV…</p>
      )}

      {phase === 'error' && (
        <div className="relative z-10 max-w-md">
          <CircleAlert className="mx-auto mb-4 h-12 w-12 text-[#f87171]" />
          <p className="mb-4 text-base leading-relaxed text-white/80">{errorMsg}</p>
          <button
            onClick={() => setPhase(info && !dead ? 'confirm' : 'error')}
            className="rounded-2xl bg-white/10 px-8 py-3.5 text-sm font-bold text-white hover:bg-white/15"
          >
            Réessayer
          </button>
        </div>
      )}

      {phase === 'success' && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative z-10 flex flex-col items-center gap-4"
        >
          <div
            className="flex h-20 w-20 items-center justify-center rounded-full"
            style={{ background: 'rgba(74,222,128,0.15)', border: '2px solid rgba(74,222,128,0.5)' }}
          >
            <Check className="h-9 w-9 text-[#4ade80]" />
          </div>
          <p className="text-2xl font-black text-white">TV connectée !</p>
          <p className="max-w-sm text-sm leading-relaxed text-white/55">
            La TV passe au lecteur piloté. Depuis le portail de la pièce, « Diffuser sur TV »
            devient la télécommande (vidéos, lecture, volume, déconnexion).
          </p>
          <a
            href="/"
            className="mt-2 rounded-2xl bg-white/10 px-7 py-3 text-sm font-bold text-white hover:bg-white/15"
          >
            Retour à l&apos;accueil
          </a>
        </motion.div>
      )}

      <p className="absolute bottom-6 left-0 right-0 z-10 text-xs text-white/30">
        QRdomotik — Votre maison intelligente
      </p>
    </main>
  );
}
