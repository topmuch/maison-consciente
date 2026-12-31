import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import type { Prisma } from '@prisma/client';
import { getOptionalAuthUser } from '@/lib/server-auth';
import { resolveMemberByToken } from '@/lib/qr-owner';
import { broadcastEvent } from '@/lib/sse';
import { rateLimit } from '@/lib/rate-limit';

/* ═══════════════════════════════════════════════════════════════
   SMARTSHOP V2 — API unifiée (Admin QR Cuisine + Mobile QR PWA)

   POST /api/smart-shop/v2   { action, ...payload }

   Course guidée :
     get-state       — état complet (listes, sessions, frigo, favoris, stats)
     create-list     — nouvelle liste (guidedMode par défaut)
     update-list     — renommer / activer-désactiver le mode guidé
     delete-list     — supprimer (cascade items)
     add-item        — ajout (déduplique : quantité +1 si déjà présent)
     update-item     — modifier un article
     toggle-item     — cocher/décocher (+ checkedBy/checkedAt)
     delete-item     — retirer un article
     move-item       — remonter/descendre (ordre de parcours guidé)

   Scan & prix :
     scan            — catalogue foyer → OpenFoodFacts → historique prix
     set-price       — saisie caisse + alerte Amina si hausse ≥ 10 %

   Clôture & frigo :
     close-session   — clôture : session + remplissage auto du frigo
                       (Frigo/Congélateur/Placard + péremption par
                       catégorie) + ticket
     consume-fridge-item / delete-fridge-item / update-fridge-item
     readd-fridge-item  — « Recommander » → ajoute à la liste active

   Historique & favoris :
     recreate-list   — recréer une liste depuis une session passée
     add-favorite / delete-favorite / add-favorites-to-list

   Chaque mutation diffuse « smart-shop-update » en SSE → synchro
   instantanée Admin ⇄ Mobile ⇄ QR Personnel/Salon (portails v27).
   ═══════════════════════════════════════════════════════════════ */

export const dynamic = 'force-dynamic';

/* ─────────────────────────────────────────────────────────
   MÉTIER — catégories, rayons, péremptions, emplacements
   ───────────────────────────────────────────────────────── */

interface CatRule {
  aisle: string;
  fridgeCat: string;
  expDays: number;
  location: 'frigo' | 'congelateur' | 'placard';
}

const CAT_RULES: Record<string, CatRule> = {
  légumes: { aisle: 'Fruits & Légumes', fridgeCat: 'fruits_legumes', expDays: 7, location: 'frigo' },
  viande: { aisle: 'Boucherie', fridgeCat: 'viande', expDays: 3, location: 'frigo' },
  'produits laitiers': { aisle: 'Frais', fridgeCat: 'laitier', expDays: 7, location: 'frigo' },
  boulangerie: { aisle: 'Boulangerie', fridgeCat: 'boulangerie', expDays: 2, location: 'placard' },
  boissons: { aisle: 'Boissons', fridgeCat: 'autre', expDays: 180, location: 'placard' },
  'surgelés': { aisle: 'Surgelés', fridgeCat: 'congele', expDays: 90, location: 'congelateur' },
  alimentaire: { aisle: 'Épicerie', fridgeCat: 'conserves', expDays: 180, location: 'placard' },
  'hygiène': { aisle: 'Hygiène & Beauté', fridgeCat: 'autre', expDays: 365, location: 'placard' },
  entretien: { aisle: 'Entretien', fridgeCat: 'autre', expDays: 365, location: 'placard' },
  autre: { aisle: 'Divers', fridgeCat: 'autre', expDays: 7, location: 'frigo' },
};

function ruleFor(category: string | null | undefined): CatRule {
  if (category && CAT_RULES[category]) return CAT_RULES[category];
  return CAT_RULES.autre;
}

const UNITS = ['pièce', 'kg', 'litre', 'pack', 'boîte', 'sachet'];

function fmtXof(cents: number): string {
  return `${Math.round(cents / 100).toLocaleString('fr-FR')} F`;
}

function clientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'local'
  );
}

function fail(status: 400 | 401 | 403 | 404 | 429 | 500, error: string) {
  return NextResponse.json({ success: false, error }, { status });
}

function broadcast(householdId: string, payload: Record<string, unknown>): void {
  try {
    broadcastEvent(householdId, 'smart-shop-update', payload);
    broadcastEvent(householdId, 'shopping:updated', { listId: (payload.listId as string) ?? null });
  } catch {
    /* le temps réel ne doit jamais casser la requête */
  }
}

/* ── Notification Amina (hausse de prix ≥ 10 %) — écrite dans le
      centre (anti-doublon) + diffusée pour lecture vocale TTS ── */
async function notifyAmina(
  householdId: string,
  n: { type: string; title: string; message: string; priority?: string; dedupKey?: string; data?: Record<string, unknown> },
): Promise<void> {
  try {
    const key = n.dedupKey ?? `evt:${crypto.randomUUID()}`;
    const created = await prisma.voiceNotification.upsert({
      where: { householdId_dedupKey: { householdId, dedupKey: key } },
      create: {
        householdId,
        type: n.type,
        title: n.title,
        message: n.message,
        priority: n.priority ?? 'normal',
        trigger: 'event',
        dedupKey: key,
        data: JSON.stringify(n.data ?? {}),
      },
      update: { message: n.message, isRead: false },
    });
    broadcastEvent(householdId, 'amina:speak', {
      id: created.id,
      title: n.title,
      message: n.message,
      priority: n.priority ?? 'normal',
    });
  } catch {
    /* notification best-effort */
  }
}

/* ─────────────────────────────────────────────────────────
   HELPERS DB
   ───────────────────────────────────────────────────────── */

async function requireList(householdId: string, listId: unknown) {
  if (typeof listId !== 'string' || !listId) return null;
  return prisma.shoppingList.findFirst({ where: { id: listId, householdId } });
}

