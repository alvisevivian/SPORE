import {BASE, CONTEXTS, FEATURE_NAMES, HORIZONS, TARGETS, drivers, noise, reading} from '../sim.mjs';
import {readFileSync} from 'node:fs';
const sensors = JSON.parse(readFileSync(new URL('../assets/sensors.json', import.meta.url)));
const campusPath = new URL('../assets/campus.geojson', import.meta.url);
let sites = {};
try {
  sites = Object.fromEntries(JSON.parse(readFileSync(campusPath)).features
    .filter(feature => feature.properties.site && feature.properties.anchor)
    .map(feature => [feature.properties.site, feature.properties.anchor]));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const profiles = ['education','education','outdoor','sports','roadside','residential','green','indoor'];
let output = JSON.stringify({targets: TARGETS, featureNames: FEATURE_NAMES, horizons: HORIZONS}) + '\n';
for (const [index, sensor] of sensors.entries()) {
  const [x, z] = sites[sensor.site] ?? [index * 68 - 240, index * 23 - 85];
  const conditions = {...BASE, traffic: 0.7 + noise(index, 2) * 0.8, wind: 0.7 + noise(index, 4) * 0.6,
    occupancy: 0.65 + noise(index, 5) * 0.7};
  const item = {...sensor, x, z, context: profiles[index]};
  for (let time = -24; time < 10560; time++) {
    const values = reading(time, item, conditions);
    output += [index, time, ...TARGETS.map(key => values[key]), ...drivers(time, item, conditions)].map(value => +value.toFixed(7)).join(',') + '\n';
    if (output.length > 1000000) { process.stdout.write(output); output = ''; }
  }
}
process.stdout.write(output);
