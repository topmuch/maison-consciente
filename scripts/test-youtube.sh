#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# TEST E2E — Module YouTube (rubriques, contenus, multi-zones, scan)
# À lancer APRÈS le démarrage du serveur local (port 3000).
# Usage : bash /home/z/my-project/scripts/test-youtube.sh
# ═══════════════════════════════════════════════════════════════
set -u
BASE="${BASE:-http://localhost:3000}"
JAR=$(mktemp /tmp/yt-cookies-XXXX.txt)
PASS=0; FAIL=0

ok()   { echo "  ✅ $1"; PASS=$((PASS+1)); }
ko()   { echo "  ❌ $1"; FAIL=$((FAIL+1)); }
assert_eq() { # nom attendu obtenu
  if [ "$2" = "$3" ]; then ok "$1"; else ko "$1 (attendu=$2, obtenu=$3)"; fi
}
assert_contains() {
  if echo "$3" | grep -qF -- "$2"; then ok "$1"; else ko "$1 (contenu « $2 » manquant)"; fi
}

echo "── Inscription compte de test ──"
EMAIL="yt-$(date +%s)@test.local"
REG=$(curl -sS -c "$JAR" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Test Netflix\",\"password\":\"TestYt1234!\"}")
assert_contains "inscription OK" '"success":true' "$REG"

echo "── Zones de QR codes ──"
Z1=$(curl -sS -b "$JAR" -X POST "$BASE/api/zones" -H 'Content-Type: application/json' -d '{"name":"Salon Netflix","icon":"sofa","color":"#8b5cf6"}')
Z2=$(curl -sS -b "$JAR" -X POST "$BASE/api/zones" -H 'Content-Type: application/json' -d '{"name":"Terrasse","icon":"sun"}')
Z3=$(curl -sS -b "$JAR" -X POST "$BASE/api/zones" -H 'Content-Type: application/json' -d '{"name":"Couloir legacy","config":{"youtubeUrl":"https://www.youtube.com/watch?v=M7lc1UVf-VE","youtubeLabel":"Legacy unique"}}')
Z1_ID=$(echo "$Z1" | jq -r .zone.id);  Z1_SLUG=$(echo "$Z1" | jq -r .zone.qrCode)
Z2_ID=$(echo "$Z2" | jq -r .zone.id);  Z2_SLUG=$(echo "$Z2" | jq -r .zone.qrCode)
Z3_SLUG=$(echo "$Z3" | jq -r .zone.qrCode)
[ -n "$Z1_ID" ] && [ "$Z1_ID" != "null" ] && ok "zones créées ($Z1_SLUG, $Z2_SLUG, $Z3_SLUG)" || ko "création zones"

echo "── Rubriques ──"
C1=$(curl -sS -b "$JAR" -X POST "$BASE/api/youtube/categories" -H 'Content-Type: application/json' -d '{"kind":"video","title":"Thriller"}')
C2=$(curl -sS -b "$JAR" -X POST "$BASE/api/youtube/categories" -H 'Content-Type: application/json' -d '{"kind":"video","title":"Comédie"}')
C3=$(curl -sS -b "$JAR" -X POST "$BASE/api/youtube/categories" -H 'Content-Type: application/json' -d '{"kind":"music","title":"Gospel"}')
C1_ID=$(echo "$C1" | jq -r .category.id); C2_ID=$(echo "$C2" | jq -r .category.id); C3_ID=$(echo "$C3" | jq -r .category.id)
assert_contains "rubrique vidéo créée" '"success":true' "$C1"
assert_contains "rubrique musique créée" '"kind":"music"' "$C3"

echo "── Contenus (liens multiples, multi-zones) ──"
I1=$(curl -sS -b "$JAR" -X POST "$BASE/api/youtube/items" -H 'Content-Type: application/json' \
  -d "{\"categoryId\":\"$C1_ID\",\"url\":\"https://www.youtube.com/watch?v=kfVH8S1IkOs\",\"zoneIds\":[\"$Z1_ID\"]}")
I2=$(curl -sS -b "$JAR" -X POST "$BASE/api/youtube/items" -H 'Content-Type: application/json' \
  -d "{\"categoryId\":\"$C1_ID\",\"url\":\"https://youtu.be/1La4QzGeaaQ\",\"zoneIds\":[\"$Z1_ID\",\"$Z2_ID\"]}")
I3=$(curl -sS -b "$JAR" -X POST "$BASE/api/youtube/items" -H 'Content-Type: application/json' \
  -d "{\"categoryId\":\"$C3_ID\",\"url\":\"https://music.youtube.com/watch?v=kXYiU_JCYtU\",\"zoneIds\":[]}")
I1_ID=$(echo "$I1" | jq -r .item.id); I2_ID=$(echo "$I2" | jq -r .item.id); I3_ID=$(echo "$I3" | jq -r .item.id)
assert_contains "vidéo 1 ajoutée" '"success":true' "$I1"
assert_contains "vidéo 2 (youtu.be) ajoutée, 2 zones" '"success":true' "$I2"
assert_contains "musique (music.youtube.com) ajoutée" '"success":true' "$I3"
BAD_CODE=$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/youtube/items" -H 'Content-Type: application/json' -d "{\"categoryId\":\"$C1_ID\",\"url\":\"https://vimeo.com/123456\"}")
assert_eq "lien non-YouTube refusé (400)" "400" "$BAD_CODE"

