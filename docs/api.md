# API and device contract

Start the local server with `python -m uvicorn backend.main:app --port 8000`. Swagger UI is at `/docs` and OpenAPI JSON is at `/openapi.json`.

| Method and route | Purpose |
| --- | --- |
| GET `/api/health` | Readiness indicator and model ID |
| GET `/api/sensors` | Eight initial virtual sensors and readings |
| GET `/api/sensors/{id}` | Single built-in sensor and current synthetic readings |
| GET `/api/sensors/{id}/history` | Synthetic fixed-sensor history, up to 744 hours |
| GET `/api/sensors/{id}/forecast` | Forecasts at all six trained horizons |
| POST `/api/simulations/sensors` | Recompute readings from up to 32 visitor-defined sensors |
| POST `/api/scenarios/simulate` | Return baseline, scenario readings and actual model forecasts for enabled sensors |
| POST `/api/forecast` | Model inference for a visitor-defined sensor and scenario |
| GET `/api/models` | Model metadata and targets |
| GET `/api/models/metrics` | Test scores, validation-interval coverage and feature weights |
| GET `/api/datasets/export` | Stream the hourly synthetic measurement CSV |

Inputs have bounded sensor count, map extent, scenario ranges and time spans. Forecast requests specify a sensor with `id`, `name`, `x`, `z`, `context` and `enabled`; the optional scenario follows the ranges published in OpenAPI. POST JSON bodies require Content-Length and are limited to 16 kB. Visitor configurations are evaluated in the request and do not mutate server state. The browser sends the virtual ID as the API name in inference requests, keeping custom display labels local. CORS permits the production GitHub Pages origin and loopback development. Set `SPORE_ORIGINS` to an explicit comma-delimited list when deploying to another origin.

## Local request examples

The snippets assume the optional API is running on port 8000. They operate on synthetic data and do not register or contact any physical device.

```bash
curl -fsS http://127.0.0.1:8000/api/health
curl -fsS http://127.0.0.1:8000/api/models
curl -fsS http://127.0.0.1:8000/api/sensors
```

To forecast a custom virtual roadside sensor for 6 and 24 hours:

```bash
curl -fsS http://127.0.0.1:8000/api/forecast \
  -H 'Content-Type: application/json' \
  --data-binary '{
    "sensor": {
      "id": "example-roadside",
      "name": "Example roadside",
      "x": 0,
      "z": 0,
      "context": "roadside",
      "enabled": true
    },
    "scenario": {"traffic": 1.5, "wind": 1.0},
    "horizons": [6, 24]
  }'
```

Each forecast result contains `horizon`, simulation hour `t`, UTC `timestamp`, `values` and `intervals`. The latter maps each target to lower and upper bounds. The dataset endpoint exports raw synthetic targets as CSV and does not include all trainer features; use the [training instructions](architecture.md#training-and-evaluation) to regenerate the complete training artifact.

### Input boundaries and failure modes

| Input | Accepted range |
| --- | --- |
| Sensor x / z (metres) | −565 to 560 / −320 to 278 |
| Session sensors | 1–32, unique IDs for sensor simulation |
| Simulation hour | −744 to 12000 |
| Forecast horizons | 1, 6, 12, 24, 48, 72 |
| Traffic / wind multipliers | 0–3 |
| Temperature offset | −12 to 12 |
| Humidity offset | −25 to 25 |
| Occupancy multiplier | 0–2 |

An unknown built-in sensor returns HTTP 404. Missing POST Content-Length returns 411; a request above 16,000 bytes returns 413. Invalid fields, out-of-range values and duplicate IDs on the sensor-simulation route return 422. Use the OpenAPI schema for the authoritative request shape and complete range list. Context must be one of `green`, `roadside`, `parking`, `education`, `sports`, `residential`, `indoor`, or `outdoor`.

For scenario comparisons, `POST /api/scenarios/simulate` accepts a sensor array and the optional scenario. It evaluates the baseline and changed conditions at the scenario's selected hour on the same simulated day; disabled sensors are omitted from this comparison.

## Physical device integration

A future authenticated ingestion service can accept a versioned measurement envelope. A server-side registry should associate one scoped device credential with each physical sensor ID and distinguish it from virtual devices. The ingest service must treat `observed_at` as UTC, check coordinates against the registered installation, validate measurement units and ranges, and deduplicate by device ID plus a measurement UUID. Rotate credentials independently and allow authenticated devices to submit only their own measurements.

```json
{
  "schema_version": 1,
  "measurement_id": "71cf9eb0-4bd0-40be-9f35-5dd25c917745",
  "sensor_id": "SPORE-PHYS-0001",
  "classification": "physical",
  "observed_at": "2027-01-15T09:00:00Z",
  "status": {"state": "online", "battery_pct": 86, "signal_pct": 90},
  "readings": {
    "pm25_ug_m3": 11.4,
    "pm10_ug_m3": 19.8,
    "no2_ug_m3": 19.2,
    "ozone_ug_m3": 41.0,
    "co2_ppm": 423,
    "temperature_c": 9.1,
    "humidity_pct": 79,
    "pressure_hpa": 1018.7
  }
}
```

This envelope is an example of a future protocol. The demo exposes only synthetic simulation routes and has no physical-device ingestion endpoint. Live calibration, device authentication, durable storage and use of actual observations are future integration work.
