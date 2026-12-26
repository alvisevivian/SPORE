# Exploring SPORE in a classroom

The [live demo](https://alvisevivian.github.io/SPORE/) is a synthetic laboratory for practicing experimental reasoning. It does not expose real school measurements. The activities below require only a browser and the built-in virtual sensor network.

## 1. Compare traffic exposure

**Question:** How does changing the traffic multiplier affect simulated PM2.5 at different virtual locations?

1. Open Campus overview. Select a roadside-context outdoor sensor and another outdoor sensor away from the roadside.
2. In Scenarios, begin with Normal School Day and use a fixed hour; note both baseline readings.
3. Change only the traffic multiplier; keep wind, background pollution, time and other settings fixed.
4. Record the scenario and baseline values for both sensors. Calculate the difference and compare the two locations.

A plausible interpretation is that the simulator models context-dependent traffic exposure. Do not treat this difference as measured evidence about the real campus.

## 2. Compare occupancy effects

**Question:** Does the model respond differently to occupancy at an indoor and outdoor location?

Configure one virtual sensor with the indoor classroom context and another with an outdoor context. Compare CO₂ at the same simulated time while changing only occupancy. Use the displayed baseline and scenario values rather than changing the time of day between measurements. Explain why ventilation, room volume and sensor calibration would be needed to validate a similar real experiment.

## 3. Investigate forecast quality

In AI Lab, select PM2.5 and compare the persistence baseline with the selected model at 1, 24 and 72 hours. Record MAE, RMSE and interval coverage. Consult the [evaluation report](evaluation.md) to cross-check the full table. Explain why a model can perform well on the synthetic holdout yet fail when real weather forecasts and sensor errors differ from the generator.

## Example results sheet

| Virtual sensor | Parameter / unit | Simulation hour | Changed variable | Baseline | Scenario | Difference |
| --- | --- | --- | --- | ---: | ---: | ---: |
| | | | | | | |

For each experiment keep a record of the input settings, make a graph, state a limitation and propose one way to test a similar hypothesis using calibrated measurements. If you revisit the demo after changing browser settings, verify virtual sensor positions and contexts are the same before comparing results.
