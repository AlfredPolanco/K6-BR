# K6-BR — Prueba de Performance: Fake Store API

Prueba de performance diseñada con [k6](https://k6.io/) sobre el servicio REST `GET https://fakestoreapi.com/products/{id}`, cubriendo los IDs del 1 al 19.

---

## Estructura del proyecto

```
K6-BR/
├── data/
│   ├── products.json   # Fuente de datos externa (IDs 1-19)
│   └── products.csv    # Misma fuente en formato CSV (referencia)
├── results/
│   ├── summary.html    # Reporte HTML generado tras la ejecución
│   └── summary.json    # Datos crudos JSON del reporte
├── test.js             # Script principal k6
└── README.md
```

---

## Requisitos

- [k6](https://k6.io/docs/getting-started/installation/) instalado localmente.

```bash
brew install k6
```

---

## Ejecución

```bash
k6 run test.js
```

Al finalizar, los reportes se generan automáticamente en `results/`:

| Archivo | Descripción |
|---|---|
| `results/summary.html` | Reporte visual interactivo |
| `results/summary.json` | Datos completos en JSON |

---

## Diseño del escenario

### Servicio bajo prueba

| Campo | Valor |
|---|---|
| Método | `GET` |
| URL | `https://fakestoreapi.com/products/{id}` |
| IDs válidos | 1 — 19 |

### Fases de carga

```
VUs
100 |          ___________________________
    |         /                           \
 50 |        /                             \
    |       /                               \
  0 |______/                                 \______
    0     100s       100s + 25min       +100s
         Ramp-up      Steady state      Ramp-down
```

| Fase | Duración | VUs |
|---|---|---|
| Ramp-up | 100 s | 0 → 100 (1 VU/s) |
| Steady state | 25 min | 100 (constante) |
| Ramp-down | 100 s | 100 → 0 (1 VU/s) |

**Duración total estimada:** ~27 minutos

### Startup delay

Cada usuario virtual realiza un `sleep` aleatorio entre **4 y 8 segundos** antes de su primera solicitud, simulando el comportamiento de usuarios reales que no se conectan simultáneamente.

### Selección de datos

Se utiliza `SharedArray` para cargar `data/products.json` una única vez en memoria compartida entre todos los VUs. La selección es **round-robin** (`(__VU + __ITER) % 19`) para garantizar cobertura homogénea de todos los IDs.

---

## Thresholds

| Métrica | Umbral | Descripción |
|---|---|---|
| `http_req_failed` | `< 1%` | Tasa de errores HTTP |
| `http_req_duration p(95)` | `< 2 000 ms` | El 95% de las requests bajo 2 s |
| `http_req_duration p(99)` | `< 5 000 ms` | El 99% de las requests bajo 5 s |
| `error_rate` | `< 1%` | Checks fallidos sobre total de requests |

---

## Métricas clave a analizar

| Métrica k6 | Qué mide |
|---|---|
| `http_req_duration` | Tiempo total de la request (p50, p90, p95, p99) |
| `http_req_failed` | Porcentaje de requests con error (status >= 400 o timeout) |
| `http_reqs` | Throughput — requests por segundo |
| `vus` | Usuarios virtuales activos en cada momento |
| `data_received` | Bytes recibidos |
| `response_time_ms` | Trend personalizado de tiempos de respuesta |
| `error_rate` | Rate personalizado de iteraciones con al menos un check fallido |

---

## Checks por iteración

Cada iteración valida:

1. `status es 200` — El servidor responde con HTTP 200 OK.
2. `body contiene id` — La respuesta incluye el campo `id`.
3. `body contiene title` — La respuesta incluye el campo `title`.
4. `tiempo de respuesta < 2s` — La duración de la request es menor a 2 000 ms.

---

## Análisis de resultados esperados

### Comportamiento bajo carga normal

- **p50 (mediana):** Se espera < 500 ms para un servicio público de baja complejidad.
- **p95:** Un valor aceptable es < 1 500 ms; si supera 2 000 ms indica saturación.
- **Throughput:** Con 100 VUs y un tiempo de respuesta promedio de 500 ms, el throughput esperado es ~200 req/s.

### Posibles cuellos de botella

| Síntoma | Causa probable | Indicador |
|---|---|---|
| p95 sube durante steady state | Degradación bajo carga sostenida | `http_req_duration` en tendencia ascendente |
| `http_req_failed` > 1% | Rate limiting o caídas del servicio | Errores 429 / 5xx |
| Throughput decrece con VUs altos | Saturación del servidor | `http_reqs` se aplana mientras VUs siguen subiendo |
| Tiempos muy variables (p99 >> p95) | Contención de recursos | Alta desviación estándar en `http_req_duration` |

---

## Recomendaciones de mejora

1. **Caché de respuestas:** Las respuestas de productos raramente cambian. Implementar HTTP caching (`Cache-Control`, CDN) reduciría la carga en el servidor de origen.
2. **Rate limiting en cliente:** Si el servicio impone límites, agregar un `sleep` entre iteraciones reduce la presión y los errores 429.
3. **Retry con backoff exponencial:** Para solicitudes fallidas, implementar reintentos con espera progresiva mejora la resiliencia.
4. **Monitoreo de latencia por ID:** Analizar si algunos IDs responden más lento puede indicar disparidades en el tamaño de los datos.
5. **Prueba de pico (spike test):** Evaluar cómo responde el servicio ante incrementos abruptos de carga, más allá del ramp-up gradual.

---

## Decisiones técnicas

| Decisión | Justificación |
|---|---|
| **k6** como herramienta | Scripting en JavaScript, métricas built-in robustas, salida a múltiples formatos, open source |
| **SharedArray** para datos | Carga el JSON una sola vez en memoria compartida; evita duplicación por VU |
| **Round-robin** de IDs | Garantiza cobertura uniforme de todos los IDs sin sesgo |
| **Startup delay en `__ITER === 0`** | Simula que los usuarios no arrancan simultáneamente; reduce el spike artificial al inicio |
| **Reporte HTML + JSON** | HTML para presentación visual, JSON para análisis programático posterior |
