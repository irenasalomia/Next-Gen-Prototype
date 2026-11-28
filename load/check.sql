-- After a race test: prove nothing was oversold and the counter matches real orders.
SELECT capacity,
       reserved,
       (SELECT count(*) FROM orders WHERE event_id = '99999999-9999-4999-8999-999999999999') AS orders,
       consistent
  FROM stock_check
 WHERE id = '99999999-9999-4999-8999-999999999901';
