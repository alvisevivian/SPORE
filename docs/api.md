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
