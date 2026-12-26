# Architecture and model

The Vite frontend renders original Three.js meshes from a bundled geographic database. The application stores each visitor’s network and display preferences in that browser. Canvas provides a functional 2D map if WebGL is unavailable. Landmarks, map positions, camera, heatmap and generated weather do not require external tiles or environmental services. FastAPI provides stateless simulation and inference. If the Python API is unavailable, the browser executes the same exported linear estimators on locally generated features.

| Component | Source |
| --- | --- |
| Dashboard, navigation and visitor state | `app.js` |
| Geographic database and rendering | `assets/campus.geojson`, `campus/reconstruct.py`, `campus-map.js` |
| Synthetic weather, sensor signals and model features | `sim.mjs`, `backend/simulation.py` |
| Dataset exporter, training and chronological evaluation | `ml/export.mjs`, `ml/train.py` |
| Trained coefficients and evaluation | `assets/model.json`, `assets/metrics.json` |
| Service worker | `scripts/pwa.mjs` generates a content-versioned precache |

## Synthetic signals

The simulation clock counts UTC hours from 1 January 2024. The fixed demo snapshot is 10 March 2025 at 12:00 UTC. The simulator combines annual and daily cycles, seeded multi-day drift, school-week occupancy, arrival and departure traffic, wind, rain and context-dependent effects. Wind and rain increase particle dispersion and reduce simulated particulate levels. Local position and context modulate traffic exposure and sensor variation, so moving a sensor changes readings. Indoor CO₂ responds to current and recent occupancy. Outdoor CO₂ has its own lower-amplitude simulated signal. Values are clipped to physically plausible teaching ranges. The app’s **Demo AQI** is a teaching index on a 0 to 500 scale. It scales the maximum of four particle and gas proxies using local breakpoints. It has no regulatory equivalence.

Heatmap values use inverse squared distance weighting. The denominator is floored at 100 m², and an opacity fade reduces visual confidence far from a virtual sensor. Disabled sensors and indoor sensors are excluded from outdoor layers. The heatmap is a qualitative baseline comparison and does not model atmospheric transport or intervention safety.

## Training and evaluation

`ml/export.mjs` produces 440 days × 24 hours × 8 profiles, or 84,480 hourly rows, with 24 preceding burn-in hours for valid lags. The profiles cover outdoor campus locations plus a classroom profile for indoor CO₂. Fit windows are hours 0–7559, validation 7560–9047 and test 9048–10559. Any record whose target crosses its window boundary is excluded. Models are trained jointly for each horizon and selected per target by validation MAE. Persistence uses the current target value. Linear and ridge regressions use scaled features. Coefficients and intercepts are converted back to original input units for portable inference.

Each horizon has an independent fitted model for PM2.5, PM10, NO₂, ozone, CO₂, temperature, humidity and pressure. Demo AQI is calculated from predicted pollutant levels. Features include sensor measurements from the forecast origin and lags of 1 and 24 hours, plus scenario drivers available at forecast time. Future weather is a synthetic scenario input the simulator can supply by construction. The pipeline does not use future sensor observations or their noise as inputs. Scores on this setup represent learning the synthetic generator and do not transfer to actual monitoring. Intermediate timeline positions interpolate adjacent model forecasts.

Validation residuals set a symmetric empirical 90% interval using absolute error quantiles. The holdout report includes measured coverage. AQI bands propagate the component ranges without a separate coverage claim. The Lab ranks standardized absolute coefficients. Correlation between features can affect coefficient ranks.

To retrain locally:

```bash
python -m pip install -r ml/requirements.txt
OPENBLAS_NUM_THREADS=2 python ml/train.py
```

The generated `assets/training.csv` is excluded from Git. The app’s Training CSV export regenerates the same rows and weather drivers in a Web Worker. FastAPI exports the synthetic measurements as CSV. Status, battery and signal are deterministic simulated metadata. Browser settings and local state never modify the baseline training file.

## Portable inference contract

For each forecast at origin `t` and horizon `h`, both inference implementations construct the same ordered 48-element feature vector:

| Block | Width | Source time |
| --- | ---: | --- |
| Current sensor targets | 8 | `t` |
| Recent sensor targets | 8 | `t - 1` |
| Daily sensor targets | 8 | `t - 24` |
| Expected scenario drivers | 12 | `t + h` |
| Earlier scenario drivers | 12 | `t + h - 3` |

Target order is PM2.5, PM10, NO₂, ozone, CO₂, temperature, humidity and pressure. Driver order is defined by `FEATURE_NAMES` in [sim.mjs](../sim.mjs). Both time and location are inputs to deterministic generation; the future scenario drivers are not future measured observations.

The trainer exports a tuple for each horizon and target in [model.json](../assets/model.json):

```text
[intercept, coefficients[48], interval_radius, lower_bound, upper_bound]
```

The runtime computes the dot product plus intercept, clips the result to the target bounds, and clips the lower and upper empirical interval endpoints separately. Demo AQI is derived from the eight-target result, not trained independently. A change to feature order, target order or the scaling transformation must be accompanied by updated model artifacts and browser/API parity tests.

### Chronological evaluation boundary

For each horizon, a target time must be strictly before the end of its train or validation window; the test origin starts at hour 9048. The 24-hour burn-in supplies lagged features for the first origin. The test sample count is therefore `8 × (1512 − h)` (11,904 at 24 hours). Standardization is fitted on training inputs only; LinearRegression and Ridge (alpha 24) are fitted there, and selection is by validation MAE per target. Persistence is a comparison baseline.

The browser and API use the same coefficient artifacts rather than serializing scikit-learn models. See [training](../ml/train.py) and [browser inference](../sim.mjs).
