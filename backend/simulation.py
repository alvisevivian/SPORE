import json
import math
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[1] / "assets"
PRESENT = 10428
HORIZONS = (1, 6, 12, 24, 48, 72)
TARGETS = ("pm25", "pm10", "no2", "ozone", "co2", "temp", "humidity", "pressure")
BASE = dict(traffic=1, wind=1, direction=230, rain=0, temperature=0, humidity=0, background=1, occupancy=1, time=12)
CONTEXTS = {
    "green": (.28, .7, -1.5, 0), "roadside": (1.65, 1, .4, 0), "parking": (1.42, .9, .7, 0),
    "education": (.8, .95, .1, 0), "sports": (.55, 1.12, -.5, 0), "residential": (.6, .86, .2, 0),
    "indoor": (.34, .18, 2.2, 1), "outdoor": (.66, 1, 0, 0),
}
ORIGIN = datetime(2024, 1, 1, tzinfo=timezone.utc)
campus = json.loads((ASSETS / "campus.geojson").read_text())
anchors = {p["site"]: p["anchor"] for f in campus["features"] if (p := f["properties"]).get("site")}
SENSORS = []
for item in json.loads((ASSETS / "sensors.json").read_text()):
    x, z = anchors[item["site"]]
    if item["site"] == "university":
        x, z = -37, 15
    SENSORS.append(dict(item, x=x + 9, z=z + 8, enabled=True))
MODEL = json.loads((ASSETS / "model.json").read_text())
REPORT = json.loads((ASSETS / "metrics.json").read_text())


def clip(value, lo, hi):
    return min(hi, max(lo, value))


def noise(index, seed):
    value = (index * 374761393 + seed * 668265263) & 0xFFFFFFFF
    value = ((value ^ (value >> 13)) * 1274126177) & 0xFFFFFFFF
    return (value ^ (value >> 16)) / 4294967295


def drift(t, period, seed):
    block, remainder = divmod(t, period)
    u = remainder / period
    u = u * u * (3 - 2 * u)
    return noise(block, seed) * (1 - u) + noise(block + 1, seed) * u


def peak(hour, center, width):
    return math.exp(-((hour - center) ** 2) / width)


def timestamp(t):
    return (ORIGIN + timedelta(hours=t)).isoformat().replace("+00:00", "Z")


def weather(t, scenario=BASE):
    day, hour = divmod(t, 24)
    working = 1 if day % 7 < 5 else .36
    season = math.cos(math.tau * (day - 199) / 365.25)
    sun = max(0, math.cos(math.tau * (hour - 14) / 24))
    rain = max(0, (drift(t, 30, 25) - .68) * 13 + scenario["rain"])
    wind = (1 + drift(t, 34, 32) * 3.8 + sun * .65) * scenario["wind"]
    turn = scenario["direction"] + (drift(t, 49, 16) - .5) * 75
    temperature = 14.5 + 9.5 * season + 4.4 * math.cos(math.tau * (hour - 15) / 24) + (drift(t, 70, 5) - .5) * 8 - rain * .34 + scenario["temperature"]
    humidity = clip(74 - 9 * season - 10 * sun + (drift(t, 44, 9) - .5) * 34 + rain * 3 + scenario["humidity"], 22, 99)
    traffic = scenario["traffic"] * (.18 + working * (1.1 * peak(hour, 8, 4) + .94 * peak(hour, 16, 5)))
    occupancy = scenario["occupancy"] * working * (peak(hour, 11, 20) + peak(hour, 14, 14) * .35)
    background = scenario["background"] * (7.5 + (1 - season) * 3.2 + drift(t, 84, 19) * 11)
    pressure = 1015 + (drift(t, 90, 6) - .5) * 28 - rain * 1.6
    return dict(hour=hour, season=season, sun=sun, rain=rain, wind=wind, turn=turn, temperature=temperature,
                humidity=humidity, traffic=traffic, occupancy=occupancy, background=background, pressure=pressure)


