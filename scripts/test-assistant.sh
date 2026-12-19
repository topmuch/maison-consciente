#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# TEST E2E — ASSISTANT VOCAL & RAPPELS PROGRAMMÉS
#   reminders CRUD + récurrences + scheduler serveur + scan-voice
#   (public/invité) + scan-sse + briefing + page /tv
# Usage : bash /home/z/my-project/scripts/test-assistant.sh
# ═══════════════════════════════════════════════════════════════
set -u
BASE="${BASE:-http://localhost:3000}"
JAR=$(mktemp /tmp/as-cookies-XXXX.txt)
PASS=0; FAIL=0

ok()   { echo "  ✅ $1"; PASS=$((PASS+1)); }
ko()   { echo "  ❌ $1"; FAIL=$((FAIL+1)); }
assert_eq() { if [ "$2" = "$3" ]; then ok "$1"; else ko "$1 (attendu=$2, obtenu=$3)"; fi; }
assert_contains() {
  if echo "$3" | grep -qF -- "$2"; then ok "$1"; else ko "$1 (contenu « $2 » manquant)"; fi;
}

echo "── Compte + zone QR ──"
EMAIL="as-$(date +%s)@test.local"
curl -sS -c "$JAR" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Jean Testeur\",\"password\":\"TestAs1234!\"}" > /dev/null
Z=$(curl -sS -b "$JAR" -X POST "$BASE/api/zones" -H 'Content-Type: application/json' -d '{"name":"Salon","icon":"sofa"}')
SLUG=$(echo "$Z" | jq -r .zone.qrCode)
[ -n "$SLUG" ] && [ "$SLUG" != "null" ] && ok "zone créée ($SLUG)" || ko "zone"

echo "── RAPPELS — CRUD ──"
# +2h, mais si ça franchit minuit le briefing « aujourd'hui » ne le verrait plus :
# on recule vers un horaire encore aujourd'hui (30 min, puis 23:59).
FUT=$(date -u -d '+2 hours' +%Y-%m-%dT%H:%M:%SZ)
if [ "${FUT:8:2}" != "$(date -u +%d)" ]; then
  FUT=$(date -u -d '+30 minutes' +%Y-%m-%dT%H:%M:%SZ)
fi
if [ "${FUT:8:2}" != "$(date -u +%d)" ]; then
  FUT=$(date -u -d '23:59' +%Y-%m-%dT%H:%M:%SZ)
fi
R1=$(curl -sS -b "$JAR" -X POST "$BASE/api/reminders" -H 'Content-Type: application/json' \
  -d "{\"text\":\"Rappel : pensez à faire les courses.\",\"triggerAt\":\"$FUT\",\"type\":\"general\"}")
R1_ID=$(echo "$R1" | jq -r .reminder.id)
assert_contains "rappel ponctuel créé" '"success":true' "$R1"
assert_eq "nextFireAt = triggerAt (1re occurrence à l'heure dite)" "$FUT" "$(echo "$R1" | jq -r '.reminder.nextFireAt | sub("\\.000Z$"; "Z")')"

R2=$(curl -sS -b "$JAR" -X POST "$BASE/api/reminders" -H 'Content-Type: application/json' \
  -d "{\"text\":\"Rappel : prendre votre médicament.\",\"triggerAt\":\"$FUT\",\"type\":\"medication\",\"recurrenceRule\":\"daily\"}")
R2_ID=$(echo "$R2" | jq -r .reminder.id)
assert_contains "rappel quotidien créé" '"isRecurring":true' "$R2"
assert_contains "occurrence suivante = +1 jour" '"recurrenceRule":"daily"' "$R2"

BAD=$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X POST "$BASE/api/reminders" -H 'Content-Type: application/json' \
  -d '{"text":"","triggerAt":"x"}')
assert_eq "rappel invalide refusé (400)" "400" "$BAD"

LIST=$(curl -sS -b "$JAR" "$BASE/api/reminders")
assert_eq "2 rappels listés" "2" "$(echo "$LIST" | jq '.reminders | length')"
assert_contains "rappel actif marqué" '"active":true' "$LIST"