echo "── Lecture de l'arbre ──"
TREE=$(curl -sS -b "$JAR" "$BASE/api/youtube")
assert_eq "3 rubriques" "3" "$(echo "$TREE" | jq '.categories | length')"
assert_eq "Thriller a 2 contenus" "2" "$(echo "$TREE" | jq '[.categories[] | select(.title=="Thriller")][0].items | length')"
assert_eq "musique sans zone (en réserve)" "0" "$(echo "$TREE" | jq '[.categories[] | select(.kind=="music")][0].items[0].zoneIds | length')"
assert_eq "vidéo 2 associée à 2 zones" "2" "$(echo "$TREE" | jq '[.categories[] | select(.title=="Thriller")][0].items[1].zoneIds | length')"

echo "── Modifications ──"
P1=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/youtube/items/$I2_ID" -H 'Content-Type: application/json' -d "{\"zoneIds\":[\"$Z1_ID\"]}")
assert_eq "zones du contenu 2 → 1" "1" "$(echo "$P1" | jq '.item.zones | length')"
P2=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/youtube/items/$I2_ID" -H 'Content-Type: application/json' -d "{\"zoneIds\":[\"$Z1_ID\",\"$Z2_ID\"]}")
assert_eq "zones du contenu 2 → 2" "2" "$(echo "$P2" | jq '.item.zones | length')"
P3=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/youtube/categories/$C1_ID" -H 'Content-Type: application/json' -d '{"title":"Thriller & Suspense","imageUrl":"https://example.com/img.jpg"}')
assert_contains "rubrique renommée" 'Thriller & Suspense' "$P3"

echo "── Scan (interface Netflix) ──"
S1=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z1_SLUG\"}")
assert_contains "Z1 : rubrique Thriller présente" 'Thriller & Suspense' "$S1"
assert_eq "Z1 : 2 vidéos dans la rubrique" "2" "$(echo "$S1" | jq '.youtube.video[0].items | length')"
assert_contains "Z1 : miniature réelle i.ytimg.com" 'i.ytimg.com/vi/kfVH8S1IkOs/mqdefault.jpg' "$S1"
assert_contains "Z1 : widget legacy media retiré quand module actif" '"widgets":["weather"' "$S1"
assert_contains "Z1 : payload youtube présent" '"youtube"' "$S1"

S2=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z2_SLUG\"}")
assert_eq "Z2 : 1 vidéo (multi-zones)" "1" "$(echo "$S2" | jq '.youtube.video[0].items | length')"

S3=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z3_SLUG\"}")
assert_eq "Z3 (legacy, sans contenu) : youtube.video vide" "0" "$(echo "$S3" | jq '.youtube.video | length')"
assert_contains "Z3 : lien legacy toujours servi" 'M7lc1UVf-VE' "$S3"
assert_contains "Z3 : widget media legacy conservé" '"media"' "$S3"

echo "── Isolation entre foyers ──"
JAR2=$(mktemp /tmp/yt-cookies2-XXXX.txt)
REG2=$(curl -sS -c "$JAR2" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"yt2-$(date +%s)@test.local\",\"name\":\"Autre Foyer\",\"password\":\"TestYt1234!\"}")
ISO=$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR2" -X PATCH "$BASE/api/youtube/categories/$C1_ID" -H 'Content-Type: application/json' -d '{"title":"pirate"}')
assert_eq "rubrique d'un autre foyer → 404" "404" "$ISO"
T2=$(curl -sS -b "$JAR2" "$BASE/api/youtube")
assert_eq "autre foyer : 0 rubrique" "0" "$(echo "$T2" | jq '.categories | length')"

echo "── Suppressions ──"
assert_eq "suppression contenu" "200" "$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/youtube/items/$I3_ID")"
assert_eq "suppression rubrique" "200" "$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/youtube/categories/$C2_ID")"
DEL_CAT=$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/youtube/categories/$C1_ID")
assert_eq "suppression rubrique avec contenus" "200" "$DEL_CAT"
TREE2=$(curl -sS -b "$JAR" "$BASE/api/youtube")
assert_eq "arbre réduit à 1 rubrique" "1" "$(echo "$TREE2" | jq '.categories | length')"
assert_eq "cascade : 0 contenu restant" "0" "$(echo "$TREE2" | jq '[.categories[].items[]] | length')"
S1B=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$Z1_SLUG\"}")
assert_contains "Z1 : après suppression, module vide" '"video":[]' "$S1B"

rm -f "$JAR" "$JAR2"
echo ""
echo "═══════════════════════════════════"
echo "RÉSULTAT : $PASS réussis, $FAIL échoués"
[ "$FAIL" = "0" ] && echo "🎉 TOUS LES TESTS PASSENT" || echo "⚠️  Des tests échouent — voir ci-dessus"
exit "$FAIL"
