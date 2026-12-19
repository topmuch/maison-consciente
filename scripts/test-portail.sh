#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# TEST E2E — PORTAIL QR (5 onglets) : Radio, Infos, Agenda,
# SmartShop (stocks/budget/historique), actions publiques du QR.
# À lancer APRÈS le démarrage du serveur local (port 3000).
# Usage : bash /home/z/my-project/scripts/test-portail.sh
# ═══════════════════════════════════════════════════════════════
set -u
BASE="${BASE:-http://localhost:3000}"
JAR=$(mktemp /tmp/pt-cookies-XXXX.txt)
PASS=0; FAIL=0

ok()   { echo "  ✅ $1"; PASS=$((PASS+1)); }
ko()   { echo "  ❌ $1"; FAIL=$((FAIL+1)); }
assert_eq() { if [ "$2" = "$3" ]; then ok "$1"; else ko "$1 (attendu=$2, obtenu=$3)"; fi; }
assert_contains() {
  if echo "$3" | grep -qF -- "$2"; then ok "$1"; else ko "$1 (contenu « $2 » manquant)"; fi;
}

echo "── Inscription compte de test ──"
EMAIL="pt-$(date +%s)@test.local"
REG=$(curl -sS -c "$JAR" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Famille Portail\",\"password\":\"TestPt1234!\"}")
assert_contains "inscription OK" '"success":true' "$REG"

echo "── Zones de QR codes ──"
Z1=$(curl -sS -b "$JAR" -X POST "$BASE/api/zones" -H 'Content-Type: application/json' -d '{"name":"Salon","icon":"sofa","color":"#8b5cf6"}')
Z2=$(curl -sS -b "$JAR" -X POST "$BASE/api/zones" -H 'Content-Type: application/json' -d '{"name":"Chambre","icon":"bed","color":"#fb7185"}')
Z1_ID=$(echo "$Z1" | jq -r .zone.id);  Z1_SLUG=$(echo "$Z1" | jq -r .zone.qrCode)
Z2_ID=$(echo "$Z2" | jq -r .zone.id);  Z2_SLUG=$(echo "$Z2" | jq -r .zone.qrCode)
[ -n "$Z1_ID" ] && [ "$Z1_ID" != "null" ] && ok "zones créées ($Z1_SLUG, $Z2_SLUG)" || ko "création zones"

echo "── RADIO — CRUD stations ──"
R1=$(curl -sS -b "$JAR" -X POST "$BASE/api/radio" -H 'Content-Type: application/json' \
  -d "{\"name\":\"RFM\",\"streamUrl\":\"https://stream.zenolive.com/kuk0syz5puquv\",\"genre\":\"Info\",\"zoneIds\":[\"$Z1_ID\"]}")
R2=$(curl -sS -b "$JAR" -X POST "$BASE/api/radio" -H 'Content-Type: application/json' \
  -d '{"name":"Sud FM","streamUrl":"https://stream.zenolive.com/rq40edfn3reuv","genre":"Info"}')
R1_ID=$(echo "$R1" | jq -r .station.id)
R2_ID=$(echo "$R2" | jq -r .station.id)
assert_contains "station RFM créée (zone Salon)" '"success":true' "$R1"
assert_contains "station Sud FM créée (toutes zones)" '"success":true' "$R2"
BAD=$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/radio" -H 'Content-Type: application/json' \
  -d '{"name":"X","streamUrl":"pas-une-url"}')
assert_eq "flux invalide refusé (400)" "400" "$BAD"
TREE=$(curl -sS -b "$JAR" "$BASE/api/radio")
assert_eq "2 stations listées" "2" "$(echo "$TREE" | jq '.stations | length')"
assert_eq "RFM liée à 1 zone" "1" "$(echo "$TREE" | jq '[.stations[] | select(.name=="RFM")][0].zoneIds | length')"
assert_contains "defaults flux sénégalais exposés" 'RFM (Radio Futurs Médias)' "$TREE"

echo "── INFOS — ville, signe, liens épinglés ──"
INFO_PATCH=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/infos" -H 'Content-Type: application/json' \
  -d '{"cityName":"Dakar","horoscopeSign":"lion"}')
