#!/usr/bin/env bash
# Concurrency tests against a real PostgreSQL database.
# Usage: DATABASE_URL=postgres://... ./tests/db-tests.sh
# WARNING: drops and recreates the schema in that database. Use a test database.
set -euo pipefail

DB="${DATABASE_URL:?set DATABASE_URL to a test database}"
BUYERS="${BUYERS:-1000}"
CAPACITY="${CAPACITY:-100}"
PARALLEL="${PARALLEL:-200}"
HERE="$(cd "$(dirname "$0")" && pwd)"
q() { psql "$DB" -qtAX -v ON_ERROR_STOP=1 -c "$1"; }
pass=0; fail=0
check() { # name, expected, actual
  if [[ "$2" == "$3" ]]; then echo "  PASS  $1 ($3)"; pass=$((pass+1));
  else echo "  FAIL  $1: expected $2, got $3"; fail=$((fail+1)); fi
}

echo "Setting up schema..."
q "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
psql "$DB" -qX -v ON_ERROR_STOP=1 -f "$HERE/../db/schema.sql" >/dev/null

EVENT=$(q "INSERT INTO events (name, venue, starts_at, status)
           VALUES ('Test Fest', 'Costinesti', now() + interval '30 days', 'on_sale') RETURNING id;")
TYPE=$(q "INSERT INTO ticket_types (event_id, name, price_cents, capacity)
          VALUES ('$EVENT', 'General Access', 18000, $CAPACITY) RETURNING id;")

# ---------------------------------------------------------------
echo; echo "1. Last-ticket race: $BUYERS buyers, $CAPACITY tickets, $PARALLEL at a time"
start=$(date +%s.%N)
seq 1 "$BUYERS" | xargs -P "$PARALLEL" -I{} sh -c \
  "psql '$DB' -qtAX -c \"SELECT reserve_tickets('$EVENT', 'buyer{}@test.ro', 'key-{}',
     '[{\\\"ticket_type_id\\\":\\\"$TYPE\\\",\\\"quantity\\\":1,\\\"holder_names\\\":[\\\"Buyer {}\\\"]}]')\" \
     >/dev/null 2>&1 && echo OK || echo SOLD_OUT" > /tmp/race.out
secs=$(echo "$(date +%s.%N) - $start" | bc)
check "orders created"        "$CAPACITY"              "$(grep -c OK /tmp/race.out)"
check "sold-out replies"      "$((BUYERS-CAPACITY))"   "$(grep -c SOLD_OUT /tmp/race.out)"
check "reserved counter"      "$CAPACITY"              "$(q "SELECT reserved FROM ticket_types WHERE id='$TYPE'")"
check "stock consistent"      "t"                      "$(q "SELECT consistent FROM stock_check WHERE id='$TYPE'")"
echo "        ($BUYERS requests in ${secs}s)"

# ---------------------------------------------------------------
echo; echo "2. Double-click: same idempotency key sent 5 times at once"
q "UPDATE ticket_types SET capacity = capacity + 10 WHERE id='$TYPE'"
seq 1 5 | xargs -P 5 -I{} psql "$DB" -qtAX -c \
  "SELECT reserve_tickets('$EVENT', 'dbl@test.ro', 'same-key',
   '[{\"ticket_type_id\":\"$TYPE\",\"quantity\":2,\"holder_names\":[\"Ana\",\"Mihai\"]}]')" > /tmp/dbl.out
check "distinct order IDs returned" "1" "$(sort -u /tmp/dbl.out | wc -l | tr -d ' ')"
check "orders with that key"        "1" "$(q "SELECT count(*) FROM orders WHERE idempotency_key='same-key'")"
check "stock taken once (2)"        "$((CAPACITY+2))" "$(q "SELECT reserved FROM ticket_types WHERE id='$TYPE'")"

# ---------------------------------------------------------------
echo; echo "3. Payment + webhook replay"
ORDER=$(sort -u /tmp/dbl.out | head -1)
check "first webhook"      "paid"      "$(q "SELECT confirm_payment('$ORDER', 'evt_1')")"
check "replayed webhook"   "duplicate" "$(q "SELECT confirm_payment('$ORDER', 'evt_1')")"
check "tickets issued"     "2"         "$(q "SELECT count(*) FROM tickets WHERE order_id='$ORDER'")"
check "names on tickets"   "Ana,Mihai" "$(q "SELECT string_agg(holder_name, ',' ORDER BY holder_name) FROM tickets WHERE order_id='$ORDER'")"

# ---------------------------------------------------------------
echo; echo "4. Replay at the gate: one ticket scanned 10 times at once"
TICKET=$(q "SELECT id FROM tickets WHERE order_id='$ORDER' LIMIT 1")
seq 1 10 | xargs -P 10 -I{} psql "$DB" -qtAX -c "SELECT use_ticket('$TICKET')" > /tmp/scan.out
check "valid scans"        "1" "$(grep -c '^valid$' /tmp/scan.out)"
check "already-used scans" "9" "$(grep -c '^already_used$' /tmp/scan.out)"
OTHER=$(q "INSERT INTO events (name, venue, starts_at, status) VALUES ('Other Gig', 'Club', now(), 'on_sale') RETURNING id;")
TICKET2=$(q "SELECT id FROM tickets WHERE order_id='$ORDER' AND id <> '$TICKET' LIMIT 1")
check "ticket at the wrong event's gate" "wrong_event" "$(q "SELECT use_ticket('$TICKET2', '$OTHER')")"
check "...and it stays unused"           "valid"       "$(q "SELECT status FROM tickets WHERE id='$TICKET2'")"
check "same ticket at the right gate"    "valid"       "$(q "SELECT use_ticket('$TICKET2', '$EVENT')")"

# ---------------------------------------------------------------
echo; echo "5. Hold expiry returns stock"
q "UPDATE orders SET expires_at = now() - interval '1 second' WHERE status='pending'"
released=$(q "SELECT expire_holds()")
check "stock after expiry (only paid order left)" "2" "$(q "SELECT reserved FROM ticket_types WHERE id='$TYPE'")"
check "stock consistent" "t" "$(q "SELECT consistent FROM stock_check WHERE id='$TYPE'")"

# ---------------------------------------------------------------
echo; echo "6. Late payment after expiry"
LATE=$(q "SELECT id FROM orders WHERE status='expired' LIMIT 1")
check "late payment, stock free" "paid" "$(q "SELECT confirm_payment('$LATE', 'evt_late_ok')")"
q "UPDATE ticket_types SET capacity = reserved WHERE id='$TYPE'"   # now completely sold out
LATE2=$(q "SELECT id FROM orders WHERE status='expired' LIMIT 1")
check "late payment, sold out" "refund_needed" "$(q "SELECT confirm_payment('$LATE2', 'evt_late_no')")"
check "order marked refunded"  "refunded"      "$(q "SELECT status FROM orders WHERE id='$LATE2'")"
check "stock consistent"       "t"             "$(q "SELECT consistent FROM stock_check WHERE id='$TYPE'")"

# ---------------------------------------------------------------
echo; echo "7. Database refuses oversell even if app code is wrong"
if q "UPDATE ticket_types SET reserved = capacity + 1 WHERE id='$TYPE'" 2>/dev/null; then
  check "CHECK constraint blocks oversell" "blocked" "allowed"
else
  check "CHECK constraint blocks oversell" "blocked" "blocked"
fi

echo; echo "Result: $pass passed, $fail failed"
[[ $fail -eq 0 ]]
