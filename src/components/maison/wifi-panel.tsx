'use client';

/* ═══════════════════════════════════════════════════════
   MODULE WI-FI — onglet autonome (extrait de la vue maison,
   v25.0). Réseau du foyer stocké dans le coffre-fort public
   (type « wifi ») — affiché sur le QR d'Entrée et le QR Maison,
   mot de passe masqué au public, révélé au clic.
   ═══════════════════════════════════════════════════════ */

import { useCallback, useEffect, useState } from 'react';
import { Wifi, Loader2, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';

export function WifiPanel() {
  const [ssid, setSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiId, setWifiId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadWifi = useCallback(async () => {
    setLoadError(false);
    setLoading(true);
    try {
      // WiFi existant (coffre-fort public type « wifi »)
      const res = await fetch('/api/vault');
      if (res.ok) {
        const data = await res.json();
        const wifi = (data.secrets || []).find((s: { type: string }) => s.type === 'wifi');
        if (wifi) {
          setWifiId(wifi.id);
          setSsid(wifi.title || '');
          setWifiPassword(wifi.password || '');
        }
      }
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWifi();
  }, [loadWifi]);

  const saveWifi = async () => {
    if (!ssid.trim() || !wifiPassword.trim() || saving) return;
    setSaving(true);
    try {
      const payload = {
        title: ssid.trim(),
        username: 'Réseau WiFi du foyer',
        password: wifiPassword.trim(),
        type: 'wifi',
        isPublic: true,
      };
      const res = await fetch('/api/vault', {
        method: wifiId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(wifiId ? { id: wifiId, ...payload } : payload),
      });
      const data = await res.json();
      if (res.ok && (data.success !== false)) {
        if (!wifiId && data.secret?.id) setWifiId(data.secret.id);
        toast.success('WiFi enregistré — visible sur le QR d\u2019Entrée et le QR Maison');
      } else {
        toast.error(data.error || 'Enregistrement impossible');
      }
    } catch {
      toast.error('Erreur réseau');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl border-border bg-card">
      <CardContent className="p-5">
        {loading ? (
          <div className="flex items-center gap-3">
            <Loader2 className="w-5 h-5 text-primary animate-spin" />
            <span className="text-sm text-muted-foreground">Chargement du réseau…</span>
          </div>
        ) : (
          <>
            {loadError && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3">
                <p className="text-sm text-rose-400">Impossible de charger le WiFi — vérifiez votre connexion.</p>
                <button
                  onClick={loadWifi}
                  className="shrink-0 rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-400 transition-colors hover:bg-rose-500/15"
                >
                  <RefreshCw className="mr-1 inline h-3 w-3" /> Réessayer
                </button>
              </div>
            )}
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/10 flex items-center justify-center">
                <Wifi className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">WiFi de la maison</p>
                <p className="text-[11px] text-muted-foreground">Affiché sur le QR d&apos;Entrée et le QR Maison — mot de passe caché au public</p>
              </div>
            </div>
            <div className="space-y-2.5">
              <input
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
                placeholder="Nom du réseau (ex: MAELLIS-Maison)"
                className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-cyan-500/40"
              />
              <input
                type="text"
                value={wifiPassword}
                onChange={(e) => setWifiPassword(e.target.value)}
                placeholder="Mot de passe WiFi"
                className="w-full rounded-xl border border-border bg-black/20 px-3 py-2.5 text-sm text-foreground placeholder-muted-foreground/50 focus:outline-none focus:border-cyan-500/40"
              />
              <button
                onClick={saveWifi}
                disabled={!ssid.trim() || !wifiPassword.trim() || saving}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-cyan-500/15 text-sm font-semibold text-cyan-400 transition-colors hover:bg-cyan-500/25 disabled:opacity-40 sm:w-auto sm:px-6"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {wifiId ? 'Mettre à jour le WiFi' : 'Enregistrer le WiFi'}
              </button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
