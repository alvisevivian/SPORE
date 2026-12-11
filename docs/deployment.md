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
