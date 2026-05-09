import http from 'k6/http';
import { sleep, check } from 'k6';
import { SharedArray } from 'k6/data';
import { Rate, Trend } from 'k6/metrics';
import { textSummary } from 'https://jslib.k6.io/k6-summary/0.0.1/index.js';
import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';

const BASE_URL = 'https://fakestoreapi.com';

const errorRate = new Rate('error_rate');
const responseTimeTrend = new Trend('response_time_ms', true);

const products = new SharedArray('products', function () {
  return JSON.parse(open('./data/products.json'));
});

export const options = {
  stages: [
    { duration: '100s', target: 100 },
    { duration: '25m', target: 100 },
    { duration: '100s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<2000', 'p(99)<5000'],
    error_rate: ['rate<0.01'],
  },
};

export default function () {
  // Startup delay
  if (__ITER === 0) {
    const delay = Math.random() * 4 + 4; // [4, 8) segundos
    sleep(delay);
  }

  // Seleccion de prods
  const product = products[(__VU + __ITER) % products.length];

  const res = http.get(`${BASE_URL}/products/${product.id}`, {
    tags: { endpoint: 'get_product_by_id' },
    timeout: '10s',
  });

  const ok = check(res, {
    'status es 200': (r) => r.status === 200,
    'body contiene id': (r) => {
      try {
        return r.json('id') !== undefined;
      } catch (_) {
        return false;
      }
    },
    'body contiene title': (r) => {
      try {
        return typeof r.json('title') === 'string';
      } catch (_) {
        return false;
      }
    },
    'tiempo de respuesta < 2s': (r) => r.timings.duration < 2000,
  });

  errorRate.add(!ok);
  responseTimeTrend.add(res.timings.duration);
}

export function handleSummary(data) {
  return {
    // Reporte HTML
    'results/summary.html': htmlReport(data),
    // Reporte JSON
    'results/summary.json': JSON.stringify(data, null, 2),
    // Output en la consola
    stdout: textSummary(data, { indent: ' ', enableColors: true }),
  };
}
