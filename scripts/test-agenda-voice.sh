#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════
# TEST E2E — Annonces vocales de l'AGENDA à l'heure du RDV
# 1. Crée un CalendarEvent (RDV agenda dashboard) à H+40 s
# 2. Insère un Appointment (modèle RDV) à H+40 s
# 3. Écoute le flux SSE du foyer pendant ~100 s
# 4. Vérifie : events `appointment:fire` reçus + notifications
#    écrites + marquage announced/reminderSent en base
# ═══════════════════════════════════════════════════════════════
set -u
BASE="${BASE:-http://localhost:3000}"
JAR=/tmp/jar-agenda-$$.txt
PASS=0; FAIL=0

ok()   { PASS=$((PASS+1)); echo "  ✅ $1"; }
ko()   { FAIL=$((FAIL+1)); echo "  ❌ $1"; }
check(){ if [ "$2" = "0" ]; then ok "$1"; else ko "$1"; fi; }

echo "── Compte de test ──"
EMAIL="ag-$(date +%s)@test.local"
curl -sS -c "$JAR" -X POST "$BASE/api/auth/register" -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"name\":\"Jean Agenda\",\"password\":\"TestAs1234!\"}" > /dev/null

echo "── RDV agenda (CalendarEvent) à H+40 s ──"
WHEN=$(python3 -c "from datetime import datetime,timedelta,timezone; print((datetime.now(timezone.utc)+timedelta(seconds=40)).isoformat())")
EVT=$(curl -sS -b "$JAR" -X POST "$BASE/api/agenda" -H 'Content-Type: application/json' \
  -d "{\"title\":\"RDV Docteur — test vocal\",\"date\":\"$WHEN\",\"type\":\"reminder\"}")
HH=$(echo "$EVT" | python3 -c "import json,sys; print(json.load(sys.stdin)['event']['householdId'])")
EVT_ID=$(echo "$EVT" | python3 -c "import json,sys; print(json.load(sys.stdin)['event']['id'])")
[ -n "$HH" ] && ok "event créé (household $HH)" || ko "event créé"

echo "── RDV modèle Appointment à H+40 s ──"
APPT_ID=$(python3 -c "import uuid,sqlite3,datetime; print(uuid.uuid4())")
WHEN_SQL=$(python3 -c "import time; print(int((time.time()+40)*1000))")
python3 - "$HH" "$APPT_ID" "$WHEN_SQL" <<'PY'
import sqlite3, sys
hh, appt_id, when_sql = sys.argv[1], sys.argv[2], sys.argv[3]
con = sqlite3.connect('/home/z/my-project/db/custom.db')
con.execute(
  "INSERT INTO Appointment (id, householdId, title, date, reminderSent, createdAt) "
  "VALUES (?, ?, 'Dentiste — test vocal', ?, 0, CURRENT_TIMESTAMP)",
  (appt_id, hh, when_sql),
)
con.commit()
PY
[ $? = "0" ] && ok "appointment inséré" || ko "appointment inséré"

echo "── Écoute SSE du foyer (~100 s) ──"
rm -f /tmp/sse-cap.txt
curl -sN -b "$JAR" "$BASE/api/sse" --max-time 100 > /tmp/sse-cap.txt 2>/dev/null &
SSE_PID=$!

echo "── Attente du tick scheduler (100 s) ──"
sleep 100
wait "$SSE_PID" 2>/dev/null

echo "── Vérifications ──"
grep -q "appointment:fire" /tmp/sse-cap.txt; check "SSE appointment:fire reçu" $?
grep -q "RDV Docteur" /tmp/sse-cap.txt; check "RDV agenda annoncé en SSE" $?
grep -q "Dentiste" /tmp/sse-cap.txt; check "RDV (Appointment) annoncé en SSE" $?

NOTIF=$(curl -sS -b "$JAR" "$BASE/api/household/notifications")
echo "$NOTIF" | grep -q "📅 Rendez-vous : RDV Docteur"; check "notification écrite (agenda)" $?
echo "$NOTIF" | grep -q "Rendez-vous : Dentiste"; check "notification écrite (appointment)" $?

PYOUT=$(python3 - "$EVT_ID" "$APPT_ID" <<'PY'
import sqlite3, sys
con = sqlite3.connect('/home/z/my-project/db/custom.db')
evt = con.execute("SELECT announced FROM CalendarEvent WHERE id=?", (sys.argv[1],)).fetchone()
apt = con.execute("SELECT reminderSent FROM Appointment WHERE id=?", (sys.argv[2],)).fetchone()
print(int(bool(evt[0])), int(bool(apt[0])))
PY
)
A=$(echo "$PYOUT" | cut -d' ' -f1); S=$(echo "$PYOUT" | cut -d' ' -f2)
[ "$A" = "1" ]; check "CalendarEvent.announced marqué" $?
[ "$S" = "1" ]; check "Appointment.reminderSent marqué" $?

rm -f "$JAR"
echo ""
echo "═══════════════════════════════════"
echo "RÉSULTAT : $PASS réussis, $FAIL échoués"
[ "$FAIL" = "0" ] && echo "🎉 ANNONCES AGENDA OK" || echo "⚠️  Voir échecs ci-dessus"
exit "$FAIL"
