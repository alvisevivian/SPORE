import {BASE,TARGETS,FEATURE_NAMES,drivers,noise,reading} from './sim.mjs';
import seeds from './assets/sensors.json';
import campusFile from './assets/campus.geojson?url';
import report from './assets/metrics.json';

const campus=await fetch(campusFile).then(response=>response.json());
const sites=Object.fromEntries(campus.features.map(({properties})=>[properties.site,properties.anchor]));
const profiles=['education','education','outdoor','sports','roadside','residential','green','indoor'];
let csv=['sensor_index','simulation_hour',...TARGETS,...FEATURE_NAMES.slice(-12)].join(',')+'\n';
for(const [index,sensor] of seeds.entries()) {
  const [x,z]=sites[sensor.site];
  const profile={x,z,context:profiles[index]};
  const scenario={...BASE,traffic:.7+noise(index,2)*.8,wind:.7+noise(index,4)*.6,occupancy:.65+noise(index,5)*.7};
  for(let t=0;t<report.datasetHours;t++) {
    const values=reading(t,profile,scenario);
    csv += [index,t,...TARGETS.map(key=>values[key]),...drivers(t,profile,scenario)].map(value=>+value.toFixed(5)).join(',')+'\n';
  }
}
postMessage(csv);
