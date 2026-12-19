/* ═════════════════════════════════════════════════════════
   RADIO — Stations par défaut (Sénégal)

   Chaque flux a été vérifié (HTTP 200, content-type audio/*)
   avant d'être inclus. Le foyer peut ajouter/supprimer ses
   propres stations depuis le dashboard (module Radio).
   ═════════════════════════════════════════════════════════ */

export interface DefaultRadioStation {
  name: string;
  streamUrl: string;
  genre: string;
}

/* Flux vérifiés le 2026-12-17 (curl : 200 + audio/mpeg ou audio/aac) */
export const DEFAULT_SENEGAL_STATIONS: DefaultRadioStation[] = [
  { name: 'RFM (Radio Futurs Médias)', streamUrl: 'https://stream.zenolive.com/kuk0syz5puquv', genre: 'Info' },
  { name: 'Sud FM', streamUrl: 'https://stream.zenolive.com/rq40edfn3reuv', genre: 'Info' },
  { name: 'Zik FM', streamUrl: 'https://stream.zeno.fm/z97k8ry9sxquv', genre: 'Musique' },
  { name: 'Rewmi FM', streamUrl: 'https://stream-61.zeno.fm/nkzsqg16t8quv', genre: 'Généraliste' },
  { name: 'Love FM 107.3', streamUrl: 'https://stream.zeno.fm/7cru7g7rcwzuv', genre: 'Musique' },
  { name: 'Dakar Musique', streamUrl: 'https://stream.dakarmusique.com/', genre: 'Musique' },
  { name: 'Lamp FM', streamUrl: 'https://stream.zenolive.com/q631qfx62neuv', genre: 'Généraliste' },
];