assert_contains "ville + signe enregistrés" '"horoscopeSign":"Lion"' "$INFO_PATCH"
LINK=$(curl -sS -b "$JAR" -X POST "$BASE/api/infos" -H 'Content-Type: application/json' \
  -d '{"title":"Le Soleil","url":"https://lesoleil.sn/","source":"Presse Sénégal"}')
LINK_ID=$(echo "$LINK" | jq -r .link.id)
assert_contains "lien épinglé créé" '"success":true' "$LINK"
BADLINK=$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/infos" -H 'Content-Type: application/json' \
  -d '{"title":"x","url":"non-url"}')
assert_eq "lien invalide refusé (400)" "400" "$BADLINK"

echo "── AGENDA — événement + anniversaire membre ──"
EVT=$(curl -sS -b "$JAR" -X POST "$BASE/api/agenda" -H 'Content-Type: application/json' \
  -d "{\"title\":\"Grand théâtre — concert\",\"date\":\"$(date -d '+3 days' +%Y-%m-%d)\",\"type\":\"reminder\"}")
assert_contains "événement créé" 'Grand théâtre' "$EVT"
MEM=$(curl -sS -b "$JAR" -X POST "$BASE/api/family-members" -H 'Content-Type: application/json' \
  -d '{"name":"Fatou","role":"Child","avatarColor":"#fb7185"}')
MEM_ID=$(echo "$MEM" | jq -r .member.id)
# Anniversaire dans 5 jours (date complète du jour +5)
BIRTH=$(date -d '+5 days' +%Y-%m-%d)
BD=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/family-members/$MEM_ID" -H 'Content-Type: application/json' \
  -d "{\"birthDate\":\"$BIRTH\"}")
assert_contains "birthDate enregistré" '"success":true' "$BD"

echo "── PANTRY — stock maison ──"
P1=$(curl -sS -b "$JAR" -X POST "$BASE/api/pantry" -H 'Content-Type: application/json' \
  -d '{"action":"add","name":"Lait","quantity":1,"minQuantity":2,"unit":"litre","category":"alimentaire"}')
P1_ID=$(echo "$P1" | jq -r .product.id)
assert_contains "produit Lait créé → MANQUANT" '"status":"missing"' "$P1"
P2=$(curl -sS -b "$JAR" -X POST "$BASE/api/pantry" -H 'Content-Type: application/json' \
  -d '{"action":"add","name":"Huile","quantity":4,"minQuantity":2,"unit":"litre"}')
P2_ID=$(echo "$P2" | jq -r .product.id)
assert_contains "Huile → OK (4 > seuil×2=4? non: 4<=4 → low)" '"status":"low"' "$P2"
CONS=$(curl -sS -b "$JAR" -X POST "$BASE/api/pantry" -H 'Content-Type: application/json' \
  -d "{\"action\":\"consume\",\"id\":\"$P2_ID\",\"removeQuantity\":1}")
assert_contains "Huile consommée (4→3, seuil 2) → bientôt épuisé" '"status":"low"' "$CONS"
RESTOCK=$(curl -sS -b "$JAR" -X POST "$BASE/api/pantry" -H 'Content-Type: application/json' \
  -d "{\"action\":\"restock\",\"id\":\"$P2_ID\",\"addQuantity\":6}")
assert_contains "Huile réappro → OK" '"status":"ok"' "$RESTOCK"

echo "── SCAN Salon — payload du portail ──"
S1=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z1_SLUG\"}")
assert_contains "radio Salon : RFM présente" 'RFM' "$S1"
assert_contains "radio Salon : Sud FM présente (toutes zones)" 'Sud FM' "$S1"
assert_contains "horoscope présent (Lion)" '"horoscope"' "$S1"
assert_contains "horoscope signe = Lion" '"sign":"Lion"' "$S1"
assert_contains "éphémérides présentes" 'ephemerides' "$S1"
assert_contains "ville météo = Dakar" '"cityName":"Dakar"' "$S1"
assert_contains "météo temps réel" '"weather"' "$S1"
assert_contains "agenda : événement Grand théâtre" 'Grand théâtre' "$S1"
assert_contains "anniversaire Fatou (J-5 ≤ 60)" 'Fatou' "$S1"
assert_contains "pantry : Lait manquant" '"name":"Lait"' "$S1"
assert_contains "liens épinglés : Le Soleil" 'Le Soleil' "$S1"
assert_contains "budget présent" '"budget"' "$S1"
assert_contains "historique achats présent" '"purchaseHistory"' "$S1"