async function recalcSpentCents(listId: string): Promise<number> {
  return prisma.$transaction(
    async (tx) => {
      const checked = await tx.shoppingListItem.findMany({
        where: { listId, isChecked: true },
        select: { priceCents: true, quantity: true },
      });
      const spent = checked.reduce((sum, i) => sum + i.priceCents * i.quantity, 0);
      await tx.shoppingList.update({ where: { id: listId }, data: { spentCents: spent } });
      return spent;
    },
    { timeout: 20_000, maxWait: 10_000 },
  );
}

async function nextSortOrder(listId: string): Promise<number> {
  const last = await prisma.shoppingListItem.findFirst({
    where: { listId },
    orderBy: { sortOrder: 'desc' },
    select: { sortOrder: true },
  });
  return (last?.sortOrder ?? -1) + 1;
}

/* Numéro de ticket lisible : #2026-1221-1432 */
function ticketNumber(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `#${d.getFullYear()}-${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

interface SessionItem {
  barcode: string | null;
  name: string;
  brand: string | null;
  imageUrl: string | null;
  category: string | null;
  quantity: number;
  unit: string;
  unitPriceCents: number;
}

/* ─────────────────────────────────────────────────────────
   SCAN — catalogue foyer → OpenFoodFacts → historique prix
   ───────────────────────────────────────────────────────── */

const OFF_TIMEOUT_MS = 8000;

function mapOffCategory(categories: string | undefined): string {
  const c = (categories || '').toLowerCase();
  if (/(lait|milk|yaourt|yogurt|fromage|cheese|beurre|butter|crème)/.test(c)) return 'produits laitiers';
  if (/(fruit|légume|vegetable)/.test(c)) return 'légumes';
  if (/(viande|meat|poulet|chicken|bœuf|beef|poisson|fish|thon|merlu|saumon)/.test(c)) return 'viande';
  if (/(pain|bread|brioche|viennoiserie)/.test(c)) return 'boulangerie';
  if (/(boisson|soda|jus de|bière|vin |eau minérale|café|thé)/.test(c)) return 'boissons';
  if (/(surgelé|frozen|glace)/.test(c)) return 'surgelés';
  if (/(hygiène|hygiene|savon|shampooing|shampoo|dentifrice|cosmétic|gel douche)/.test(c)) return 'hygiène';
  if (/(entretien|ménager|detergent|détergent|lessive|nettoyant|javel)/.test(c)) return 'entretien';
  return 'alimentaire';
}

function gradeOf(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const g = v.trim().toLowerCase();
  return /^[a-e]$/.test(g) ? g : null;
}

async function scanBarcode(householdId: string, ean: string) {
  const [catalog, history] = await Promise.all([
    prisma.productCatalog.findFirst({ where: { householdId, barcode: ean } }),
    prisma.priceHistory.findMany({
      where: { householdId, barcode: ean },
      orderBy: { recordedAt: 'desc' },
      take: 8,
      select: { priceCents: true, recordedAt: true, storeName: true },
    }),
  ]);

  let product = catalog
    ? {
        name: catalog.name,
        brand: catalog.brand,
        imageUrl: catalog.imageUrl,
        category: catalog.category,
        nutriscore: catalog.nutriscore,
        ecoscore: catalog.ecoscore,
        ingredients: catalog.ingredients,
        allergens: catalog.allergens,
        source: catalog.source,
      }
    : null;
  let found = Boolean(catalog);

  /* OpenFoodFacts — produit inconnu du foyer (réseau best-effort) */
  if (!catalog) {
    try {
      const res = await fetch(`https://world.openfoodfacts.org/api/v0/product/${ean}.json`, {
        signal: AbortSignal.timeout(OFF_TIMEOUT_MS),
        headers: { 'User-Agent': 'Maellis SmartShop v2 (maellis.app)' },
      });
      if (res.ok) {
        const data = (await res.json()) as { status?: number; product?: Record<string, unknown> };
        const p = data?.product;
        if (data?.status === 1 && p) {
          const name = String(p.product_name_fr || p.product_name || p.generic_name || '').trim().slice(0, 120);
          if (name) {
            const allergensRaw = p.allergens_tags;
            const productData = {
              name,
              brand: (String(p.brands || '').split(',')[0] || '').trim().slice(0, 60) || null,
              imageUrl: (p.image_front_small_url || p.image_front_url || null) as string | null,
              category: mapOffCategory(p.categories as string | undefined),
              nutriscore: gradeOf(p.nutriscore_grade),
              ecoscore: gradeOf(p.ecoscore_grade),
              ingredients: (p.ingredients_text_fr || p.ingredients_text || null) as string | null,
              allergens: Array.isArray(allergensRaw)
                ? allergensRaw.map((a) => String(a).replace(/^[\w-]{2}:/, '')).slice(0, 6).join(', ') || null
                : null,
              source: 'openfoodfacts',
            };
            await prisma.productCatalog.upsert({
              where: { householdId_barcode: { householdId, barcode: ean } },
              create: { householdId, barcode: ean, ...productData },
              update: productData,
            });
            product = productData;
            found = true;
          }
        }
      }
    } catch {
      /* OpenFoodFacts indisponible → saisie manuelle */
    }
  }

  /* Variation de prix vs avant-dernier relevé */
  let changePercent: number | null = null;
  if (history.length >= 2 && history[1].priceCents > 0) {
    changePercent = Math.round(
      ((history[0].priceCents - history[1].priceCents) / history[1].priceCents) * 100,
    );
  }

  return {
    found,
    barcode: ean,
    product,
    lastPriceCents: catalog?.lastPriceCents ?? history[0]?.priceCents ?? null,
    priceHistory: history.map((h) => ({ priceCents: h.priceCents, recordedAt: h.recordedAt, storeName: h.storeName })),
    changePercent,
  };
}

/* ─────────────────────────────────────────────────────────
   FRIGO + STATS
   ───────────────────────────────────────────────────────── */

