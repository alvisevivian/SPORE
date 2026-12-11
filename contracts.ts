export type ForecastEngine = 'Online backend' | 'Browser model' | 'Offline browser model';

interface HealthResponse {
  status: 'ok';
  model: string;
  synthetic: true;
}

export function acceptsBackend(value: unknown, modelId: string): value is HealthResponse {
  return typeof value === 'object' && value !== null &&
    'status' in value && value.status === 'ok' &&
    'model' in value && value.model === modelId &&
    'synthetic' in value && value.synthetic === true;
}

export function deploymentUrl(config: unknown): string | undefined {
  if(typeof config !== 'object' || config === null || !('url' in config) || typeof config.url !== 'string') return;
  try {
    const url = new URL(config.url);
    if(url.protocol === 'https:' && url.username === '' && url.password === '' && url.pathname === '/') return url.origin;
  } catch {
    return;
  }
}
