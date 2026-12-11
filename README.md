# SPORE Predictive AI

**Sensor Platform Observing Real Environments** is an independent environmental intelligence demo of H-FARM Campus in Roncade, Italy. Explore the campus in 3D, place or move virtual sensors, play the timeline, change environmental conditions and compare model forecasts. All measurements, weather, device states and scenarios are synthetic.

## Run locally

Requires Node.js 22+ and Python 3.12.

```bash
npm ci
python -m pip install -r backend/requirements.txt
npm run build
```

Open two terminals in this directory.

```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

```bash
npm run preview
```

Open [the demo](http://localhost:4173/SPORE/) and [FastAPI Swagger](http://localhost:8000/docs). The demo also runs with browser inference when the API is unavailable. Use `npm run dev -- --host 127.0.0.1` for frontend development.

## Explore

- **Overview and Campus** show the campus map, eight initial sensor locations, layers, environmental history and model forecasts. The keyboard placement option accepts latitude and longitude.
- **Scenarios** compares custom traffic, wind, rain, temperature, humidity, background pollution, occupancy and time settings with a normal simulated school day.
- **Forecast** compares sensors across six horizons from 1 to 72 hours. **AI Lab** exposes actual holdout results, model comparison and data downloads.
- **Settings** changes map quality and theme. Use **Install app** or the browser’s installation command. On iOS, use Safari’s Share menu then **Add to Home Screen**. Visit the production app online once to cache its assets.

## Model results

The generator produced 84,480 hourly sensor rows across eight profiles and 440 days. A Python pipeline compared persistence, linear and ridge regression using chronological splits. The selected ridge model’s 24-hour PM2.5 test MAE was **0.546 µg/m³**. Persistence yielded **1.722 µg/m³**. The selected model achieved **RMSE 0.665 µg/m³** and **R² 0.963**. The results describe performance on the synthetic holdout. They do not establish forecasting skill for real campus measurements.

## Technical reference

| Topic | Reference |
| --- | --- |
| System architecture, simulation and ML | [Architecture and model](docs/architecture.md) |
| Geography, sources, licence and approximations | [Campus reconstruction](docs/campus.md) |
| FastAPI, future device integration and validation | [API and device contract](docs/api.md) |
| GitHub Pages, Render and verification commands | [Deployment and testing](docs/deployment.md) |
| Full calculated evaluation results | [Evaluation artifact](assets/metrics.json) |
