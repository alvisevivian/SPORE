import csv
import json
import subprocess
from pathlib import Path

import numpy as np
from sklearn.linear_model import LinearRegression, Ridge
from sklearn.metrics import mean_absolute_error, r2_score, root_mean_squared_error
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[1]
CUTS = (7560, 9048, 10560)
BOUNDS = [(1, 190), (2, 285), (1, 250), (4, 230), (390, 3500), (-20, 50), (18, 100), (960, 1055)]


def score(actual, forecast):
    return {
        "mae": round(float(mean_absolute_error(actual, forecast)), 5),
        "rmse": round(float(root_mean_squared_error(actual, forecast)), 5),
        "r2": round(float(r2_score(actual, forecast)), 5),
    }


def exercise():
    with subprocess.Popen(["node", str(ROOT / "ml/export.mjs")], stdout=subprocess.PIPE, text=True) as stream:
        metadata = json.loads(stream.stdout.readline())
        raw = np.loadtxt(stream.stdout, delimiter=",")
        if stream.wait() != 0:
            raise RuntimeError("The synthetic data generator did not finish")
    sensors = raw.reshape(8, -1, raw.shape[1])
    targets = metadata["targets"]
    model = {"id": "spore-direct-v1", "horizons": {}}
    report = {
        "rows": int(sensors.shape[0] * (sensors.shape[1] - 24)),
        "trainingHours": CUTS[0],
        "datasetHours": CUTS[-1],
        "timeSplits": list(CUTS),
        "metrics": {},
        "importance": {},
        "samples": [],
        "validationInterval": 0.9,
    }
    for horizon in metadata["horizons"]:
        times = np.arange(0, CUTS[-1] - horizon)
        idx = times + 24
        lags = [sensors[:, idx - offset, 2:10] for offset in (0, 1, 24)]
        forecast_drivers = [sensors[:, idx + horizon - offset, 10:] for offset in (0, 3)]
        inputs = np.concatenate(lags + forecast_drivers, axis=2)
        actual = sensors[:, idx + horizon, 2:10]
        train = times + horizon < CUTS[0]
        validate = (times >= CUTS[0]) & (times + horizon < CUTS[1])
        test = times >= CUTS[1]
        x_train, x_val, x_test = (inputs[:, subset].reshape(-1, inputs.shape[-1]) for subset in (train, validate, test))
        y_train, y_val, y_test = (actual[:, subset].reshape(-1, len(targets)) for subset in (train, validate, test))
        scaler = StandardScaler().fit(x_train)
        candidates = {"Linear regression": LinearRegression(), "Ridge regression": Ridge(alpha=24)}
        predictions = {}
        weights = {}
        for name, candidate in candidates.items():
            candidate.fit(scaler.transform(x_train), y_train)
            weights[name] = (candidate.intercept_, candidate.coef_ / scaler.scale_, candidate.coef_)
            predictions[name] = (candidate.predict(scaler.transform(x_val)), candidate.predict(scaler.transform(x_test)))
        model["horizons"][horizon] = []
        report["metrics"][horizon] = {}
        for column, target in enumerate(targets):
            lower, upper = BOUNDS[column]
            scored = {
                name: (np.clip(val[:, column], lower, upper), np.clip(evaluation[:, column], lower, upper))
                for name, (val, evaluation) in predictions.items()
            }
            winner = min(scored, key=lambda name: mean_absolute_error(y_val[:, column], scored[name][0]))
            val, evaluation = scored[winner]
            errors = np.abs(y_val[:, column] - val)
            radius = float(np.quantile(errors, 0.9, method="higher"))
            intercept, coefficient, scaled_coefficient = weights[winner]
            coefficient = coefficient[column]
            bias = float(intercept[column] - np.dot(coefficient, scaler.mean_))
            model["horizons"][horizon].append([bias, coefficient.tolist(), radius, lower, upper])
            report["metrics"][horizon][target] = {
                "selected": winner, "testSamples": len(y_test),
                "intervalCoverage": round(float(np.mean(np.abs(y_test[:, column] - evaluation) <= radius)), 5),
                "models": {"Persistence": score(y_test[:, column], x_test[:, column]),
                           **{name: score(y_test[:, column], result[1]) for name, result in scored.items()}},
            }
            if horizon == 24:
                ordering = np.argsort(np.abs(scaled_coefficient[column]))[-7:][::-1]
                report["importance"][target] = [
                    [metadata["featureNames"][i], round(float(abs(scaled_coefficient[column, i])), 4)] for i in ordering
                ]
            if target == "pm25" and horizon == 24:
                report["samples"] = [
                    {"actual": round(float(expected), 2), "predicted": round(float(predicted), 2)}
                    for expected, predicted in zip(y_test[::127, column], evaluation[::127])
                ]
    return raw[raw[:, 1] >= 0], metadata, model, report


def main():
    dataset, metadata, model, report = exercise()
    (ROOT / "assets/model.json").write_text(json.dumps(model, separators=(",", ":")) + "\n")
    (ROOT / "assets/metrics.json").write_text(json.dumps(report, separators=(",", ":")) + "\n")
    with (ROOT / "assets/training.csv").open("w", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(["sensor_index", "simulation_hour", *metadata["targets"], *metadata["featureNames"][-12:]])
        writer.writerows(np.round(dataset, 5))
    for horizon, metrics in report["metrics"].items():
        item = metrics["pm25"]
        print(f'{horizon:2}h PM2.5 {item["selected"]}: {item["models"][item["selected"]]} persistence {item["models"]["Persistence"]["mae"]}')


if __name__ == "__main__":
    main()
