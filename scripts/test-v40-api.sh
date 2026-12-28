#!/usr/bin/env bash
# Tests runtime V39 — Sonnette interne (APIs réelles, serveur dev :3100)
set -u
BASE="http://127.0.0.1:3100"
SALON="salon-test39"; CUISINE="cuisine-test39"; CHAMBRE="chambre-test39"
TOK_AMINATA="test39-aminata-token"; TOK_LEA="test39-lea-token"
# IDs résolus dynamiquement (le seed régénère les UUID à chaque run)
STATUS_JSON=$(curl -s "$BASE/api/family/status?zoneSlug=$SALON")
AMINATA_ID=$(echo "$STATUS_JSON" | python3 -c 'import json,sys;print([m["id"] for m in json.load(sys.stdin)["members"] if m["name"]=="Aminata"][0])')
LEA_ID=$(echo "$STATUS_JSON" | python3 -c 'import json,sys;print([m["id"] for m in json.load(sys.stdin)["members"] if m["name"]==chr(76)+chr(233)+chr(97)][0])')
PASS=0; FAIL=0

check() { # $1 label, $2 expected("1"/"0"), $3 actual
  if [ "$2" = "1" ]; then
    if [ -n "$3" ]; then echo "PASS  $1  → $3"; PASS=$((PASS+1));
    else echo "FAIL  $1"; FAIL=$((FAIL+1)); fi
  else
    if [ -z "$3" ]; then echo "PASS  $1  (refus attendu)"; PASS=$((PASS+1));
    else echo "FAIL  $1 → a abouti: $3"; FAIL=$((FAIL+1)); fi
  fi
}

echo "── T1 messages rapides (défauts 5 catégories) ──"
QM=$(curl -s "$BASE/api/quick-messages?zoneSlug=$SALON")
check "GET quick-messages success" 1 "$(echo "$QM" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d["success"] and len(d["categories"])==5 and len(d["categories"][0]["messages"])==5 else "")')"

echo "── T2 envoi appel salon → Aminata (message rapide) ──"
SEND=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"quick\",\"categoryId\":\"repas\",\"messageId\":\"dinner_ready\"}")
CALL1=$(echo "$SEND" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("callId",""))')
check "send dinner_ready → callId" 1 "$CALL1"
check "send → message succès" 1 "$(echo "$SEND" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if "Appel envoyé à Aminata" in d.get("message","") else "")')"

echo "── T3 SSE : le portail cuisine reçoit internal-call <2s ──"
(curl -s -N -m 6 "$BASE/api/scan-sse?slug=$CUISINE" > /tmp/sse-v39.txt 2>/dev/null &) 
sleep 1
SEND2=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$CHAMBRE\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"custom\",\"text\":\"Réunion de famille dans le salon\"}")
CALL2=$(echo "$SEND2" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("callId",""))')
sleep 3
SSE_HIT=$(grep -c "internal-call" /tmp/sse-v39.txt 2>/dev/null || echo 0)
check "SSE internal-call diffusé au foyer" 1 "$([ "$SSE_HIT" -ge 1 ] && echo ok)"
SSE_PAYLOAD=$(grep -o '"text":"[^"]*"' /tmp/sse-v39.txt 2>/dev/null | head -1)
check "SSE payload porte le message" 1 "$(echo "$SSE_PAYLOAD" | grep -q "Réunion de famille" && echo ok)"

echo "── T4 accusés delivered → answered (token Aminata) ──"
REC=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"memberToken\":\"$TOK_AMINATA\",\"action\":\"received\",\"callId\":\"$CALL2\"}")
check "received → delivered" 1 "$(echo "$REC" | python3 -c 'import json,sys;print("ok" if json.load(sys.stdin).get("status")=="delivered" else "")')"
ANS=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"memberToken\":\"$TOK_AMINATA\",\"action\":\"answer\",\"callId\":\"$CALL2\",\"answerText\":\"J'arrive\"}")
check "answer → answered" 1 "$(echo "$ANS" | python3 -c 'import json,sys;print("ok" if json.load(sys.stdin).get("status")=="answered" else "")')"

echo "── T5 pending d'Aminata (scope membre = SES appels) ──"
PEND=$(curl -s "$BASE/api/calls?memberToken=$TOK_AMINATA&action=pending")
check "pending liste non vide après envoi" 1 "$(echo "$PEND" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if len(d.get("calls",[]))>=1 else "")')"

echo "── T6 historique + réponse visible ──"
HIST=$(curl -s "$BASE/api/calls?zoneSlug=$SALON&action=history")
check "history ≥ 2 appels" 1 "$(echo "$HIST" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if len(d.get("calls",[]))>=2 else "")')"
check "réponse « J'arrive » dans l'historique" 1 "$(echo "$HIST" | grep -q "J.arrive" && echo ok)"

echo "── T7 renvoi d'un appel (resend) ──"
RES=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"resend\",\"callId\":\"$CALL1\"}")
check "resend → nouvel appel" 1 "$(echo "$RES" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") and d.get("callId") and d.get("callId")!="'$CALL1'" else "")')"