async function fridgePayload(householdId: string) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const in3days = new Date(now.getTime() + 3 * 24 * 3600 * 1000);
  const [items, consumed] = await Promise.all([
    prisma.fridgeItem.findMany({
      where: { householdId, consumed: false },
      orderBy: { expirationDate: 'asc' },
    }),
    prisma.fridgeItem.findMany({
      where: { householdId, consumed: true },
      orderBy: { consumedAt: 'desc' },
      take: 100,
      select: { estimatedPriceCents: true, consumedAt: true },
    }),
  ]);
  return {
    items,
    stats: {
      total: items.length,
      expiringSoon: items.filter((i) => i.expirationDate >= now && i.expirationDate <= in3days).length,
      expired: items.filter((i) => i.expirationDate < now).length,
      consumedMonth: consumed.filter((i) => i.consumedAt && i.consumedAt >= monthStart).length,
      wastePreventedCents: consumed.reduce((sum, i) => sum + (i.estimatedPriceCents ?? 0), 0),
    },
  };
}

async function statsPayload(householdId: string) {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const sessions = await prisma.shoppingSession.findMany({
    where: { householdId, status: 'closed', closedAt: { gte: monthStart } },
    orderBy: { closedAt: 'desc' },
    take: 100,
  });
  let monthTotalCents = 0;
  const byCategory: Record<string, number> = {};
  for (const s of sessions) {
    monthTotalCents += s.totalCents;
    const items = (Array.isArray(s.items) ? (s.items as unknown as SessionItem[]) : []);
    for (const it of items) {
      const cat = it.category ?? 'autre';
      byCategory[cat] = (byCategory[cat] ?? 0) + it.unitPriceCents * it.quantity;
    }
  }
  return {
    monthTotalCents,
    monthSessions: sessions.length,
    byCategory,
    avgSessionCents: sessions.length ? Math.round(monthTotalCents / sessions.length) : 0,
  };
}

async function fullState(householdId: string, userName: string, allPromos = false) {
  const now = new Date();
  const [lists, sessions, fridge, favorites, stats, completedLists, promos, supermarkets] = await Promise.all([
    prisma.shoppingList.findMany({
      where: { householdId, status: 'active' },
      orderBy: { startedAt: 'desc' },
      include: { items: { orderBy: [{ isChecked: 'asc' }, { sortOrder: 'asc' }] } },
    }),
    prisma.shoppingSession.findMany({
      where: { householdId, status: 'closed' },
      orderBy: { closedAt: 'desc' },
      take: 20,
    }),
    fridgePayload(householdId),
    prisma.shoppingFavorite.findMany({ where: { householdId }, orderBy: { sortOrder: 'asc' } }),
    statsPayload(householdId),
    prisma.shoppingList.findMany({
      where: { householdId, status: 'completed' },
      orderBy: { completedAt: 'desc' },
      take: 20,
      include: { items: true },
    }),
    // Promos du foyer (onglet Promos de la PWA /shop + gestion admin) :
    // mobile = actives dans leur fenêtre de validité ; admin (session) = toutes.
    prisma.shopPromo.findMany({
      where: allPromos
        ? { householdId }
        : {
            householdId,
            active: true,
            OR: [
              { startsAt: null },
              { startsAt: { lte: now } },
            ],
            AND: [
              { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
            ],
          },
      orderBy: { createdAt: 'desc' },
      take: 50,
    }),
    // Supermarchés du foyer saisis par l'admin (lat/lng — v35) :
    // l'app affiche « supermarché Auchan · itinéraire » même sans
    // géolocalisation navigateur. Mis en avant (isDefault) en premier.
    prisma.shopSupermarket.findMany({
      where: { householdId },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }],
    }),
  ]);

  return {
    lists,
    sessions,
    completedLists,
    fridge: fridge.items,
    fridgeStats: fridge.stats,
    favorites,
    stats,
    promos,
    supermarkets,
    me: userName,
  };
}

/* ─────────────────────────────────────────────────────────
   ROUTE PRINCIPALE
   ───────────────────────────────────────────────────────── */

interface Body {
  action?: string;
  memberToken?: string;
  [key: string]: unknown;
}