def drivers(t, sensor, scenario):
    w = weather(t, scenario)
    roadside, exposure, heat, indoor = CONTEXTS[sensor["context"]]
    x, z = sensor["x"], sensor["z"]
    local = 1 + .16 * math.sin(x / 88) + .11 * math.cos(z / 71)
    facing = 1 + .2 * math.sin(math.radians(w["turn"]) + x / 149 - z / 213)
    plume = roadside * w["traffic"] * local * facing
    clean = 1 / (1 + .135 * w["wind"] * exposure + .095 * w["rain"])
    occupied = w["occupancy"] * (1 if indoor else .13 if sensor["context"] == "sports" else .04)
    return (w["background"] * clean, plume * clean, clean, w["sun"], w["temperature"], w["humidity"],
            w["pressure"], heat, indoor, occupied, plume, w["season"])


def aqi(values):
    key = max(values["pm25"], values["pm10"] / 1.8, values["no2"] / 2.1, values["ozone"] / 3.5)
    bands = [(0, 0), (10, 25), (20, 50), (35, 75), (50, 100), (75, 150), (125, 250), (250, 500)]
    for (low, lo), (high, hi) in zip(bands, bands[1:]):
        if key <= high:
            return lo + (key - low) / (high - low) * (hi - lo)
    return 500


def reading(t, sensor, scenario=BASE):
    current = drivers(t, sensor, scenario)
    previous = drivers(t - 3, sensor, scenario)
    background, plume, _, sun, temp, humidity, pressure, heat, indoor, occupied, traffic, season = current
    seed = math.floor(sensor["x"] * 13 + sensor["z"] * 91 + .5)
    jitter = (noise(t, seed + 9551) - .5) * 1.7 + (drift(t, 17, seed + 20) - .5) * 1.8
    pm25 = clip(.7 * background + .3 * previous[0] + 8.6 * plume + 2.6 * previous[1] + jitter - indoor * 3, 1, 190)
    values = {
        "pm25": pm25,
        "pm10": clip(pm25 * 1.46 + 2.5 + 3.7 * plume + jitter * .8, 2, 285),
        "no2": clip(4.5 + background * .51 + 14 * plume + 4 * previous[1] + jitter * 1.1, 1, 250),
        "ozone": clip(32 + 33 * sun + 12 * season - 5 * plume - indoor * 10 + jitter * 2.5, 4, 230),
        "co2": clip(416 + 6 * traffic + 570 * occupied + 174 * previous[9] + jitter * (3 + 9 * indoor), 390, 3500),
        "temp": clip(temp + heat + jitter * .37, -20, 50),
        "humidity": clip(humidity - heat * 1.6 + jitter * .55, 18, 100),
        "pressure": clip(pressure + jitter * .35, 960, 1055),
    }
    return dict(values, aqi=aqi(values))


def forecast(t, sensor, scenario=BASE, horizons=HORIZONS):
    lags = [reading(t - offset, sensor, scenario) for offset in (0, 1, 24)]
    past = [lag[key] for lag in lags for key in TARGETS]
    result = []
    for horizon in horizons:
        features = [*past, *drivers(t + horizon, sensor, scenario), *drivers(t + horizon - 3, sensor, scenario)]
        values, intervals = {}, {}
        for key, (bias, weights, radius, lower, upper) in zip(TARGETS, MODEL["horizons"][str(horizon)]):
            value = clip(bias + sum(weight * feature for weight, feature in zip(weights, features)), lower, upper)
            values[key] = value
            intervals[key] = [clip(value - radius, lower, upper), clip(value + radius, lower, upper)]
        values["aqi"] = aqi(values)
        intervals["aqi"] = [aqi({key: value[index] for key, value in intervals.items()}) for index in range(2)]
        result.append(dict(horizon=horizon,t=t+horizon, timestamp=timestamp(t+horizon), values=values, intervals=intervals))
    return result


@lru_cache(maxsize=48)
def default_history(identifier, t, hours):
    sensor = next(item for item in SENSORS if item["id"] == identifier)
    return [{"t": time, "timestamp": timestamp(time), "values": reading(time, sensor)} for time in range(t-hours,t+1)]
