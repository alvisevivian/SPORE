export const HORIZONS = [1, 6, 12, 24, 48, 72];
export const METRICS = {
  pm25: ['PM2.5', 'µg/m³'], pm10: ['PM10', 'µg/m³'], no2: ['NO₂', 'µg/m³'], ozone: ['Ozone', 'µg/m³'],
  co2: ['CO₂', 'ppm'], temp: ['Temperature', '°C'], humidity: ['Humidity', '%'],
  pressure: ['Pressure', 'hPa'], aqi: ['Demo AQI', 'index'],
};
export const TARGETS = Object.keys(METRICS).slice(0, -1);
export const CONTEXTS = {
  green: ['Green area', 0.28, 0.7, -1.5, 0],
  roadside: ['Roadside', 1.65, 1, 0.4, 0],
  parking: ['Parking area', 1.42, 0.9, 0.7, 0],
  education: ['Educational area', 0.8, 0.95, 0.1, 0],
  sports: ['Sports area', 0.55, 1.12, -0.5, 0],
  residential: ['Residential area', 0.6, 0.86, 0.2, 0],
  indoor: ['Indoor classroom', 0.34, 0.18, 2.2, 1],
  outdoor: ['General outdoor', 0.66, 1, 0, 0],
};
export const BASE = { traffic: 1, wind: 1, direction: 230, rain: 0, temperature: 0, humidity: 0, background: 1, occupancy: 1, time: 12 };
export const PRESETS = {
  'Normal School Day': {},
  'Morning Arrival': {time: 8, traffic: 1.55, occupancy: 0.75},
  'Afternoon Departure': {time: 16, traffic: 1.6, occupancy: 0.65},
  'Heavy Traffic': {traffic: 2.5, wind: 0.6, time: 8},
  'Rainy Day': {rain: 5, humidity: 15, temperature: -3},
  'Windy Day': {wind: 2.8, direction: 285},
  'High Pollution Event': {background: 2.5, wind: 0.3},
  'Empty Campus': {traffic: 0.25, occupancy: 0},
  'Custom Scenario': {},
};
export const ORIGIN_TIME = Date.UTC(2024, 0, 1);
export const PRESENT = 10428;
const TAU = Math.PI * 2;
const clip = (value, low, high) => Math.min(high, Math.max(low, value));
const sin = Math.sin;
const cos = Math.cos;
const peak = (hour, center, width) => Math.exp(-((hour - center) ** 2) / width);
const mod = (n, d) => ((n % d) + d) % d;
export const noise = (i, seed) => {
  let n = (Math.imul(i | 0, 374761393) + Math.imul(seed | 0, 668265263)) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
};
function drift(t, period, seed) {
  const block = Math.floor(t / period);
  let progress = mod(t, period) / period;
  progress *= progress * (3 - 2 * progress);
  return noise(block, seed) * (1 - progress) + noise(block + 1, seed) * progress;
}
export function conditions(t, scenario = BASE) {
  const hour = mod(t, 24);
  const day = Math.floor(t / 24);
  const working = mod(day, 7) < 5 ? 1 : 0.36;
  const season = cos(TAU * (day - 199) / 365.25);
  const sun = Math.max(0, cos(TAU * (hour - 14) / 24));
  const rain = Math.max(0, (drift(t, 30, 25) - 0.68) * 13 + scenario.rain);
  const wind = (1 + drift(t, 34, 32) * 3.8 + sun * 0.65) * scenario.wind;
  const turn = scenario.direction + (drift(t, 49, 16) - 0.5) * 75;
  const temperature = 14.5 + 9.5 * season + 4.4 * cos(TAU * (hour - 15) / 24) + (drift(t, 70, 5) - 0.5) * 8 - rain * 0.34 + scenario.temperature;
  const humidity = clip(74 - 9 * season - 10 * sun + (drift(t, 44, 9) - 0.5) * 34 + rain * 3 + scenario.humidity, 22, 99);
  const traffic = scenario.traffic * (0.18 + working * (1.1 * peak(hour, 8, 4) + 0.94 * peak(hour, 16, 5)));
  const occupancy = scenario.occupancy * working * (peak(hour, 11, 20) + peak(hour, 14, 14) * 0.35);
  const background = scenario.background * (7.5 + (1 - season) * 3.2 + drift(t, 84, 19) * 11);
  const pressure = 1015 + (drift(t, 90, 6) - 0.5) * 28 - rain * 1.6;
  return { hour, season, sun, rain, wind, turn, temperature, humidity, traffic, occupancy, background, pressure };
}
export function aqi(values) {
  const bands = [[0, 0], [10, 25], [20, 50], [35, 75], [50, 100], [75, 150], [125, 250], [250, 500]];
  const key = Math.max(values.pm25, values.pm10 / 1.8, values.no2 / 2.1, values.ozone / 3.5);
  for (let i = 1; i < bands.length; i++) {
    const [max, index] = bands[i];
    const [min, lower] = bands[i - 1];
    if (key <= max) return lower + (key - min) / (max - min) * (index - lower);
  }
  return 500;
}
export function drivers(t, sensor, scenario = BASE) {
  const weather = conditions(t, scenario);
  const [, roadside, exposure, heat, indoor] = CONTEXTS[sensor.context] ?? CONTEXTS.outdoor;
  const x = sensor.x ?? 0;
  const z = sensor.z ?? 0;
  const angle = weather.turn * Math.PI / 180;
  const local = 1 + 0.16 * sin(x / 88) + 0.11 * cos(z / 71);
  const facing = 1 + 0.2 * sin(angle + x / 149 - z / 213);
  const plume = roadside * weather.traffic * local * facing;
  const clean = 1 / (1 + 0.135 * weather.wind * exposure + 0.095 * weather.rain);
  const occupied = weather.occupancy * (indoor ? 1 : sensor.context === 'sports' ? 0.13 : 0.04);
  return [weather.background * clean, plume * clean, clean, weather.sun, weather.temperature, weather.humidity, weather.pressure, heat, indoor, occupied, plume, weather.season];
}
export function reading(t, sensor, scenario = BASE) {
  const current = drivers(t, sensor, scenario);
  const previous = drivers(t - 3, sensor, scenario);
  const [background, plume, clean, sun, temp, humidity, pressure, heat, indoor, occupied] = current;
  const key = Math.round((sensor.x ?? 0) * 13 + (sensor.z ?? 0) * 91);
  const jitter = (noise(t, key + 9551) - 0.5) * 1.7 + (drift(t, 17, key + 20) - 0.5) * 1.8;
  const pm25 = clip(0.7 * background + 0.3 * previous[0] + 8.6 * plume + 2.6 * previous[1] + jitter - indoor * 3, 1, 190);
  const values = {
    pm25, pm10: clip(pm25 * 1.46 + 2.5 + 3.7 * plume + jitter * 0.8, 2, 285),
    no2: clip(4.5 + background * 0.51 + 14 * plume + 4 * previous[1] + jitter * 1.1, 1, 250),
    ozone: clip(32 + 33 * sun + 12 * current[11] - 5 * plume - indoor * 10 + jitter * 2.5, 4, 230),
    co2: clip(416 + 6 * current[10] + 570 * occupied + 174 * previous[9] + jitter * (3 + 9 * indoor), 390, 3500),
    temp: clip(temp + heat + jitter * 0.37, -20, 50),
    humidity: clip(humidity - heat * 1.6 + jitter * 0.55, 18, 100),
    pressure: clip(pressure + jitter * 0.35, 960, 1055),
  };
  return {...values, aqi: aqi(values)};
}
export const FEATURE_NAMES = [...TARGETS.map(key => `Lag 0 ${key}`), ...TARGETS.map(key => `Lag 1 ${key}`), ...TARGETS.map(key => `Lag 24 ${key}`), ...['Expected', '3h prior'].flatMap(label => ['background particles', 'traffic × dispersion', 'dispersion', 'sunlight', 'temperature', 'humidity', 'pressure', 'location heat', 'indoor', 'occupancy', 'traffic exposure', 'season'].map(feature => `${label} ${feature}`))];
export function features(t, horizon, sensor, scenario = BASE, lags = [t, t - 1, t - 24].map(offset => reading(offset, sensor, scenario))) {
  return [...lags.flatMap(values => TARGETS.map(key => values[key])), ...drivers(t + horizon, sensor, scenario), ...drivers(t + horizon - 3, sensor, scenario)];
}
export function predict(model, t, horizon, sensor, scenario = BASE, lags) {
  const input = features(t, horizon, sensor, scenario, lags);
  const values = {};
  const intervals = {};
  for (const [index, item] of model.horizons[horizon].entries()) {
    const key = TARGETS[index];
    const [intercept, coefficients, band, lower, upper] = item;
    const value = coefficients.reduce((sum, weight, i) => sum + weight * input[i], intercept);
    values[key] = clip(value, lower, upper);
    intervals[key] = [clip(values[key] - band, lower, upper), clip(values[key] + band, lower, upper)];
  }
  values.aqi = aqi(values);
  intervals.aqi = [aqi(Object.fromEntries(TARGETS.map(key => [key, intervals[key][0]]))), aqi(Object.fromEntries(TARGETS.map(key => [key, intervals[key][1]])))];
  return { values, intervals };
}
export function history(t, sensor, hours = 24, scenario = BASE) {
  return Array.from({length: hours + 1}, (_, index) => {
    const time = t - hours + index;
    return {t: time, values: reading(time, sensor, scenario)};
  });
}
export function timestamp(t) { return new Date(ORIGIN_TIME + t * 3600000).toISOString(); }