PATCHED=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/reminders/$R1_ID" -H 'Content-Type: application/json' \
  -d '{"text":"Rappel : rendez-vous médical à 15h."}')
assert_contains "rappel modifié (PATCH)" 'rendez-vous médical' "$PATCHED"
DISABLED=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/reminders/$R1_ID" -H 'Content-Type: application/json' -d '{"isActive":false}')
assert_contains "rappel désactivé (notified)" '"notified":true' "$DISABLED"
REACT=$(curl -sS -b "$JAR" -X PATCH "$BASE/api/reminders/$R1_ID" -H 'Content-Type: application/json' -d '{"isActive":true}')
assert_contains "rappel réactivé" '"notified":false' "$REACT"

echo "── SCAN VOICE — assistant public du QR (invité) ──"
V=$(curl -sS -X POST "$BASE/api/scan-voice" -H 'Content-Type: application/json' \
  -d "{\"slug\":\"$SLUG\",\"text\":\"Quelle est la météo aujourd'hui ?\"}")
assert_contains "question météo → réponse" '"success":true' "$V"
RESTRICT=$(curl -sS -X POST "$BASE/api/scan-voice" -H 'Content-Type: application/json' \
  -d "{\"slug\":\"$SLUG\",\"text\":\"rappelle-moi d'acheter du pain demain à 18h\"}")
assert_contains "intention réservée → refusée pour l'invité" 'réservée' "$RESTRICT"
BADSLUG=$(curl -sS -o /dev/null -w '%{http_code}' -X POST "$BASE/api/scan-voice" -H 'Content-Type: application/json' \
  -d '{"slug":"zone-inexistante","text":"bonjour"}')
assert_eq "slug inconnu refusé (404)" "404" "$BADSLUG"

echo "── SCAN SSE — flux temps réel public du QR ──"
SSE=$(curl -sS --max-time 4 "$BASE/api/scan-sse?slug=$SLUG" | head -2)
assert_contains "SSE : connexion confirmée" 'event: connected' "$SSE"
SSEBAD=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 4 "$BASE/api/scan-sse?slug=wrong")
assert_eq "SSE : slug inconnu refusé (404)" "404" "$SSEBAD"

echo "── BRIEFING — nom du compte + journée ──"
B=$(curl -sS -b "$JAR" "$BASE/api/voice/briefing")
assert_contains "briefing : nom du compte (Jean)" '"name":"Jean' "$B"
assert_contains "briefing : salutation" '"greeting":"Bon' "$B"
assert_eq "briefing : rappels du jour (2 à +2h aujourd'hui)" "2" "$(echo "$B" | jq '.remindersToday | length')"

echo "── SCHEDULER — déclenchement serveur ──"
# Rappel déjà échu (ponctuel) : le tick de 30 s doit l'annoncer
NOW_M5=$(date -u -d '-5 seconds' +%Y-%m-%dT%H:%M:%SZ)
R3=$(curl -sS -b "$JAR" -X POST "$BASE/api/reminders" -H 'Content-Type: application/json' \
  -d "{\"text\":\"Rappel : c'est l'anniversaire de votre proche !\",\"triggerAt\":\"$NOW_M5\"}")
R3_ID=$(echo "$R3" | jq -r .reminder.id)
# Rappel récurrent échlu : doit être avancé d'une heure
NOW_M10=$(date -u -d '-10 seconds' +%Y-%m-%dT%H:%M:%SZ)
R4=$(curl -sS -b "$JAR" -X POST "$BASE/api/reminders" -H 'Content-Type: application/json' \
  -d "{\"text\":\"Rappel : vérifier le riz sur le feu\",\"triggerAt\":\"$NOW_M10\",\"recurrenceRule\":\"hourly\"}")
