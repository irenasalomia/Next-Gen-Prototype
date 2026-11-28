// k6 spike test: an on-sale opens and visitors flood the event page.
// Pass = 95% of pages answer in under 500 ms and fewer than 1% fail.
//
//   k6 run -e BASE_URL=https://your-app.vercel.app load/spike.js
//
// Free hosting tiers have limits; keep PEAK modest there (default 300 users).
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://localhost:3000";
const EVENT = __ENV.EVENT_ID || "11111111-1111-4111-8111-111111111111";
const PEAK = Number(__ENV.PEAK || 300);

export const options = {
  scenarios: {
    onsale: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "10s", target: PEAK }, // doors open
        { duration: "1m", target: PEAK },  // hold the rush
        { duration: "10s", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_duration: ["p(95)<500"],
    http_req_failed: ["rate<0.01"],
  },
};

export default function () {
  const res = http.get(`${BASE}/events/${EVENT}`);
  check(res, { "page loaded": (r) => r.status === 200 });
  sleep(1 + Math.random() * 2); // people read before clicking
}