export async function POST(request: NextRequest) {
  let householdId = '';
  let userName = 'Un membre';
  let viaSession = false;
  try {
    const limit = rateLimit(`shop-v2:${clientIp(request)}`, 120, 60_000);
    if (limit.limited) return fail(429, 'Trop de requêtes — réessayez dans une minute');

    const body = (await request.json().catch(() => null)) as Body | null;
    const action = body?.action;
    if (!action || typeof action !== 'string') return fail(400, 'Action manquante');

    /* 1) Session du foyer — dashboard QR Cuisine ou PWA connectée. */
    const auth = await getOptionalAuthUser();
    householdId = auth?.householdId ?? '';
    userName = auth?.user?.name ?? 'Un membre';
    viaSession = Boolean(householdId);

    /* 2) Sans session : QR Personnel — le token du membre EST
       l'autorisation (même modèle que /api/smart-shop/portal).
       Utilisé par la PWA /shop?token=… ouverte depuis le portail
       /m/<token> par un membre de la famille. */
    if (!householdId) {
      const token = typeof body?.memberToken === 'string' ? body.memberToken.trim() : '';
      if (token) {
        const member = await resolveMemberByToken(token);
        if (member && member.isActive) {
          householdId = member.householdId;
          userName = member.name;
        }
      }
      if (!householdId) return fail(401, 'Non autorisé');
    }

    /* ═════════ ÉTAT ═════════ */
    if (action === 'get-state') {
      const state = await fullState(householdId, userName, viaSession);
      return NextResponse.json({ success: true, ...state });
    }

    /* ═════════ LISTES ═════════ */
    if (action === 'create-list') {
      const name = String(body.name ?? '').trim().slice(0, 80) || 'Mes courses';
      const budgetCents = Math.max(0, Math.round(Number(body.budgetCents ?? 0))) || 0;
      /* v52 : storeName persisté (assistant « Nouvelle liste » — chips
         supermarchés + saisie libre ; l'ancienne UI ne l'envoyait jamais). */
      const storeName =
        typeof body.storeName === 'string' && body.storeName.trim()
          ? body.storeName.trim().slice(0, 80)
          : null;
      const list = await prisma.shoppingList.create({
        data: { householdId, name, budgetCents, storeName, guidedMode: body.guidedMode !== false },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      });
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true, list });
    }

    if (action === 'update-list') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const data: { name?: string; guidedMode?: boolean; budgetCents?: number } = {};
      if (typeof body.name === 'string' && body.name.trim()) data.name = body.name.trim().slice(0, 80);
      if (typeof body.guidedMode === 'boolean') data.guidedMode = body.guidedMode;
      if (body.budgetCents !== undefined) data.budgetCents = Math.max(0, Math.round(Number(body.budgetCents) || 0));
      const updated = await prisma.shoppingList.update({
        where: { id: list.id },
        data,
        include: { items: { orderBy: [{ isChecked: 'asc' }, { sortOrder: 'asc' }] } },
      });
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true, list: updated });
    }

    if (action === 'delete-list') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      await prisma.shoppingList.delete({ where: { id: list.id } });
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true });
    }

    /* ═════════ ARTICLES ═════════ */
    if (action === 'add-item') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const name = String(body.name ?? '').trim().slice(0, 120);
      if (!name) return fail(400, 'Nom de produit requis');

      const quantity = Math.max(1, Math.round(Number(body.quantity ?? 1)) || 1);
      const unit = UNITS.includes(String(body.unit)) ? String(body.unit) : 'pièce';
      const category = typeof body.category === 'string' && body.category ? body.category : 'autre';
      const rule = ruleFor(category);
      const priceCents = Math.max(0, Math.round(Number(body.priceCents ?? 0)) || 0);
      /* v51 — SCAN DIRECT = ACHAT : la PWA /shop envoie isChecked=true
         pour un produit scanné en magasin (il est dans le panier → il
         est acheté). Les ajouts manuels/promos restent non cochés. */
      const bought = body.isChecked === true;
      const barcode = typeof body.barcode === 'string' && body.barcode ? body.barcode : null;

      /* Déduplication : même produit dans le MÊME état (coché ou non)
         déjà présent → quantité +1.
         • sans code-barres : fusion par nom (comportement historique)
         • avec code-barres (scan) : fusion par code-barres — scanner
           deux fois le même produit incrémente la quantité au lieu de
           créer deux lignes identiques. */
      const existing = await prisma.shoppingListItem.findFirst({
        where: {
          listId: list.id,
          isChecked: bought,
          ...(barcode ? { barcode } : { barcode: null, productName: name }),
        },
      });
      if (existing) {
        const merged = await prisma.shoppingListItem.update({
          where: { id: existing.id },
          data: {
            quantity: existing.quantity + quantity,
            priceCents: priceCents || existing.priceCents,
          },
        });
        await recalcSpentCents(list.id);
        broadcast(householdId, { action, listId: list.id, byName: userName });
        return NextResponse.json({ success: true, item: merged, merged: true });
      }

      const item = await prisma.shoppingListItem.create({
        data: {
          householdId,
          listId: list.id,
          barcode,
          productName: name,
          brand: typeof body.brand === 'string' ? body.brand.slice(0, 60) : null,
          imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl : null,
          category,
          aisle: rule.aisle,
          quantity,
          unit,
          priceCents,
          /* v51 — article acheté directement si scan en magasin */
          isChecked: bought,
          checkedAt: bought ? new Date() : null,
          checkedBy: bought ? userName : null,
          suggestedBy: ['user', 'ai', 'recipe', 'voice', 'routine'].includes(String(body.suggestedBy))
            ? String(body.suggestedBy)
            : 'user',
          sortOrder: await nextSortOrder(list.id),
        },
      });
      await recalcSpentCents(list.id);
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true, item });
    }

    if (action === 'update-item') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const item = await prisma.shoppingListItem.findFirst({
        where: { id: String(body.itemId ?? ''), listId: list.id },
      });
      if (!item) return fail(404, 'Article introuvable');
      const data: Record<string, unknown> = {};
      if (typeof body.productName === 'string' && body.productName.trim())
        data.productName = body.productName.trim().slice(0, 120);
      if (body.quantity !== undefined) data.quantity = Math.max(1, Math.round(Number(body.quantity) || 1));
      if (typeof body.unit === 'string' && UNITS.includes(body.unit)) data.unit = body.unit;
      if (typeof body.category === 'string' && body.category) {
        data.category = body.category;
        data.aisle = ruleFor(body.category).aisle;
      }
      if (body.priceCents !== undefined) data.priceCents = Math.max(0, Math.round(Number(body.priceCents) || 0));
      if (typeof body.notes === 'string') data.notes = body.notes.slice(0, 300);
      const updated = await prisma.shoppingListItem.update({ where: { id: item.id }, data });
      await recalcSpentCents(list.id);
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true, item: updated });
    }

    if (action === 'toggle-item') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const item = await prisma.shoppingListItem.findFirst({
        where: { id: String(body.itemId ?? ''), listId: list.id },
      });
      if (!item) return fail(404, 'Article introuvable');
      const nextChecked = !item.isChecked;
      const updated = await prisma.shoppingListItem.update({
        where: { id: item.id },
        data: {
          isChecked: nextChecked,
          checkedAt: nextChecked ? new Date() : null,
          checkedBy: nextChecked ? userName : null,
        },
      });
      const spent = await recalcSpentCents(list.id);
      broadcast(householdId, {
        action,
        listId: list.id,
        itemId: item.id,
        isChecked: nextChecked,
        spentCents: spent,
        byName: userName,
      });
      return NextResponse.json({ success: true, item: updated, spentCents: spent });
    }

    if (action === 'delete-item') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const item = await prisma.shoppingListItem.findFirst({
        where: { id: String(body.itemId ?? ''), listId: list.id },
      });
      if (!item) return fail(404, 'Article introuvable');
      await prisma.shoppingListItem.delete({ where: { id: item.id } });
      await recalcSpentCents(list.id);
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true });
    }

    if (action === 'move-item') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const dir = body.dir === 'up' ? 'up' : 'down';
      const items = await prisma.shoppingListItem.findMany({
        where: { listId: list.id },
        orderBy: { sortOrder: 'asc' },
      });
      const idx = items.findIndex((i) => i.id === String(body.itemId ?? ''));
      if (idx < 0) return fail(404, 'Article introuvable');
      const target = dir === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= items.length) {
        return NextResponse.json({ success: true, moved: false });
      }
      await prisma.$transaction([
        prisma.shoppingListItem.update({
          where: { id: items[idx].id },
          data: { sortOrder: items[target].sortOrder },
        }),
        prisma.shoppingListItem.update({
          where: { id: items[target].id },
          data: { sortOrder: items[idx].sortOrder },
        }),
      ]);
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true, moved: true });
    }

    /* ═════════ SCAN & PRIX ═════════ */
    if (action === 'scan') {
      const ean = String(body.barcode ?? '').replace(/\s+/g, '');
      if (!/^[0-9]{6,14}$/.test(ean)) return fail(400, 'Code-barres invalide');

      const result = await scanBarcode(householdId, ean);

      /* Contexte liste : déjà dans la liste ? */
      let inList = false;
      const listId = typeof body.listId === 'string' ? body.listId : null;
      if (listId) {
        const list = await requireList(householdId, listId);
        if (list) {
          inList = Boolean(
            await prisma.shoppingListItem.findFirst({
              where: { listId: list.id, barcode: ean, isChecked: false },
            }),
          );
        }
      }

      /* Favori ? */
      const productName = result.product?.name ?? '';
      const isFavorite = productName
        ? Boolean(
            await prisma.shoppingFavorite.findFirst({
              where: { householdId, name: productName },
            }),
          )
        : false;

      /* Alerte hausse en cours ? (dernier relevé vs précédent ≥ 10 %) */
      const alert =
        result.priceHistory.length >= 2 &&
        result.changePercent !== null &&
        result.changePercent >= 10
          ? {
              oldPriceCents: result.priceHistory[1].priceCents,
              newPriceCents: result.priceHistory[0].priceCents,
              changePercent: result.changePercent,
            }
          : null;

      return NextResponse.json({ success: true, ...result, inList, isFavorite, alert });
    }

    if (action === 'set-price') {
      const ean = String(body.barcode ?? '').replace(/\s+/g, '');
      if (!/^[0-9]{6,14}$/.test(ean)) return fail(400, 'Code-barres invalide');
      const priceCents = Math.max(0, Math.round(Number(body.priceCents ?? 0)));
      if (!priceCents) return fail(400, 'Prix invalide');

      const [prev, catalog] = await Promise.all([
        prisma.priceHistory.findFirst({
          where: { householdId, barcode: ean },
          orderBy: { recordedAt: 'desc' },
          select: { priceCents: true },
        }),
        prisma.productCatalog.findFirst({ where: { householdId, barcode: ean } }),
      ]);

      const name =
        (typeof body.name === 'string' && body.name.trim().slice(0, 120)) ||
        catalog?.name ||
        'Produit';
      const category =
        typeof body.category === 'string' && body.category ? body.category : catalog?.category ?? 'alimentaire';

      await prisma.$transaction([
        prisma.priceHistory.create({
          data: {
            householdId,
            barcode: ean,
            productName: name,
            priceCents,
            storeName: typeof body.storeName === 'string' ? body.storeName.slice(0, 60) : null,
          },
        }),
        prisma.productCatalog.upsert({
          where: { householdId_barcode: { householdId, barcode: ean } },
          create: {
            householdId,
            barcode: ean,
            name,
            category,
            brand: typeof body.brand === 'string' ? body.brand.slice(0, 60) : null,
            imageUrl: typeof body.imageUrl === 'string' ? body.imageUrl : null,
            lastPriceCents: priceCents,
            lastBoughtAt: new Date(),
            source: 'manual',
          },
          update: { name, category, lastPriceCents: priceCents, lastBoughtAt: new Date() },
        }),
      ]);

      /* Alerte hausse ≥ 10 % → Amina (centre + voix) + SSE */
      let changePercent: number | null = null;
      let alert: { oldPriceCents: number; newPriceCents: number; changePercent: number } | null = null;
      if (prev && prev.priceCents > 0 && priceCents > prev.priceCents) {
        changePercent = Math.round(((priceCents - prev.priceCents) / prev.priceCents) * 100);
        if (changePercent >= 10) {
          alert = { oldPriceCents: prev.priceCents, newPriceCents: priceCents, changePercent };
          await notifyAmina(householdId, {
            type: 'price_alert',
            title: 'Hausse de prix',
            message: `Le prix de ${name} a augmenté de ${changePercent} % : ${fmtXof(prev.priceCents)} → ${fmtXof(priceCents)}. Pensez à comparer en magasin.`,
            priority: changePercent >= 25 ? 'urgent' : 'normal',
            dedupKey: `price_alert:${ean}:${new Date().toISOString().slice(0, 10)}`,
            data: { barcode: ean, name, changePercent },
          });
        }
      }

      broadcast(householdId, { action, barcode: ean, byName: userName });
      return NextResponse.json({ success: true, priceCents, changePercent, alert });
    }

    /* ═════════ CLÔTURE → FRIGO + TICKET ═════════ */
    if (action === 'close-session') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const checkedItems = await prisma.shoppingListItem.findMany({
        where: { listId: list.id, isChecked: true },
        orderBy: { sortOrder: 'asc' },
      });
      if (checkedItems.length === 0) return fail(400, 'Aucun article acheté à clôturer');

      const storeName =
        (typeof body.storeName === 'string' && body.storeName.trim().slice(0, 60)) ||
        list.storeName ||
        null;
      const now = new Date();
      const totalCents = checkedItems.reduce((sum, i) => sum + i.priceCents * i.quantity, 0);

      const sessionItems: SessionItem[] = checkedItems.map((i) => ({
        barcode: i.barcode,
        name: i.productName,
        brand: i.brand,
        imageUrl: i.imageUrl,
        category: i.category,
        quantity: i.quantity,
        unit: i.unit,
        unitPriceCents: i.priceCents,
      }));

      const household = await prisma.household.findUnique({
        where: { id: householdId },
        select: { name: true },
      });

      const session = await prisma.shoppingSession.create({
        data: {
          householdId,
          status: 'closed',
          currency: 'XOF',
          items: sessionItems as unknown as Prisma.InputJsonValue,
          totalCents,
          storeName,
          openedAt: list.startedAt,
          closedAt: now,
        },
      });

      /* Remplissage AUTO du frigo : emplacement + péremption par catégorie.
         Le foyer ajuste ensuite chaque produit (Frigo/Congélateur/Placard). */
      const fridgeItems: Awaited<ReturnType<typeof prisma.fridgeItem.create>>[] = [];
      for (const i of checkedItems) {
        const rule = ruleFor(i.category);
        const created = await prisma.fridgeItem.create({
          data: {
            householdId,
            name: i.productName,
            category: rule.fridgeCat,
            quantity: i.quantity,
            unit: i.unit,
            purchaseDate: now,
            expirationDate: new Date(now.getTime() + rule.expDays * 24 * 3600 * 1000),
            barcode: i.barcode,
            location: rule.location,
            addedBy: userName,
            addedFrom: 'smartshop',
            estimatedPriceCents: i.priceCents * i.quantity,
          },
        });
        fridgeItems.push(created);
        if (i.barcode) {
          await prisma.productCatalog.upsert({
            where: { householdId_barcode: { householdId, barcode: i.barcode } },
            create: {
              householdId,
              barcode: i.barcode,
              name: i.productName,
              brand: i.brand,
              imageUrl: i.imageUrl,
              category: i.category,
              lastPriceCents: i.priceCents > 0 ? i.priceCents : null,
              lastBoughtAt: now,
            },
            update: {
              lastBoughtAt: now,
              ...(i.priceCents > 0 ? { lastPriceCents: i.priceCents } : {}),
            },
          });
        }
      }

      await prisma.shoppingList.update({
        where: { id: list.id },
        data: { status: 'completed', completedAt: now, spentCents: totalCents, storeName },
      });

      const receipt = {
        ticketId: ticketNumber(now),
        householdName: household?.name ?? null,
        buyerName: userName,
        storeName,
        lines: sessionItems.map((s) => ({
          name: s.name,
          quantity: s.quantity,
          unitPriceCents: s.unitPriceCents,
        })),
        totalCents,
        currency: 'XOF' as const,
        createdAt: now,
        sessionId: session.id,
      };

      broadcast(householdId, {
        action,
        listId: list.id,
        sessionId: session.id,
        totalCents,
        byName: userName,
      });
      return NextResponse.json({ success: true, session, fridgeItems, receipt });
    }

    /* ═════════ FRIGO ═════════ */
    if (action === 'consume-fridge-item') {
      const item = await prisma.fridgeItem.findFirst({
        where: { id: String(body.itemId ?? ''), householdId },
      });
      if (!item) return fail(404, 'Produit introuvable');
      const updated = await prisma.fridgeItem.update({
        where: { id: item.id },
        data: { consumed: true, consumedAt: new Date(), consumedBy: userName },
      });
      broadcast(householdId, { action, byName: userName });
      return NextResponse.json({ success: true, item: updated });
    }

    if (action === 'delete-fridge-item') {
      const item = await prisma.fridgeItem.findFirst({
        where: { id: String(body.itemId ?? ''), householdId },
      });
      if (!item) return fail(404, 'Produit introuvable');
      await prisma.fridgeItem.delete({ where: { id: item.id } });
      broadcast(householdId, { action, byName: userName });
      return NextResponse.json({ success: true });
    }

    if (action === 'update-fridge-item') {
      const item = await prisma.fridgeItem.findFirst({
        where: { id: String(body.itemId ?? ''), householdId },
      });
      if (!item) return fail(404, 'Produit introuvable');
      const data: Record<string, unknown> = {};
      if (['frigo', 'congelateur', 'placard'].includes(String(body.location)))
        data.location = body.location;
      if (body.quantity !== undefined) data.quantity = Math.max(0, Number(body.quantity) || 0);
      if (typeof body.expirationDate === 'string') {
        const d = new Date(body.expirationDate);
        if (!Number.isNaN(d.getTime())) data.expirationDate = d;
      }
      const updated = await prisma.fridgeItem.update({ where: { id: item.id }, data });
      broadcast(householdId, { action, byName: userName });
      return NextResponse.json({ success: true, item: updated });
    }

    if (action === 'readd-fridge-item') {
      const item = await prisma.fridgeItem.findFirst({
        where: { id: String(body.itemId ?? ''), householdId },
      });
      if (!item) return fail(404, 'Produit introuvable');
      const list =
        (await requireList(householdId, body.listId)) ??
        (await prisma.shoppingList.findFirst({
          where: { householdId, status: 'active' },
          orderBy: { startedAt: 'desc' },
        }));
      if (!list) return fail(400, 'Aucune liste active — créez-en une d’abord');
      const existing = await prisma.shoppingListItem.findFirst({
        where: { listId: list.id, isChecked: false, productName: item.name },
      });
      const added = existing
        ? await prisma.shoppingListItem.update({
            where: { id: existing.id },
            data: { quantity: existing.quantity + Math.max(1, Math.round(item.quantity) || 1) },
          })
        : await prisma.shoppingListItem.create({
            data: {
              householdId,
              listId: list.id,
              barcode: item.barcode,
              productName: item.name,
              category: item.category,
              aisle: ruleFor(item.category).aisle,
              quantity: Math.max(1, Math.round(item.quantity) || 1),
              unit: item.unit,
              priceCents: item.estimatedPriceCents
                ? Math.round(item.estimatedPriceCents / Math.max(1, item.quantity))
                : 0,
              suggestedBy: 'routine',
              sortOrder: await nextSortOrder(list.id),
            },
          });
      await recalcSpentCents(list.id);
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true, item: added, listId: list.id });
    }

    /* ═════════ FAVORIS ═════════ */
    if (action === 'add-favorite') {
      const name = String(body.name ?? '').trim().slice(0, 120);
      if (!name) return fail(400, 'Nom requis');
      const favorite = await prisma.shoppingFavorite.create({
        data: {
          householdId,
          name,
          unit: UNITS.includes(String(body.unit)) ? String(body.unit) : 'pièce',
          category: typeof body.category === 'string' && body.category ? body.category : 'alimentaire',
          sortOrder: (await prisma.shoppingFavorite.count({ where: { householdId } })) + 1,
        },
      });
      broadcast(householdId, { action, byName: userName });
      return NextResponse.json({ success: true, favorite });
    }

    if (action === 'delete-favorite') {
      const favorite = await prisma.shoppingFavorite.findFirst({
        where: { id: String(body.id ?? ''), householdId },
      });
      if (!favorite) return fail(404, 'Favori introuvable');
      await prisma.shoppingFavorite.delete({ where: { id: favorite.id } });
      broadcast(householdId, { action, byName: userName });
      return NextResponse.json({ success: true });
    }

    if (action === 'add-favorites-to-list') {
      const list = await requireList(householdId, body.listId);
      if (!list) return fail(404, 'Liste introuvable');
      const favorites = await prisma.shoppingFavorite.findMany({
        where: { householdId },
        orderBy: { sortOrder: 'asc' },
      });
      let added = 0;
      for (const f of favorites) {
        const exists = await prisma.shoppingListItem.findFirst({
          where: { listId: list.id, isChecked: false, productName: f.name },
        });
        if (exists) continue;
        const rule = ruleFor(f.category);
        await prisma.shoppingListItem.create({
          data: {
            householdId,
            listId: list.id,
            productName: f.name,
            category: f.category,
            aisle: rule.aisle,
            quantity: 1,
            unit: f.unit,
            suggestedBy: 'routine',
            sortOrder: await nextSortOrder(list.id),
          },
        });
        added += 1;
      }
      await recalcSpentCents(list.id);
      broadcast(householdId, { action, listId: list.id, byName: userName });
      return NextResponse.json({ success: true, added });
    }

    /* ═════════ HISTORIQUE — RECRÉER ═════════ */
    if (action === 'recreate-list') {
      const source = await prisma.shoppingList.findFirst({
        where: { id: String(body.listId ?? ''), householdId, status: 'completed' },
        include: { items: true },
      });
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId : null;
      if (!source && !sessionId) return fail(404, 'Source introuvable');

      let name = 'Récap courses';
      const itemsToCreate: Array<{
        barcode: string | null;
        name: string;
        brand: string | null;
        imageUrl: string | null;
        category: string | null;
        quantity: number;
        unit: string;
        priceCents: number;
      }> = [];

      if (source) {
        name = `${source.name} (recréée)`;
        for (const i of source.items) {
          itemsToCreate.push({
            barcode: i.barcode,
            name: i.productName,
            brand: i.brand,
            imageUrl: i.imageUrl,
            category: i.category,
            quantity: i.quantity,
            unit: i.unit,
            priceCents: i.priceCents,
          });
        }
      } else {
        const session = await prisma.shoppingSession.findFirst({
          where: { id: sessionId as string, householdId },
        });
        if (!session) return fail(404, 'Session introuvable');
        name = `Récap ${session.closedAt?.toLocaleDateString('fr-FR') ?? 'courses'}`;
        const items = (Array.isArray(session.items) ? (session.items as unknown as SessionItem[]) : []);
        for (const i of items) {
          itemsToCreate.push({
            barcode: i.barcode,
            name: i.name,
            brand: i.brand,
            imageUrl: i.imageUrl,
            category: i.category,
            quantity: i.quantity,
            unit: i.unit,
            priceCents: i.unitPriceCents,
          });
        }
      }

      const list = await prisma.shoppingList.create({
        data: { householdId, name, guidedMode: true },
      });
      let order = 0;
      for (const i of itemsToCreate) {
        const rule = ruleFor(i.category);
        await prisma.shoppingListItem.create({
          data: {
            householdId,
            listId: list.id,
            barcode: i.barcode,
            productName: i.name,
            brand: i.brand,
            imageUrl: i.imageUrl,
            category: i.category ?? 'autre',
            aisle: rule.aisle,
            quantity: Math.max(1, i.quantity),
            unit: UNITS.includes(i.unit) ? i.unit : 'pièce',
            priceCents: i.priceCents,
            sortOrder: order++,
          },
        });
      }
      broadcast(householdId, { action, listId: list.id, byName: userName });
      const created = await prisma.shoppingList.findUnique({
        where: { id: list.id },
        include: { items: { orderBy: { sortOrder: 'asc' } } },
      });
      return NextResponse.json({ success: true, list: created });
    }

    /* ═════════ PROMOS (onglet Promos — saisie admin, ajout membre) ═════════ */
    if (action === 'create-promo') {
      /* Réservé à la session dashboard (admin QR Cuisine) — un membre
         via token QR Personnel ne peut pas créer de promos. */
      if (!viaSession) return fail(403, 'Réservé à l\u2019administrateur du foyer');
      const title = String(body.title ?? '').trim().slice(0, 120);
      const storeName = String(body.storeName ?? '').trim().slice(0, 60);
      if (!title) return fail(400, 'Nom du produit requis');
      if (!storeName) return fail(400, 'Nom du magasin requis');
      const oldPriceCents = Math.max(0, Math.round(Number(body.oldPriceCents ?? 0)) || 0);
      const newPriceCents = Math.max(0, Math.round(Number(body.newPriceCents ?? 0)) || 0);
      if (!newPriceCents) return fail(400, 'Prix promo requis');
      const promo = await prisma.shopPromo.create({
        data: {
          householdId,
          title,
          storeName,
          category: typeof body.category === 'string' && body.category ? body.category : 'alimentaire',
          oldPriceCents,
          newPriceCents,
          imageUrl: typeof body.imageUrl === 'string' && body.imageUrl.trim() ? body.imageUrl.trim() : null,
          note: typeof body.note === 'string' && body.note.trim() ? body.note.trim().slice(0, 200) : null,
          active: body.active !== false,
          startsAt: typeof body.startsAt === 'string' && body.startsAt ? new Date(body.startsAt) : null,
          endsAt: typeof body.endsAt === 'string' && body.endsAt ? new Date(body.endsAt) : null,
          createdByName: userName,
        },
      });
      broadcast(householdId, { action, promoId: promo.id, byName: userName });
      return NextResponse.json({ success: true, promo });
    }

    if (action === 'update-promo') {
      if (!viaSession) return fail(403, 'Réservé à l\u2019administrateur du foyer');
      const promoId = String(body.promoId ?? '');
      const existing = await prisma.shopPromo.findFirst({ where: { id: promoId, householdId } });
      if (!existing) return fail(404, 'Promo introuvable');
      const data: Record<string, unknown> = {};
      if (typeof body.title === 'string' && body.title.trim()) data.title = body.title.trim().slice(0, 120);
      if (typeof body.storeName === 'string' && body.storeName.trim()) data.storeName = body.storeName.trim().slice(0, 60);
      if (typeof body.category === 'string' && body.category) data.category = body.category;
      if (body.oldPriceCents !== undefined) data.oldPriceCents = Math.max(0, Math.round(Number(body.oldPriceCents) || 0));
      if (body.newPriceCents !== undefined) data.newPriceCents = Math.max(0, Math.round(Number(body.newPriceCents) || 0));
      if (typeof body.imageUrl === 'string') data.imageUrl = body.imageUrl.trim() || null;
      if (typeof body.note === 'string') data.note = body.note.trim() || null;
      if (typeof body.active === 'boolean') data.active = body.active;
      if (typeof body.startsAt === 'string') data.startsAt = body.startsAt ? new Date(body.startsAt) : null;
      if (typeof body.endsAt === 'string') data.endsAt = body.endsAt ? new Date(body.endsAt) : null;
      const promo = await prisma.shopPromo.update({ where: { id: existing.id }, data });
      broadcast(householdId, { action, promoId: promo.id, byName: userName });
      return NextResponse.json({ success: true, promo });
    }

    if (action === 'delete-promo') {
      if (!viaSession) return fail(403, 'Réservé à l\u2019administrateur du foyer');
      const promoId = String(body.promoId ?? '');
      const existing = await prisma.shopPromo.findFirst({ where: { id: promoId, householdId } });
      if (!existing) return fail(404, 'Promo introuvable');
      await prisma.shopPromo.delete({ where: { id: existing.id } });
      broadcast(householdId, { action, promoId: existing.id, byName: userName });
      return NextResponse.json({ success: true });
    }

    if (action === 'get-promos') {
      const now = new Date();
      const promos = await prisma.shopPromo.findMany({
        where: viaSession && body.all === true
          ? { householdId }
          : {
              householdId,
              active: true,
              OR: [{ startsAt: null }, { startsAt: { lte: now } }],
              AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }],
            },
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      return NextResponse.json({ success: true, promos });
    }

    /* ═════════ SUPERMARCHÉS (lat/lng saisis par l'admin — v35) ═════════ */
    if (action === 'save-supermarket') {
      /* Réservé à la session dashboard — le membre via QR Personnel
         ne configure pas les magasins du foyer. */
      if (!viaSession) return fail(403, 'Réservé à l\u2019administrateur du foyer');
      const name = String(body.name ?? '').trim().slice(0, 80);
      const lat = Number(body.lat);
      const lng = Number(body.lng);
      if (!name) return fail(400, 'Nom du supermarché requis');
      if (!Number.isFinite(lat) || lat < -90 || lat > 90) return fail(400, 'Latitude invalide (entre -90 et 90)');
      if (!Number.isFinite(lng) || lng < -180 || lng > 180) return fail(400, 'Longitude invalide (entre -180 et 180)');
      const isDefault = body.isDefault === true;
      /* isDefault = le magasin mis en avant — un seul à la fois */
      if (isDefault) {
        await prisma.shopSupermarket.updateMany({ where: { householdId }, data: { isDefault: false } });
      } else {
        const count = await prisma.shopSupermarket.count({ where: { householdId } });
        if (count === 0) {
          /* Premier magasin du foyer → mis en avant automatiquement */
          body.isDefault = true;
        }
      }
      const editId = typeof body.supermarketId === 'string' && body.supermarketId ? body.supermarketId : null;
      const supermarket = editId
        ? await prisma.shopSupermarket.update({
            where: { id: (await prisma.shopSupermarket.findFirst({ where: { id: editId, householdId } }))?.id ?? editId },
            data: {
              name,
              lat,
              lng,
              address: typeof body.address === 'string' && body.address.trim() ? body.address.trim().slice(0, 200) : null,
              isDefault: body.isDefault === true,
            },
          }).catch(() => null)
        : await prisma.shopSupermarket.create({
            data: {
              householdId,
              name,
              lat,
              lng,
              address: typeof body.address === 'string' && body.address.trim() ? body.address.trim().slice(0, 200) : null,
              isDefault: body.isDefault === true,
            },
          });
      if (!supermarket) return fail(404, 'Supermarché introuvable');
      broadcast(householdId, { action, supermarketId: supermarket.id, byName: userName });
      return NextResponse.json({ success: true, supermarket });
    }

    if (action === 'delete-supermarket') {
      if (!viaSession) return fail(403, 'Réservé à l\u2019administrateur du foyer');
      const smId = String(body.supermarketId ?? '');
      const existing = await prisma.shopSupermarket.findFirst({ where: { id: smId, householdId } });
      if (!existing) return fail(404, 'Supermarché introuvable');
      await prisma.shopSupermarket.delete({ where: { id: existing.id } });
      broadcast(householdId, { action, supermarketId: existing.id, byName: userName });
      return NextResponse.json({ success: true });
    }

    return fail(400, `Action inconnue : ${action}`);
  } catch (err) {
    if (err instanceof Error && (err.message === 'UNAUTHORIZED' || err.message === 'NO_HOUSEHOLD')) {
      return fail(401, 'Non autorisé');
    }
    console.error('[SmartShopV2] POST error:', err);
    return fail(500, 'Erreur interne du serveur');
  }
}
