/* ═══════════════════════════════════════════════════════
   File d'attente hors-ligne — Smart Shop (dashboard)
   Si une mutation (ajout / coche / suppression d'article)
   échoue par perte de réseau, elle est empilée ici puis
   rejouée au retour de la connexion.
   ═══════════════════════════════════════════════════════ */

const KEY = 'maellis-shop-action-queue';
const MAX = 50;

export interface QueuedAction {
  id: string;
  at: number;
  /** Corps POST à rejouer vers /api/smart-shop */
  body: Record<string, unknown>;
}

export function getQueuedActions(): QueuedAction[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as QueuedAction[]) : [];
  } catch {
    return [];
  }
}

export function queuedActionCount(): number {
  return getQueuedActions().length;
}

export function enqueueShopAction(body: Record<string, unknown>): void {
  if (typeof window === 'undefined') return;
  try {
    const queue = getQueuedActions();
    queue.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: Date.now(), body });
    localStorage.setItem(KEY, JSON.stringify(queue.slice(-MAX)));
  } catch {
    /* stockage indisponible */
  }
}

function removeQueued(ids: string[]): void {
  try {
    const rest = getQueuedActions().filter((q) => !ids.includes(q.id));
    localStorage.setItem(KEY, JSON.stringify(rest));
  } catch {
    /* ignore */
  }
}

/**
 * Rejoue toutes les actions en file (séquentiel, dans l'ordre).
 * Retourne le nombre d'actions synchronisées avec succès.
 */
export async function flushShopActions(): Promise<number> {
  const queue = getQueuedActions();
  if (queue.length === 0) return 0;
  const done: string[] = [];
  for (const action of queue) {
    try {
      const res = await fetch('/api/smart-shop', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action.body),
      });
      if (res.ok) done.push(action.id);
      else if (res.status >= 400 && res.status < 500) done.push(action.id); // rejet définitif
      else break; // erreur serveur → on gardera le reste pour la prochaine fois
    } catch {
      break; // réseau toujours coupé
    }
  }
  removeQueued(done);
  return done.length;
}
