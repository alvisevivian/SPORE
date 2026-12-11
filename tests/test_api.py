import json
import subprocess
import unittest

from fastapi.testclient import TestClient

from backend.main import app
from backend.simulation import BASE, HORIZONS, MODEL, PRESENT, REPORT, SENSORS, forecast, reading

client = TestClient(app)


class ApiTest(unittest.TestCase):
    def test_health_and_openapi(self):
        self.assertEqual(client.get("/api/health").json()["model"], MODEL["id"])
        self.assertEqual(client.get("/docs").status_code, 200)
        self.assertIn("/api/forecast", client.get("/openapi.json").json()["paths"])

    def test_history_and_forecast(self):
        readings = client.get("/api/sensors").json()
        self.assertEqual(len(readings),8)
        self.assertAlmostEqual(readings[0]["values"]["pm25"],reading(PRESENT,SENSORS[0])["pm25"])
        history = client.get("/api/sensors/SPORE-01/history?hours=36").json()
        self.assertEqual(len(history),37)
        forecasts = client.get("/api/sensors/SPORE-01/forecast").json()
        self.assertEqual([item["horizon"] for item in forecasts],list(HORIZONS))
        self.assertEqual(client.get("/api/sensors/unavailable").status_code,404)

    def test_simulation_is_validated_and_stateless(self):
        payload = {"sensors":[{key: SENSORS[0][key] for key in ("id","name","x","z","context","enabled")}],"scenario":{"traffic":2.5,"time":8}}
        result = client.post("/api/scenarios/simulate",json=payload)
        self.assertEqual(result.status_code,200)
        values = result.json()["sensors"][0]
        self.assertGreater(values["scenario"]["pm25"],values["baseline"]["pm25"])
        payload["sensors"][0]["x"] = 1e5
        self.assertEqual(client.post("/api/scenarios/simulate",json=payload).status_code,422)
        self.assertEqual(len(client.get("/api/sensors").json()),8)
        self.assertEqual(client.post("/api/forecast",content=b"x"*16001).status_code,413)

    def test_forecast_matches_application_inference(self):
        sensor = dict(SENSORS[2], x=32.4, z=-13.6, context="indoor")
        scenario = dict(BASE, traffic=1.5, wind=.45, rain=1, occupancy=1.3)
        script = """
import {readFileSync} from 'node:fs';
import {predict, reading} from './sim.mjs';
const [sensor, scenario, t] = JSON.parse(readFileSync(0,'utf-8'));
const model = JSON.parse(readFileSync('assets/model.json','utf-8'));
console.log(JSON.stringify({reading:reading(t,sensor,scenario), forecast:predict(model,t,24,sensor,scenario)}));
"""
        run = subprocess.run(["node","--input-type=module","-e",script], input=json.dumps([sensor,scenario,PRESENT]), text=True, capture_output=True, check=True)
        js = json.loads(run.stdout)
        actual = reading(PRESENT,sensor,scenario)
        predicted = forecast(PRESENT,sensor,scenario,[24])[0]
        for key in actual:
            self.assertAlmostEqual(actual[key],js["reading"][key],places=9)
            self.assertAlmostEqual(predicted["values"][key],js["forecast"]["values"][key],places=8)
        self.assertEqual(client.get("/api/models/metrics").json(),REPORT)

    def test_cross_origin(self):
        ok = client.get("/api/health",headers={"Origin":"https://alvisevivian.github.io"})
        denied = client.get("/api/health",headers={"Origin":"https://example.net"})
        self.assertEqual(ok.headers["access-control-allow-origin"],"https://alvisevivian.github.io")
        self.assertNotIn("access-control-allow-origin",denied.headers)
