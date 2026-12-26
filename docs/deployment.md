# Deployment and testing

## GitHub Pages

In the repository’s **Settings → Pages**, select **GitHub Actions** as the publishing source. The workflow at `.github/workflows/pages.yml` verifies the build and deploys an artifact scoped to `/SPORE/`. The GitHub Pages project destination is [alvisevivian.github.io/SPORE](https://alvisevivian.github.io/SPORE/). GitHub requires an administrator to enable Pages before the first deployment.

A committed workflow must have permission to publish to the `github-pages` environment. To attach the live API, add a repository Actions variable named `SPORE_API_URL` containing the verified HTTPS backend origin, then dispatch **Test and deploy SPORE**. Without this variable, the public build uses the trained browser model.

## Render backend

Use the repository [Render Blueprint import](https://dashboard.render.com/blueprints) with its root `render.yaml`. The blueprint uses a **free** Docker web service and `/api/health`. Verify plan availability and team billing before confirming service creation. The service listens on Render’s provided `PORT`. The public browser origin is allowed through CORS. Test the returned HTTPS origin’s `/api/health`, `/docs` and `/api/forecast` before setting `SPORE_API_URL`. When Render is starting up or unavailable, the frontend immediately uses browser inference and periodically probes for recovery.

Run the production container locally with:

```bash
docker build -t spore-predictive-ai .
docker run --rm -p 8000:8000 spore-predictive-ai
```

## Verification

```bash
npm ci
python -m pip install -r backend/requirements.txt httpx==0.28.1
npm run check
npm test
python -m unittest discover -s tests -p 'test_*.py'
npm run build
npx playwright install --with-deps chromium --only-shell
npm run test:browser
```

`SPORE_CHROMIUM` can select an installed Chromium binary. `SPORE_CAPTURE_DIR` saves browser screenshots. `SPORE_TEST_URL` points the suite at an existing HTTPS deployment instead of starting local servers. For PWA QA, inspect the manifest and verify the service worker controls the page, reload offline and run a scenario. Chromium’s installability audit is part of the browser suite. Native Add to Home Screen on an iPhone or iPad requires testing on a device with Safari.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| GitHub Pages opens a 404 | Confirm Pages uses GitHub Actions, the publish job completed and the project URL includes `/SPORE/`. Vite is built with that base path. |
| A blank or stale page after deploy | Inspect the Console/Network panel for missing assets. Compare the deployed version after reloading; if necessary, clear site data for this demo only. |
| App shows Browser model rather than Online backend | Check the configured HTTPS API origin, CORS and the JSON at `/api/health`. The backend must report `status: "ok"`, `synthetic: true` and the same model ID as the browser bundle. |
| Backend fails when custom sensors are sent | Check request validation and size in [the API guide](api.md); do not remove bounds or send actual sensor credentials to the demo. |
| Map displays the 2D view | Confirm WebGL support and hardware acceleration. Canvas fallback still supports the virtual network, so this is not by itself an inference failure. |
| PWA cannot load offline | First load the production build online and check whether its service worker controls the page. A first visit without cached assets is not an offline installation. |

### Release checklist

1. Build on Node 22 and run the documented checks and browser suite.
2. Confirm that the optional API and bundled model report compatible IDs; leave the API origin unset for a static-only release.
3. Check GitHub Actions' verification and publish jobs separately. A commit existing on main is not proof that the Pages deployment completed.
4. Open the public project URL and check the campus, forecast and AI Lab routes. In browser-only mode, verify predictions remain available with the optional API offline.

For changes limited to documentation, the existing workflow still runs on main pushes; no change to hosting settings is required.
