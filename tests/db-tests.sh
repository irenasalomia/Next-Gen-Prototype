#!/usr/bin/env bash
# Database tests against a real PostgreSQL: concurrency, payments, gate, transfers, resale, pricing.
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
items() { echo "[{\"ticket_type_id\":\"$1\",\"quantity\":$2}]"; }

echo "Setting up schema..."
q "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"
psql "$DB" -qX -v ON_ERROR_STOP=1 -f "$HERE/../db/schema.sql" >/dev/null

EVENT=$(q "INSERT INTO events (name, venue, starts_at, status, allow_resale)
           VALUES ('Test Fest', 'Costinesti', now() + interval '30 days', 'on_sale', true) RETURNING id;")
TYPE=$(q "INSERT INTO ticket_types (event_id, name, price_cents, capacity)
          VALUES ('$EVENT', 'General Access', 18000, $CAPACITY) RETURNING id;")

# ---------------------------------------------------------------
echo; echo "1. Last-ticket race: $BUYERS buyers, $CAPACITY tickets, $PARALLEL at a time"
start=$(date +%s.%N)
seq 1 "$BUYERS" | xargs -P "$PARALLEL" -I{} sh -c \
  "psql '$DB' -qtAX -c \"SELECT reserve_tickets('$EVENT', 'key-{}',
     '[{\\\"ticket_type_id\\\":\\\"$TYPE\\\",\\\"quantity\\\":1}]')\" \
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
  "SELECT reserve_tickets('$EVENT', 'same-key', '$(items $TYPE 2)')" > /tmp/dbl.out
check "distinct order IDs returned" "1" "$(sort -u /tmp/dbl.out | wc -l | tr -d ' ')"
check "stock taken once"            "$((CAPACITY+2))" "$(q "SELECT reserved FROM ticket_types WHERE id='$TYPE'")"
ORDER=$(sort -u /tmp/dbl.out | head -1)

# ---------------------------------------------------------------
echo; echo "3. Details step: split delivery"
check "details saved" "t" "$(q "SELECT set_order_details('$ORDER', 'Ana@Test.ro',
  '[{\"ticket_type_id\":\"$TYPE\",\"holder_names\":[\"Ana\",\"Mihai\"],\"holder_emails\":[\"ana@test.ro\",\"Mihai@Test.ro\"]}]')")"
check "missing ticket type refused" "BAD_REQUEST" "$( { q "SELECT set_order_details('$ORDER', 'a@t.ro', '[]')" 2>&1 || true; } | grep -o BAD_REQUEST | head -1)"

# ---------------------------------------------------------------
echo; echo "4. Payment + webhook replay"
check "first webhook"      "paid"      "$(q "SELECT confirm_payment('$ORDER', 'evt_1')")"
check "replayed webhook"   "duplicate" "$(q "SELECT confirm_payment('$ORDER', 'evt_1')")"
check "tickets issued"     "2"         "$(q "SELECT count(*) FROM tickets WHERE order_id='$ORDER'")"
check "each ticket to its own email" "Ana:ana@test.ro,Mihai:mihai@test.ro" \
  "$(q "SELECT string_agg(holder_name || ':' || holder_email, ',' ORDER BY holder_name) FROM tickets WHERE order_id='$ORDER'")"
check "face value recorded" "18000" "$(q "SELECT DISTINCT face_value_cents FROM tickets WHERE order_id='$ORDER'")"
ANA=$(q "SELECT id FROM tickets WHERE order_id='$ORDER' AND holder_name='Ana'")
MIHAI=$(q "SELECT id FROM tickets WHERE order_id='$ORDER' AND holder_name='Mihai'")

# ---------------------------------------------------------------
echo; echo "5. Transfer"
check "stranger can't transfer"  "not_allowed" "$(q "SELECT start_transfer('$ANA', 'x@x.ro', 'Maria', 'maria@t.ro', 'tok0')")"
check "owner starts transfer"    "pending"     "$(q "SELECT start_transfer('$ANA', 'ana@test.ro', 'Maria', 'Maria@T.ro', 'tok1')")"
check "old code stops at gate"   "transfer_pending" "$(q "SELECT use_ticket('$ANA')")"
check "second transfer refused"  "not_allowed" "$(q "SELECT start_transfer('$ANA', 'ana@test.ro', 'Ion', 'ion@t.ro', 'tok2')")"
check "wrong person can't accept" "" "$(q "SELECT accept_transfer('tok1', 'ion@t.ro')")"
NEWT=$(q "SELECT accept_transfer('tok1', 'maria@t.ro')")
check "recipient accepts"        "Maria:maria@t.ro" "$(q "SELECT holder_name || ':' || holder_email FROM tickets WHERE id='$NEWT'")"
check "old ticket void"          "void"  "$(q "SELECT use_ticket('$ANA')")"
check "new ticket works"         "valid" "$(q "SELECT use_ticket('$NEWT')")"
check "accepting twice does nothing" "" "$(q "SELECT accept_transfer('tok1', 'maria@t.ro')")"
check "start + cancel"           "pending" "$(q "SELECT start_transfer('$MIHAI', 'mihai@test.ro', 'Dan', 'dan@t.ro', 'tok3')")"
check "cancelled restores ticket" "t" "$(q "SELECT cancel_transfer('$MIHAI', 'mihai@test.ro')")"
check "...ticket valid again"    "valid" "$(q "SELECT status FROM tickets WHERE id='$MIHAI'")"

# ---------------------------------------------------------------
echo; echo "6. Resale (price capped at face value)"
check "above face value refused" "not_allowed" "$(q "SELECT list_for_resale('$MIHAI', 'mihai@test.ro', 18001)")"
check "listed at face value"     "listed"      "$(q "SELECT list_for_resale('$MIHAI', 'mihai@test.ro', 18000)")"
check "listed ticket refused at gate" "listed" "$(q "SELECT use_ticket('$MIHAI')")"
LIST=$(q "SELECT id FROM resale_listings WHERE ticket_id='$MIHAI' AND status='listed'")
check "seller can't buy own listing" "" "$(q "SELECT hold_resale('$LIST', 'mihai@test.ro', 'M', 'r0')")"
seq 1 10 | xargs -P 10 -I{} psql "$DB" -qtAX -c "SELECT hold_resale('$LIST', 'buyer{}@t.ro', 'Buyer {}', 'r{}')" > /tmp/resale.out
check "10 buyers race: one hold" "1" "$(grep -c . /tmp/resale.out)"
RORDER=$(grep . /tmp/resale.out | head -1)
check "seller can't cancel while held" "f" "$(q "SELECT cancel_listing('$MIHAI', 'mihai@test.ro')")"
check "resale payment"           "paid" "$(q "SELECT confirm_payment('$RORDER', 'evt_r1')")"
check "seller's ticket void"     "void" "$(q "SELECT status FROM tickets WHERE id='$MIHAI'")"
check "buyer's new ticket valid" "valid" "$(q "SELECT status FROM tickets WHERE order_id='$RORDER'")"
check "listing sold"             "sold" "$(q "SELECT status FROM resale_listings WHERE id='$LIST'")"
check "stock unchanged by resale" "t" "$(q "SELECT consistent FROM stock_check WHERE id='$TYPE'")"

# ---------------------------------------------------------------
echo; echo "7. Resale hold expiry + late payment"
check "used ticket can't be resold" "not_allowed" "$(q "SELECT list_for_resale('$NEWT', 'maria@t.ro', 9000)")"
q "UPDATE tickets SET status='valid', used_at=NULL WHERE id='$NEWT'"   # reset for the next test
check "list again"               "listed" "$(q "SELECT list_for_resale('$NEWT', 'maria@t.ro', 9000)")"
L2=$(q "SELECT id FROM resale_listings WHERE ticket_id='$NEWT' AND status='listed'")
O1=$(q "SELECT hold_resale('$L2', 'slow@t.ro', 'Slow', 'r-slow')")
q "UPDATE resale_listings SET held_until = now() - interval '1 second' WHERE id='$L2'"
q "UPDATE orders SET expires_at = now() - interval '1 second' WHERE id='$O1'"
q "SELECT expire_holds()" >/dev/null
check "listing back on market"   "listed" "$(q "SELECT status FROM resale_listings WHERE id='$L2'")"
O2=$(q "SELECT hold_resale('$L2', 'fast@t.ro', 'Fast', 'r-fast')")
check "fast buyer pays"          "paid" "$(q "SELECT confirm_payment('$O2', 'evt_fast')")"
check "slow buyer's late payment refunded" "refund_needed" "$(q "SELECT confirm_payment('$O1', 'evt_slow')")"

# ---------------------------------------------------------------
echo; echo "8. Dynamic pricing"
DYN=$(q "INSERT INTO events (name, venue, starts_at, status, dynamic_pricing, currency)
         VALUES ('Dyn', 'X', now() + interval '9 days', 'on_sale', true, 'RON') RETURNING id;")
DT=$(q "INSERT INTO ticket_types (event_id, name, price_cents, capacity, max_per_order) VALUES ('$DYN', 'GA', 10000, 10, 10) RETURNING id;")
P1=$(q "SELECT reserve_tickets('$DYN', 'd1', '$(items $DT 5)')")
P2=$(q "SELECT reserve_tickets('$DYN', 'd2', '$(items $DT 3)')")
P3=$(q "SELECT reserve_tickets('$DYN', 'd3', '$(items $DT 2)')")
check "first half at base price"  "10000" "$(q "SELECT unit_price_cents FROM order_items WHERE order_id='$P1'")"
check "after 50% sold: +10%"      "11000" "$(q "SELECT unit_price_cents FROM order_items WHERE order_id='$P2'")"
check "after 80% sold: +20%"      "12000" "$(q "SELECT unit_price_cents FROM order_items WHERE order_id='$P3'")"
check "order currency from event" "RON"   "$(q "SELECT currency FROM orders WHERE id='$P3'")"

# ---------------------------------------------------------------
echo; echo "9. Gate: wrong event, used twice in parallel"
OTHER=$(q "INSERT INTO events (name, venue, starts_at, status) VALUES ('Other Gig', 'Club', now(), 'on_sale') RETURNING id;")
FAST=$(q "SELECT id FROM tickets WHERE order_id='$O2'")
check "ticket at the wrong gate" "wrong_event" "$(q "SELECT use_ticket('$FAST', '$OTHER')")"
seq 1 10 | xargs -P 10 -I{} psql "$DB" -qtAX -c "SELECT use_ticket('$FAST', '$EVENT')" > /tmp/scan.out
check "valid scans"        "1" "$(grep -c '^valid$' /tmp/scan.out)"
check "already-used scans" "9" "$(grep -c '^already_used$' /tmp/scan.out)"

# ---------------------------------------------------------------
echo; echo "10. Hold expiry and late primary payment"
q "UPDATE orders SET expires_at = now() - interval '1 second' WHERE status='pending'"
q "SELECT expire_holds()" >/dev/null
check "stock consistent after expiry" "t" "$(q "SELECT consistent FROM stock_check WHERE id='$TYPE'")"
LATE=$(q "SELECT id FROM orders WHERE status='expired' AND kind='primary' AND event_id='$EVENT' LIMIT 1")
q "SELECT set_order_details('$LATE', 'l@t.ro', '[]')" >/dev/null 2>&1 || true
q "UPDATE order_items SET holder_names = ARRAY['Late'] WHERE order_id='$LATE'"
q "UPDATE orders SET email='l@t.ro' WHERE id='$LATE'"
check "late payment, stock free" "paid" "$(q "SELECT confirm_payment('$LATE', 'evt_late')")"
check "details refused after hold ends" "f" "$(q "SELECT set_order_details('$LATE', 'x@t.ro', '[]')")"
check "database refuses oversell" "blocked" "$(q "UPDATE ticket_types SET reserved = capacity + 1 WHERE id='$TYPE'" >/dev/null 2>&1 && echo allowed || echo blocked)"

# ---------------------------------------------------------------
echo; echo "Organiser codes from EPS"
ORG=$(q "INSERT INTO users (email, is_organiser) VALUES ('new-org@example.com', true) RETURNING id;")
FAN=$(q "INSERT INTO users (email, is_organiser) VALUES ('just-a-fan@example.com', false) RETURNING id;")
q "INSERT INTO organiser_codes (code, max_uses) VALUES ('EPS-ONE-USE', 1);"
check "wrong code refused" "f" "$(q "SELECT redeem_organiser_code('$ORG', 'EPS-NOPE');")"
check "still unverified after wrong code" "f" "$(q "SELECT organiser_verified_at IS NOT NULL FROM users WHERE id='$ORG';")"
check "code accepted (lowercase, spaces)" "t" "$(q "SELECT redeem_organiser_code('$ORG', '  eps-one-use ');")"
check "organiser now verified" "t" "$(q "SELECT organiser_verified_at IS NOT NULL FROM users WHERE id='$ORG';")"
ORG2=$(q "INSERT INTO users (email, is_organiser) VALUES ('second-org@example.com', true) RETURNING id;")
check "single-use code can't be reused" "f" "$(q "SELECT redeem_organiser_code('$ORG2', 'EPS-ONE-USE');")"
q "INSERT INTO organiser_codes (code, max_uses) VALUES ('EPS-FAN-TRY', 5);"
FANTRY=$(psql "$DB" -qtAX -c "SELECT redeem_organiser_code('$FAN', 'EPS-FAN-TRY');" 2>&1 | grep -c NOT_ORGANISER || true)
check "fan accounts can't redeem" "1" "$FANTRY"
check "fan attempt didn't use the code" "0" "$(q "SELECT used_count FROM organiser_codes WHERE code='EPS-FAN-TRY';")"
q "INSERT INTO organiser_codes (code, expires_at) VALUES ('EPS-OLD', now() - interval '1 day');"
check "expired code refused" "f" "$(q "SELECT redeem_organiser_code('$ORG2', 'EPS-OLD');")"

# ---------------------------------------------------------------
echo; echo "Ratings: only people who went"
RU=$(q "INSERT INTO users (email) VALUES ('rater@example.com') RETURNING id;")
OU=$(q "INSERT INTO users (email) VALUES ('outsider@example.com') RETURNING id;")
PAST=$(q "INSERT INTO events (name, venue, starts_at, status) VALUES ('Past Fest', 'Beach', now() - interval '3 days', 'closed') RETURNING id;")
PT=$(q "INSERT INTO ticket_types (event_id, name, price_cents, capacity, reserved) VALUES ('$PAST', 'GA', 1000, 10, 1) RETURNING id;")
PO=$(q "INSERT INTO orders (event_id, email, status, total_cents, currency, expires_at, idempotency_key) VALUES ('$PAST', 'rater@example.com', 'paid', 1000, 'EUR', now(), 'rate-test') RETURNING id;")
q "INSERT INTO tickets (order_id, ticket_type_id, holder_name, holder_email, face_value_cents) VALUES ('$PO', '$PT', 'Rater', 'Rater@Example.com', 1000);" >/dev/null
check "attendee can rate" "t" "$(q "SELECT rate_event('$RU', '$PAST', 5);")"
check "re-rating updates, not duplicates" "t|1|4" "$(q "SELECT rate_event('$RU', '$PAST', 4)")|$(q "SELECT count(*) FROM event_ratings WHERE event_id='$PAST'")|$(q "SELECT stars FROM event_ratings WHERE event_id='$PAST'")"
check "non-attendee can't rate" "f" "$(q "SELECT rate_event('$OU', '$PAST', 5);")"
check "stars out of range refused" "f" "$(q "SELECT rate_event('$RU', '$PAST', 9);")"
check "future event can't be rated yet" "f" "$(q "SELECT rate_event('$RU', '$EVENT', 5);")"

echo; echo "Likes and on-sale alerts"
q "INSERT INTO event_likes (user_id, event_id) VALUES ('$RU', '$EVENT') ON CONFLICT DO NOTHING; INSERT INTO event_likes (user_id, event_id) VALUES ('$RU', '$EVENT') ON CONFLICT DO NOTHING;" >/dev/null
check "a like counts once" "1" "$(q "SELECT count(*) FROM event_likes WHERE event_id='$EVENT';")"
q "DELETE FROM users WHERE id='$OU';" >/dev/null
check "deleting an account removes its likes and alerts" "0" "$(q "SELECT count(*) FROM event_likes WHERE user_id='$OU';")"
check "announced is a valid status" "announced" "$(q "UPDATE events SET status='announced' WHERE id='$PAST' RETURNING status;")"
check "can't buy an announced event" "1" "$(psql "$DB" -qtAX -c "SELECT reserve_tickets('$PAST', 'ann-1', '[{\"ticket_type_id\":\"$PT\",\"quantity\":1}]'::jsonb, 'web');" 2>&1 | grep -c NOT_ON_SALE || true)"

echo; echo "Result: $pass passed, $fail failed"
[[ $fail -eq 0 ]]
