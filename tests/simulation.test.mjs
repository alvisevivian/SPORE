import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BASE,HORIZONS,PRESENT,history,predict,reading} from '../sim.mjs';
const model=JSON.parse(readFileSync(new URL('../assets/model.json',import.meta.url)));
const evaluation=JSON.parse(readFileSync(new URL('../assets/metrics.json',import.meta.url)));
const campus=JSON.parse(readFileSync(new URL('../assets/campus.geojson',import.meta.url)));
const sensor={x:22,z:-11,context:'roadside'};
test('synthetic readings and histories are reproducible and finite',()=>{
  assert.deepEqual(history(PRESENT,sensor),history(PRESENT,sensor));
  for (const {values} of history(PRESENT,sensor,336)) {
    assert.ok(Object.values(values).every(Number.isFinite));
    assert.ok(values.pm10>values.pm25);
    assert.ok(values.humidity>=18&&values.humidity<=100);
  }
});
test('moving a sensor and changing its environment updates the profile',()=>{
  assert.notDeepEqual(reading(PRESENT,sensor),reading(PRESENT,{...sensor,x:128}));
  const arrival=PRESENT-4;
  assert.ok(reading(arrival,sensor,{...BASE,traffic:2.5}).pm25>reading(arrival,sensor).pm25);
  assert.ok(reading(arrival,sensor,{...BASE,rain:5}).pm25<reading(arrival,sensor).pm25);
  assert.ok(reading(PRESENT,{...sensor,context:'indoor'}).co2>reading(PRESENT,sensor).co2);
});
test('the exported model yields six finite forecasts and bounded intervals',()=>{
  for(const hours of HORIZONS) {
    const {values,intervals}=predict(model,PRESENT,hours,sensor);
    for(const [key,value] of Object.entries(values)) {
      assert.ok(Number.isFinite(value));
      assert.ok(intervals[key][0]<=value&&intervals[key][1]>=value);
    }
    const metric=evaluation.metrics[hours].pm25;
    assert.ok(metric.models[metric.selected].mae<metric.models.Persistence.mae);
  }
  assert.equal(evaluation.rows,84_480);
});
test('GIS sources and the required virtual sensor sites are recorded',()=>{
  const mapped=campus.features.filter(feature=>feature.properties.osmId);
  assert.ok(mapped.length>120);
  const sites=new Set(campus.features.map(feature=>feature.properties.site));
  for(const site of ['diploma','primary','myp','hill','welcome','boarding','forest','arena','university'])assert.ok(sites.has(site),site);
  assert.ok(campus.features.every(feature=>feature.properties.source));
});