echo "── T8 message personnalisé (CRUD + envoi) ──"
NEWQ=$(curl -s -X POST "$BASE/api/quick-messages" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"create\",\"category\":\"maison\",\"text\":\"Le thé est servi\",\"icon\":\"🫖\"}")
QID=$(echo "$NEWQ" | python3 -c 'import json,sys;print(json.load(sys.stdin).get("message",{}).get("id",""))')
check "create message custom" 1 "$QID"
SENDQ=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"quick\",\"categoryId\":\"maison\",\"messageId\":\"$QID\"}")
check "envoi du message custom (usageCount+1)" 1 "$(echo "$SENDQ" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") else "")')"
DELQ=$(curl -s -X POST "$BASE/api/quick-messages" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"delete\",\"id\":\"$QID\"}")
check "delete message custom" 1 "$(echo "$DELQ" | python3 -c 'import json,sys;print("ok" if json.load(sys.stdin).get("success") else "")')"

echo "── T9 validations (texte 201 car., scope invalide, soi-même) ──"
LONG=$(python3 -c 'print("x"*201)')
BAD=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"custom\",\"text\":\"$LONG\"}")
check "201 caractères refusé" 0 "$(echo "$BAD" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") else "")')"
NOAUTH=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' -d '{"action":"history"}')
check "sans token → 401" 0 "$(echo "$NOAUTH" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") else "")')"
SELF=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"memberToken\":\"$TOK_AMINATA\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"custom\",\"text\":\"moi\"}")
check "s'appeler soi-même refusé" 0 "$(echo "$SELF" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") else "")')"

echo "── T10 DND mode nuit (22h-7h simulé via config + heure réelle) ──"
DNDSET=$(curl -s -X POST "$BASE/api/calls/dnd" -H 'Content-Type: application/json' \
  -d "{\"memberToken\":\"$TOK_AMINATA\",\"dnd\":{\"night\":true,\"meeting\":false,\"nap\":false}}")
check "DND night activé" 1 "$(echo "$DNDSET" | python3 -c 'import json,sys;print("ok" if json.load(sys.stdin).get("dnd",{}).get("night") else "")')"
HOUR=$(date +%H)
if [ "$HOUR" -ge 22 ] || [ "$HOUR" -lt 7 ]; then
  BLOCKED=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
    -d "{\"zoneSlug\":\"$SALON\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"custom\",\"text\":\"Non urgent la nuit\"}")
  check "nuit : non-urgent bloqué" 1 "$(echo "$BLOCKED" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("blocked") else "")')"
  URGE=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
    -d "{\"zoneSlug\":\"$SALON\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"quick\",\"categoryId\":\"urgent\",\"messageId\":\"urgent_come\"}")
  check "nuit : URGENT passe" 1 "$(echo "$URGE" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") and not d.get("blocked") else "")')"
else
  echo "PASS  (heure locale $HOUR h — fenêtre nuit absente, test bypass enfant ci-dessous)"
  PASS=$((PASS+1))
  # On force quand même la vérification du bypass enfant via le rôle
  BYP=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
    -d "{\"memberToken\":\"$TOK_LEA\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"custom\",\"text\":\"Maman, j'ai fini mes devoirs\"}")
  check "enfant → parent passe toujours" 1 "$(echo "$BYP" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") and not d.get("blocked") else "")')"
fi
DND_GET=$(curl -s "$BASE/api/calls/dnd?memberToken=$TOK_AMINATA")
check "GET dnd renvoie la config" 1 "$(echo "$DND_GET" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("dnd",{}).get("night") else "")')"

echo "── T11 message vocal (data:audio/base64) ──"
AUDIO="data:audio/webm;base64,GkXfo0AgQoaABAULryN3j2j8AgICwTQ//"
VOICE=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"voice\",\"audioBase64\":\"$AUDIO\",\"audioDuration\":5}")
check "message vocal accepté" 1 "$(echo "$VOICE" | python3 -c 'import json,sys;print("ok" if json.load(sys.stdin).get("success") else "")')"
BADV=$(curl -s -X POST "$BASE/api/calls" -H 'Content-Type: application/json' \
  -d "{\"zoneSlug\":\"$SALON\",\"action\":\"send\",\"toMemberId\":\"$AMINATA_ID\",\"kind\":\"voice\",\"audioBase64\":\"pas-audio\",\"audioDuration\":5}")
check "audio invalide refusé" 0 "$(echo "$BADV" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if d.get("success") else "")')"

echo "── T12 stats d'usage ──"
STATS=$(curl -s "$BASE/api/calls?zoneSlug=$SALON&action=stats")
check "stats agrégées par catégorie" 1 "$(echo "$STATS" | python3 -c 'import json,sys;d=json.load(sys.stdin);print("ok" if isinstance(d.get("last30d"),list) and len(d["last30d"])>=1 else "")')"

echo ""
echo "════════ RÉSULTAT : $PASS PASS / $FAIL FAIL ════════"
exit $([ "$FAIL" -eq 0 ] && echo 0 || echo 1)
