import csv
import io
import os
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, ConfigDict, Field

from .simulation import ASSETS, BASE, CONTEXTS, HORIZONS, MODEL, PRESENT, REPORT, SENSORS, TARGETS, default_history, forecast, noise, reading, timestamp, weather

app = FastAPI(title="SPORE Predictive AI", version="1.0.0", description="Synthetic environmental simulation and model inference for the H-FARM Campus demo.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=os.getenv("SPORE_ORIGINS", "https://alvisevivian.github.io").split(","),
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

Context = Literal["green", "roadside", "parking", "education", "sports", "residential", "indoor", "outdoor"]
Hour = Annotated[int, Field(ge=-744, le=12000)]
Horizons = Literal[1, 6, 12, 24, 48, 72]


class InputModel(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Sensor(InputModel):
    id: str = Field(min_length=1, max_length=50)
    name: str = Field(min_length=1, max_length=60)
    x: float = Field(ge=-565, le=560)
    z: float = Field(ge=-320, le=278)
    context: Context
    enabled: bool = True


class Scenario(InputModel):
    traffic: float = Field(1, ge=0, le=3)
    wind: float = Field(1, ge=0, le=3)
    direction: float = Field(230, ge=0, le=360)
    rain: float = Field(0, ge=0, le=10)
    temperature: float = Field(0, ge=-12, le=12)
    humidity: float = Field(0, ge=-25, le=25)
    background: float = Field(1, ge=0.25, le=3)
    occupancy: float = Field(1, ge=0, le=2)
    time: int = Field(12, ge=0, le=23)


class Session(InputModel):
    sensors: list[Sensor] = Field(min_length=1, max_length=32)
    t: Hour = PRESENT
    scenario: Scenario = Field(default_factory=Scenario)


class ForecastRequest(InputModel):
    sensor: Sensor
    t: Hour = PRESENT
    scenario: Scenario = Field(default_factory=Scenario)
    horizons: list[Horizons] = Field(default_factory=lambda: list(HORIZONS), min_length=1, max_length=6)


@app.middleware("http")
async def request_size(request: Request, call_next):
    if request.method == "POST":
        size = request.headers.get("content-length", "")
        if not size.isdecimal():
            return JSONResponse({"detail": "Content-Length required"}, status_code=411)
        if int(size) > 16000:
            return JSONResponse({"detail": "Request exceeds 16 kB"}, status_code=413)
    return await call_next(request)


def sensor_or_404(identifier):
    for sensor in SENSORS:
        if sensor["id"] == identifier:
            return sensor
    raise HTTPException(404, "Virtual sensor was not found")


def reading_response(t, sensor, scenario=BASE):
    lon, lat = campus_coordinates(sensor)
    return dict(sensor, longitude=lon, latitude=lat, timestamp=timestamp(t), values=reading(t,sensor,scenario))


def campus_coordinates(sensor):
    return round(12.43 + sensor["x"]/78016.2, 7), round(45.5654 - sensor["z"]/111142.6, 7)


@app.get("/api/health")
def health():
    return {"status": "ok", "model": MODEL["id"], "synthetic": True}


@app.get("/api/sensors")
def sensors(t: Hour = PRESENT):
    return [reading_response(t, item) for item in SENSORS]


@app.get("/api/sensors/{identifier}")
def sensor(identifier: str, t: Hour = PRESENT):
    return reading_response(t, sensor_or_404(identifier))


@app.get("/api/sensors/{identifier}/history")
def history(identifier: str, t: Hour = PRESENT, hours: Annotated[int, Query(ge=1, le=744)] = 24):
    sensor_or_404(identifier)
    return default_history(identifier, t, hours)


@app.get("/api/sensors/{identifier}/forecast")
def sensor_forecast(identifier: str, t: Hour = PRESENT):
    return forecast(t,sensor_or_404(identifier))


@app.post("/api/simulations/sensors")
def simulate_sensors(session: Session):
    if len({item.id for item in session.sensors}) != len(session.sensors):
        raise HTTPException(422, "Each sensor must have a unique ID")
    return [reading_response(session.t, item.model_dump(), session.scenario.model_dump()) for item in session.sensors]


@app.post("/api/scenarios/simulate")
def run_scenario(session: Session):
    scenario = session.scenario.model_dump()
    t = session.t - session.t % 24 + scenario["time"]
    return {"synthetic":True,"t":t,"weather":weather(t, scenario),"sensors":[
        {"id": item.id, "baseline": reading(t,item.model_dump()), "scenario": reading(t,item.model_dump(),scenario),
         "forecast": forecast(t,item.model_dump(),scenario)} for item in session.sensors if item.enabled
    ]}


@app.post("/api/forecast")
def forecast_post(payload: ForecastRequest):
    return forecast(payload.t,payload.sensor.model_dump(),payload.scenario.model_dump(),payload.horizons)


@app.get("/api/models")
def models():
    return {"id":MODEL["id"], "synthetic":True, "horizons":HORIZONS, "parameters":TARGETS, "trainingRows":REPORT["rows"]}


@app.get("/api/models/metrics")
def metrics():
    return REPORT


@app.get("/api/datasets/export")
def dataset():
    def rows():
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(["sensor_index","simulation_hour",*TARGETS])
        yield output.getvalue()
        positions = [item["site"] for item in SENSORS]
        from .simulation import anchors
        for index, context in enumerate(("education","education","outdoor","sports","roadside","residential","green","indoor")):
            x,z = anchors[positions[index]]
            item = {"context":context,"x":x,"z":z}
            scenario = dict(BASE, traffic=.7 + noise(index,2)*.8, wind=.7 + noise(index,4)*.6, occupancy=.65 + noise(index,5)*.7)
            for time in range(REPORT["datasetHours"]):
                values = reading(time,item,scenario)
                writer.writerow([index,time,*[round(values[key],5) for key in TARGETS]])
                if time % 256 == 255:
                    yield output.getvalue()
                    output.seek(0)
                    output.truncate(0)
        yield output.getvalue()
    return StreamingResponse(rows(),media_type="text/csv",headers={"Content-Disposition":"attachment; filename=spore-synthetic-training.csv"})
