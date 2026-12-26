<div align="center">

<img src="public/icons/icon-192.png" width="100" alt="SPORE application icon">

# SPORE

### Predictive Environmental Intelligence

**Sensor Platform Observing Real Environments**

A campus digital twin and interactive machine-learning laboratory for exploring how environmental conditions could change over time.

[**Launch the live demo ↗**](https://alvisevivian.github.io/SPORE/) · [Explore Campus](https://alvisevivian.github.io/SPORE/#overview) · [AI Lab](https://alvisevivian.github.io/SPORE/#lab)

![Demo](https://img.shields.io/badge/environment-simulated-2E7D62?style=flat-square)
![Node](https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square)
![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square)
![Three.js](https://img.shields.io/badge/Three.js-3D%20campus-222222?style=flat-square)
![FastAPI](https://img.shields.io/badge/FastAPI-optional%20backend-009688?style=flat-square)

**8 virtual sensor profiles · 84,480 hourly synthetic records · 6 forecast horizons · 8 environmental targets**

</div>

---

## See how campus air could change

SPORE Predictive AI is an independent educational demonstration set at H-FARM Campus in Roncade, Italy. Rather than displaying a fixed air-quality report, it lets visitors interact with a virtual sensor network, explore historical conditions, change environmental variables and compare the resulting machine-learning predictions.

This repository contains the predictive simulation and digital twin component of the larger SPORE project. It is not a live sensor dashboard. All measurements, weather, device states and scenarios are generated for the demonstration; no physical campus sensor data is used.

## Live demo gallery

<p align="center">
  <a href="https://alvisevivian.github.io/SPORE/#overview">
    <img src="docs/screenshots/overview.jpg" alt="SPORE campus overview showing the 3D campus, virtual sensor network and individual PM2.5 readings" width="100%">
  </a>
  <br>
  <sub><b>Campus overview</b> · Interactive 3D digital twin and virtual environmental sensors.</sub>
</p>

<table>
  <tr>
    <td width="50%" align="center">
      <a href="https://alvisevivian.github.io/SPORE/#forecast"><img src="docs/screenshots/forecast.jpg" alt="Environmental forecast with synthetic history, model predictions and uncertainty band" width="100%"></a>
      <sub><b>Environmental forecast</b> · Compare predicted conditions and uncertainty.</sub>
    </td>
    <td width="50%" align="center">
      <a href="https://alvisevivian.github.io/SPORE/#lab"><img src="docs/screenshots/lab.jpg" alt="AI Lab showing held-out model evaluation, actual versus predicted PM2.5 and feature importance" width="100%"></a>
      <sub><b>AI Lab</b> · Explore model performance and feature importance.</sub>
    </td>
  </tr>
</table>

<sub>Screenshots captured from the live public demo. All displayed environmental data are synthetic.</sub>

## Explore the platform

| Workspace | What you can do |
| :--- | :--- |
| [**Campus overview**](https://alvisevivian.github.io/SPORE/#overview) | Inspect the virtual network, environmental layers, simulation timeline and individual sensor trends. |
| [**Campus**](https://alvisevivian.github.io/SPORE/#campus) | Navigate the reconstructed campus, place and move virtual sensors, switch map views and compare spatial readings. |
| [**Forecast**](https://alvisevivian.github.io/SPORE/#forecast) | Compare sensors and forecasts at +1, +6, +12, +24, +48 and +72 hours, inspect validation intervals and export CSV. |
| [**Scenarios**](https://alvisevivian.github.io/SPORE/#scenarios) | Change traffic, wind speed and direction, rainfall, temperature, humidity, background pollution, occupancy and time of day. Compare with a normal simulated school day. |
| [**AI Lab**](https://alvisevivian.github.io/SPORE/#lab) | Compare held-out model performance, inspect actual versus predicted synthetic targets, understand feature weights and download evaluation data. |
| [**Settings**](https://alvisevivian.github.io/SPORE/#settings) | Adjust map quality, choose a theme and install the progressive web app. |

### Try an experiment

1. Open the **Campus overview** and select a virtual sensor, such as Diploma Programme or Student's Forest.
2. Select an environmental parameter (PM2.5, PM10, NO₂, ozone, CO₂, temperature, humidity, pressure or Demo AQI).
3. In **Scenarios**, choose the Heavy Traffic or Windy Day preset, or configure your own conditions.
4. Compare the scenario and baseline at the same simulated hour, then select **Forecast** to view the predicted trend.
5. In **AI Lab**, choose the same parameter and time horizon to see how the model performed on unseen synthetic data.

The simulator offers a repeatable environment for examining cause-and-effect hypotheses without claiming that the scenario predicts actual campus pollution. Follow the [classroom experiment guide](docs/experiments.md) for controlled comparisons of traffic, occupancy and forecast quality.

## How it works

```mermaid
flowchart LR
    A["Campus geometry<br/>and sensor profiles"] --> B["Synthetic environment<br/>simulator"]
    C["Weather, traffic<br/>and occupancy scenarios"] --> B
    B --> D["Historical features<br/>and forecast inputs"]
    D --> E["Python training pipeline"]
    E --> F["Exported model coefficients<br/>and holdout metrics"]
    F --> G["Browser inference"]
    F --> H["FastAPI inference"]
    G --> I["Interactive campus,<br/>forecasts and AI Lab"]
    H --> I
```

- **Digital twin:** original Three.js meshes reconstructed from geographic sources, with a Canvas-based 2D fallback if WebGL is unavailable. The map is a schematic reconstruction, not a survey-grade architectural model.
- **Simulation:** seeded hourly environmental signals incorporate daily and seasonal variation, weather, school traffic, occupancy and local sensor contexts. Moving or configuring a virtual sensor changes the simulated readings.
- **Training:** the Python pipeline fits direct regression models for each horizon and target. Model selection uses validation MAE, not the held-out test data.
- **Inference:** exported coefficients can run directly in the browser or through the optional stateless FastAPI service. The public demo supports browser inference when the API is unavailable.
- **Progressive web app:** local settings and virtual sensor configurations remain in the visitor's browser. The service worker precaches the app for subsequent offline use.

See [architecture and model](docs/architecture.md) for the full simulation assumptions and training method.

## Model evaluation

### Data and methodology

| Dataset characteristic | Value |
| :--- | :--- |
| Virtual sensor profiles | 8 |
| Timeline | 440 days of hourly observations |
| Total synthetic rows | 84,480 |
| Chronological partitions | 7,560 training / 1,488 validation / 1,512 test hours |
| Direct forecast horizons | 1, 6, 12, 24, 48, 72 hours |
| Candidates | Persistence baseline, linear regression, ridge regression |
| Selection criterion | Validation MAE, per target and horizon |
| Uncertainty | Empirical 90% interval calibrated from validation residuals |

Features include observations at the forecast origin and lags of 1 and 24 hours, as well as known synthetic scenario inputs. The target's future measurements are withheld, and samples whose target crosses a split boundary are excluded.

### Example: PM2.5, 24-hour forecast

| Model | MAE (µg/m³) ↓ | RMSE (µg/m³) ↓ | R² ↑ |
| :--- | ---: | ---: | ---: |
| Persistence | 1.722 | 2.236 | 0.583 |
| Linear regression | 0.546 | 0.666 | 0.963 |
| **Ridge regression (selected)** | **0.546** | **0.665** | **0.963** |

The selected ridge model achieved approximately **68% lower MAE than persistence** on 11,904 synthetic holdout forecasts. Observed coverage of the empirical 90% interval was approximately 90%.

These figures are reproducible outputs of the committed [evaluation artifact](assets/metrics.json), and can be explored in the live [AI Lab](https://alvisevivian.github.io/SPORE/#lab). They measure performance on the simulation generator, not accuracy on measured real-world air quality. The calibrated intervals do not establish clinical, regulatory or real-world confidence.

## Run locally

Requires **Node.js 22+** and **Python 3.12**.

```bash
git clone https://github.com/alvisevivian/SPORE.git
cd SPORE
npm ci
python -m pip install -r backend/requirements.txt
npm run build
```

Start the optional API in one terminal:

```bash
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

Start the web application in another terminal:

```bash
npm run preview
```

- Web app: [http://localhost:4173/SPORE/](http://localhost:4173/SPORE/)
- Interactive API documentation: [http://localhost:8000/docs](http://localhost:8000/docs)
- Frontend development: `npm run dev -- --host 127.0.0.1`

The web app can use its bundled browser model without the Python service.

### Train the models

```bash
python -m pip install -r ml/requirements.txt
OPENBLAS_NUM_THREADS=2 python ml/train.py
```

This regenerates trained artifacts from the synthetic dataset pipeline. The AI Lab allows visitors to export training data and forecast results without running the training process locally.

## Project structure

```text
SPORE/
├── app.js                 Dashboard, routing and state
├── campus-map.js          3D campus rendering and 2D fallback
├── sim.mjs                Browser simulator and model features
├── backend/               FastAPI simulation and inference
├── campus/                Geographic reconstruction pipeline
├── ml/                    Dataset export, training and evaluation
├── assets/                Campus data, coefficients and metrics
├── public/                App icons and public resources
├── scripts/               Build and PWA tooling
├── tests/                 Unit, backend and browser tests
└── docs/                  Architecture, mapping, API and deployment
```

## Verification and deployment

The repository includes a GitHub Actions workflow for static checks, unit and backend tests, the production build and Playwright browser tests before publishing to GitHub Pages.

```bash
npm run check
npm test
python -m unittest discover -s tests -p 'test_*.py'
npm run build
```

For the complete browser-testing setup, see [Deployment and testing](docs/deployment.md). The optional API has a Docker deployment configuration and a Render blueprint; hosting availability and URLs depend on the deployment configuration.

## Technical documentation

| Reference | Contents |
| :--- | :--- |
| [Architecture and model](docs/architecture.md) | Simulation, data generation, model selection, browser inference and uncertainty. |
| [Campus reconstruction](docs/campus.md) | Geographic sources, coordinate system, approximations and map attribution. |
| [API and device contract](docs/api.md) | Simulation endpoints, validated input limits and a proposed future physical-device protocol. |
| [Deployment and testing](docs/deployment.md) | GitHub Pages, optional Render backend and verification instructions. |
| [Evaluation report](docs/evaluation.md) | Selected models, holdout metrics and baseline comparison across all horizons. |
| [Classroom experiments](docs/experiments.md) | Three guided investigations using the virtual network and AI Lab. |
| [Evaluation artifact](assets/metrics.json) | Full calculated model results across targets and horizons. |

## Scope and next steps

The current demo is a controlled educational simulation. Future integration with the physical SPORE sensor network would require authenticated ingestion, calibrated devices, durable measurement storage and validation against real observations. The Demo AQI is a teaching index, not an official air-quality index. Heatmaps are qualitative interpolations; they do not model atmospheric transport or intervention safety.

Campus geometry is reconstructed using geographic and architectural references. OpenStreetMap data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), subject to the ODbL 1.0; see [campus reconstruction](docs/campus.md) for attribution and limits.

---

<div align="center">

**SPORE · Observe. Interpret. Improve.**

[Open the live experience](https://alvisevivian.github.io/SPORE/) · [Source & documentation](https://github.com/alvisevivian/SPORE)

</div>
