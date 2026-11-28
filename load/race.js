// k6 race test: many buyers try to grab 100 tickets at the same moment.
// Pass = exactly 100 reservations succeed, everyone else gets a clean "sold out" (409).
//
//   psql "$DATABASE_URL" -f load/setup.sql
//   k6 run -e BASE_URL=https://your-app.vercel.app -e SECRET=... load/race.js
//   psql "$DATABASE_URL" -f load/check.sql      # capacity 100, reserved 100, orders 100, consistent t
//   psql "$DATABASE_URL" -f load/teardown.sql
import http from "k6/http";
import { check } from "k6";
import { Counter } from "k6/metrics";

const BASE = __ENV.BASE_URL || "http://localhost:3000";
const BUYERS = Number(__ENV.BUYERS || 1000);

const reserved = new Counter("tickets_reserved");
const soldOut = new Counter("sold_out_replies");
const errors = new Counter("unexpected_replies");

// 201 and 409 are both correct answers; anything else is a failure.
http.setResponseCallback(http.expectedStatuses(201, 409));

export const options = {
  scenarios: {
    race: {
      executor: "shared-iterations",
      vus: Math.min(BUYERS, 500),
      iterations: BUYERS,
      maxDuration: "2m",
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    tickets_reserved: ["count==100"],
    unexpected_replies: ["count==0"],
  },
};

export default function () {
  const res = http.post(`${BASE}/api/loadtest/reserve`, null, {
    headers: { "x-load-test-secret": __ENV.SECRET },
  });
  if (res.status === 201) reserved.add(1);
  else if (res.status === 409) soldOut.add(1);
  else errors.add(1);
  check(res, { "201 reserved or 409 sold out": (r) => r.status === 201 || r.status === 409 });
}
