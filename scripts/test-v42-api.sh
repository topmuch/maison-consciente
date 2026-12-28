#!/bin/bash
# ═══════════════════════════════════════════════════════════════
# TESTS API V42 — Écran de veille premium (météo/menu/RDV/photos/frigo)
# Usage: bash test-v42-api.sh [base_url]
# Défaut: http://localhost:3100 (dev, DB seedée par seed-test-v42.cjs)
# ═══════════════════════════════════════════════════════════════
BASE="${1:-http://localhost:3100}"
STATE="/home/z/my-project/scripts/v42-seed-state.json"
HH=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$STATE')).householdId)")
HH2="${HH%?}x"   # houseId corrompu (dernier char remplacé → foyer inexistant)
SALON="salon-test39"
CUISINE="cuisine-test39"
PHOTO_ID=$(DATABASE_URL="file:/home/z/my-project/maison-consciente/db/dev.db" node -e "const{PrismaClient}=require('/home/z/my-project/maison-consciente/node_modules/@prisma/client');const p=new PrismaClient();p.mediaItem.findFirst({where:{household:{name:'Foyer Diop (test v39)'}}}).then(m=>{console.log(m.id);return p.\$disconnect()})")

PASS=0; FAIL=0
ok()  { PASS=$((PASS+1)); echo "PASS | $1"; }
ko()  { FAIL=$((FAIL+1)); echo "FAIL | $1"; }
check() { # $1 libellé, $2 attendu (grep pattern), $3... commande
  local label="$1"; shift
  local pattern="$1"; shift
  local out; out=$("$@" 2>/dev/null)
  if echo "$out" | grep -qE "$pattern"; then ok "$label"; else ko "$label — obtenu: $(echo "$out" | head -c 220)"; fi
}

echo "═══ BASE=$BASE HH=$HH ═══"

# ── MÉTÉO ──
W=$(curl -s "$BASE/api/weather/dakar?zone=$SALON")
check "W1 météo foyer — success" '"success":true' echo "$W"
check "W2 météo — température numérique" '"temperature":[0-9]+' echo "$W"
check "W3 météo — coucher HH:mm" '"sunset":"[0-9]{2}:[0-9]{2}"' echo "$W"
check "W4 météo — condition FR" '"condition":"(Ensoleillé|Peu nuageux|Couvert|Variable)' echo "$W"
check "W5 météo — source cache|live|stale" '"source":"(cache|live|stale)"' echo "$W"
check "W6 météo sans zone — Dakar défaut" '"city":"Dakar"' curl -s "$BASE/api/weather/dakar"
check "W7 météo zone inexistante — Dakar défaut (pas 401, donnée publique)" '"city":"Dakar"' curl -s "$BASE/api/weather/dakar?zone=zone-fantome"

# ── MENU ──
M=$(curl -s "$BASE/api/menu/$HH/today?zone=$SALON")
check "M1 menu — success" '"success":true' echo "$M"
check "M2 menu — déjeuner Poulet yassa" 'Poulet yassa' echo "$M"
check "M3 menu — dîner Thieboudienne" 'Thieboudienne' echo "$M"
check "M4 menu — note chef réelle" 'Cuisin\\u00e9 par Aminata|Cuisiné par Aminata' echo "$M"
check "M5 menu — date ISO du jour" '"date":"[0-9]{4}-[0-9]{2}-[0-9]{2}"' echo "$M"
check "M6 menu houseId étranger — 403" '403' curl -s -o /dev/null -w "%{http_code}" "$BASE/api/menu/$HH2/today?zone=$SALON"
check "M7 menu sans zone — 401" '401' curl -s -o /dev/null -w "%{http_code}" "$BASE/api/menu/$HH/today"
check "M8 menu zone inexistante — 401" '401' curl -s -o /dev/null -w "%{http_code}" "$BASE/api/menu/$HH/today?zone=zone-fantome"

# ── ÉVÉNEMENTS ──
E=$(curl -s "$BASE/api/events/$HH/next?zone=$SALON")
check "E1 événements — success" '"success":true' echo "$E"
check "E2 événements — RDV Dentiste Léa" 'Dentiste Léa' echo "$E"
check "E3 événements — LIEU réel" 'Dr. Ndiaye' echo "$E"
check "E4 événements — kind rdv" '"kind":"rdv"' echo "$E"
check "E5 événements — countdown positif" '"countdownMin":[0-9]+' echo "$E"
check "E6 événements houseId étranger — 403" '403' curl -s -o /dev/null -w "%{http_code}" "$BASE/api/events/$HH2/next?zone=$SALON"

# ── PHOTOS ──
P=$(curl -s "$BASE/api/photos/$HH/slideshow?zone=$SALON")
check "P1 photos — success" '"success":true' echo "$P"
check "P2 photos — ≥2 photos" '"count":[2-9]' echo "$P"
check "P3 photos — URL /api/media inline" '"url":"/api/media\?id=' echo "$P"
if echo "$P" | grep -q 'membre-avatar'; then ko "P4 photos — aucun avatar membre exclu"; else ok "P4 photos — aucun avatar membre exclu"; fi
check "P5 photos houseId étranger — 403" '403' curl -s -o /dev/null -w "%{http_code}" "$BASE/api/photos/$HH2/slideshow?zone=$SALON"
check "P6 /api/media inline image — 200" '200' curl -s -o /dev/null -w "%{http_code}" "$BASE/api/media?id=$PHOTO_ID"

# ── FRIGO ──
F=$(curl -s "$BASE/api/fridge/$HH/alerts?zone=$CUISINE")
check "F1 frigo — success" '"success":true' echo "$F"
check "F2 frigo — poulet expire aujourd'hui" "Poulet frais.*Expire aujourd'hui" echo "$F"
check "F3 frigo — yaourt demain" 'Yaourt Velouté.*Expire demain' echo "$F"
check "F4a frigo — poisson J+2 en alerte" 'Poisson thiof.*Expire dans 2 jours' echo "$F"
check "F4b frigo — 3 produits frais (mangues/cristaline/lait)" '"freshCount":3' echo "$F"
check "F4c frigo — 8 produits actifs" '"totalActive":8' echo "$F"
check "F5 frigo houseId étranger — 403" '403' curl -s -o /dev/null -w "%{http_code}" "$BASE/api/fridge/$HH2/alerts?zone=$CUISINE"

# ── FAMILY/STATUS (bootstrap veille) ──
S=$(curl -s "$BASE/api/family/status?zoneSlug=$SALON")
check "S1 status — success" '"success":true' echo "$S"
check "S2 status — householdId exposé (bootstrap)" "\"householdId\":\"$HH\"" echo "$S"
check "S3 status — 5 zones du foyer" '"qrCode":"bain-test42"' echo "$S"
check "S4 status — Ousmane présent salon" 'Ousmane' echo "$S"
check "S5 status — menuToday inclus" '"menuToday"' echo "$S"

# ── APPELS EN ATTENTE (badge veille) ──
C=$(curl -s "$BASE/api/calls?zoneSlug=$SALON&action=pending")
check "C1 appels en attente — 1 seeded" '"success":true' echo "$C"

# ── ASSISTANT NAME (orbe) ──
A=$(curl -s "$BASE/api/assistant-name?zoneSlug=$SALON")
check "A1 assistant-name — success + nom" '"success":true,"name":"' echo "$A"

echo "════════════════════════════════════"
echo "RÉSULTAT: $PASS PASS / $FAIL FAIL"
exit $([ $FAIL -eq 0 ] && echo 0 || echo 1)
