-- Hide the load-test event again and free its stock.
BEGIN;
DELETE FROM order_items WHERE ticket_type_id = '99999999-9999-4999-8999-999999999901';
DELETE FROM orders WHERE event_id = '99999999-9999-4999-8999-999999999999';
UPDATE ticket_types SET reserved = 0 WHERE id = '99999999-9999-4999-8999-999999999901';
UPDATE events SET status = 'draft' WHERE id = '99999999-9999-4999-8999-999999999999';
COMMIT;