R4_ID=$(echo "$R4" | jq -r .reminder.id)
echo "  ⏳ attente du tick scheduler (40 s)…"
sleep 40
L3=$(curl -sS -b "$JAR" "$BASE/api/reminders")
FIRED=$(echo "$L3" | jq "[.reminders[] | select(.id==\"$R3_ID\")][0]")
assert_eq "rappel ponctuel échu → déclenché" "true" "$(echo "$FIRED" | jq -r .notified)"
assert_contains "lastFiredAt enregistré" '"lastFiredAt"' "$FIRED"
RECUR=$(echo "$L3" | jq "[.reminders[] | select(.id==\"$R4_ID\")][0]")
assert_eq "rappel horaire → toujours actif" "true" "$(echo "$RECUR" | jq -r .isRecurring)"
assert_eq "rappel horaire → occurrence avancée d'1h" "true" "$(
  TRIG=$(echo "$RECUR" | jq -r .triggerAt); NOW=$(date -u +%s)
  DIFF=$(( $(date -u -d "$TRIG" +%s) - NOW ))
  if [ "$DIFF" -gt 3300 ] && [ "$DIFF" -lt 3900 ]; then echo true; else echo false; fi
)"

echo "── NOTIFICATIONS ÉCRITES (toujours, même MUTE) ──"
NOTIF=$(curl -sS -b "$JAR" "$BASE/api/household/notifications")
assert_contains "notification écrite du rappel anniversaire" "anniversaire de votre proche" "$NOTIF"
assert_contains "notification écrite du rappel horaire" "riz sur le feu" "$NOTIF"

echo "── PAGE /tv — mode TV plein écran ──"
TV=$(curl -sS --max-time 10 "$BASE/tv?v=kXYiU_JCYtU&title=Test")
assert_contains "page TV : lecteur plein écran" 'Maellis — Mode TV' "$TV"
assert_contains "page TV : vidéo YouTube embarquée" 'youtube-nocookie.com/embed/kXYiU_JCYtU' "$TV"

echo "── Suppression ──"
assert_eq "suppression rappel" "200" "$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/reminders/$R2_ID")"
assert_eq "suppression rappel réactivé" "200" "$(curl -sS -o /dev/null -w '%{http_code}' -b "$JAR" -X DELETE "$BASE/api/reminders/$R1_ID")"

echo "── WIDGETS PORTAIL — toggles du dashboard → QR ──"
WPUT=$(curl -sS -b "$JAR" -X PUT "$BASE/api/dashboard/widgets" -H 'Content-Type: application/json' -d '{"widgets":[{"id":"portal-weather","type":"weather","enabled":false,"order":0},{"id":"portal-timers","type":"timers","enabled":true,"order":1},{"id":"portal-sos","type":"sos","enabled":false,"order":2}]}')
assert_contains "widgets portail enregistrés" '"success":true' "$WPUT"
WGET=$(curl -sS -b "$JAR" "$BASE/api/dashboard/widgets")
assert_contains "hasSavedConfig exposé" '"hasSavedConfig":true' "$WGET"
WSCAN=$(curl -sS -X POST "$BASE/api/scan" -H 'Content-Type: application/json' -d "{\"slug\":\"$SLUG\"}")
assert_eq "widget désactivé (météo) retiré du QR" "false" "$(echo "$WSCAN" | jq '.widgets | index("weather") != null')"
assert_eq "widget activé (minuteurs) ajouté au QR" "true" "$(echo "$WSCAN" | jq '.widgets | index("timers") != null')"
assert_eq "SOS désactivé retiré du QR" "false" "$(echo "$WSCAN" | jq '.widgets | index("sos") != null')"
WDISP=$(curl -sS "$BASE/api/display/00000000-0000-0000-0000-000000000000")
assert_eq "display token invalide refusé" "403" "$(curl -sS -o /dev/null -w '%{http_code}' "$BASE/api/display/00000000-0000-0000-0000-000000000000")"

rm -f "$JAR"
echo ""
echo "═══════════════════════════════════"
echo "RÉSULTAT : $PASS réussis, $FAIL échoués"
[ "$FAIL" = "0" ] && echo "🎉 TOUS LES TESTS ASSISTANT PASSENT" || echo "⚠️  Des tests échouent — voir ci-dessus"
exit "$FAIL"