echo "── Scan Chambre — filtrage zone ──"
S2=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z2_SLUG\"}")
RFM_IN_Z2=$(echo "$S2" | jq '[.radio[]? | select(.name=="RFM")] | length')
assert_eq "RFM absente du QR Chambre (zone Salon)" "0" "$RFM_IN_Z2"
SUD_IN_Z2=$(echo "$S2" | jq '[.radio[]? | select(.name=="Sud FM")] | length')
assert_eq "Sud FM présente partout" "1" "$SUD_IN_Z2"

echo "── ACTIONS PUBLIQUES du QR (visiteur, sans compte) ──"
ADD=$(curl -sS -X POST "$BASE/api/scan-actions" -H 'Content-Type: application/json' \
  -d "{\"slug\":\"$Z1_SLUG\",\"action\":\"add-list-item\",\"name\":\"Sucre\",\"quantity\":2}")
assert_contains "visiteur ajoute « Sucre » à la liste" '"success":true' "$ADD"
REP=$(curl -sS -X POST "$BASE/api/scan-actions" -H 'Content-Type: application/json' \
  -d "{\"slug\":\"$Z1_SLUG\",\"action\":\"report-missing\",\"name\":\"Riz\"}")
assert_contains "visiteur signale « Riz » manquant" '"success":true' "$REP"
BADACT=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$BASE/api/scan-actions" -H 'Content-Type: application/json' \
  -d '{"slug":"zone-inexistante","action":"add-list-item","name":"X"}')
assert_eq "slug inconnu refusé (404)" "404" "$BADACT"
S3=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z1_SLUG\"}")
assert_contains "liste commune contient Sucre" 'Sucre' "$S3"
assert_contains "pantry contient Riz (signalé)" '"name":"Riz"' "$S3"

echo "── ACHAT → historique + budget ──"
L1=$(curl -sS -b "$JAR" -X POST "$BASE/api/smart-shop" -H 'Content-Type: application/json' \
  -d '{"action":"create-list","name":"Courses décembre","budgetCents":10000000}')
LIST_ID=$(echo "$L1" | jq -r .list.id)
ITEM=$(curl -sS -b "$JAR" -X POST "$BASE/api/smart-shop" -H 'Content-Type: application/json' \
  -d "{\"action\":\"add-item\",\"listId\":\"$LIST_ID\",\"productName\":\"Huile\",\"priceCents\":500000,\"quantity\":1}")
ITEM_ID=$(echo "$ITEM" | jq -r .item.id)
TOGGLE=$(curl -sS -b "$JAR" -X POST "$BASE/api/smart-shop" -H 'Content-Type: application/json' \
  -d "{\"action\":\"toggle-item\",\"listId\":\"$LIST_ID\",\"itemId\":\"$ITEM_ID\"}")
assert_contains "article coché (achat)" '"isChecked":true' "$TOGGLE"
S4=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z1_SLUG\"}")
assert_contains "historique : achat Huile enregistré" 'Huile' "$S4"
SPENT=$(echo "$S4" | jq '.portal.budget.listSpentCents')
assert_eq "dépense liste active = 500000 cents (5000 F)" "500000" "$SPENT"

echo "── PANTRY « to-list » ──"
TL=$(curl -sS -b "$JAR" -X POST "$BASE/api/pantry" -H 'Content-Type: application/json' \
  -d "{\"action\":\"to-list\",\"id\":\"$P1_ID\"}")
assert_contains "Lait manquant poussé dans la liste" '"success":true' "$TL"

echo "── Suppressions / nettoyage ──"
assert_eq "suppression station RFM" "200" "$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/radio/$R1_ID")"
assert_eq "suppression lien épinglé" "200" "$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/infos/$LINK_ID")"
TREE2=$(curl -sS -b "$JAR" "$BASE/api/radio")
assert_eq "1 station restante" "1" "$(echo "$TREE2" | jq '.stations | length')"

rm -f "$JAR"
echo ""
echo "═══════════════════════════════════"
echo "RÉSULTAT : $PASS réussis, $FAIL échoués"
[ "$FAIL" = "0" ] && echo "🎉 TOUS LES TESTS DU PORTAIL PASSENT" || echo "⚠️  Des tests échouent — voir ci-dessus"
exit "$FAIL"
