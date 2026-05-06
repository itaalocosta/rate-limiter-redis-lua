import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    burst: {
      executor: 'shared-iterations',
      vus: 50,
      iterations: 200,
      maxDuration: '30s'
    }
  },
  thresholds: {
    'http_reqs{status:200}': ['count<=20'],
    'http_reqs{status:429}': ['count>=180']
  }
};

export default function () {
  const r = http.get('http://localhost:3000/api/test?user=loadtest-fixed');
  check(r, {
    'status 200 or 429': (r) => r.status === 200 || r.status === 429,
    'has rate-limit header': (r) =>
      r.headers['X-Ratelimit-Limit'] !== undefined ||
      r.headers['x-ratelimit-limit'] !== undefined
  });
}
