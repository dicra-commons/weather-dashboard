# DiCRA Weather

Weather page of DiCRA with India Meteorological Department (IMD) data for any place in India: the latest reading of the nearest automatic weather station, the IMD seven-day city forecast, the district rainfall forecast and warnings, and IMD nowcast alerts. The page is in English and the 22 languages of the Eighth Schedule.

Live at [dicra.nabard.org/weather](https://dicra.nabard.org/weather/).

<img src="docs/images/desktop.jpg" alt="Weather page on a desktop" width="100%" />

## Run it

You need Node.js 20 or later.

```bash
git clone https://github.com/dicra-commons/weather-dashboard.git
cd weather-dashboard/ui
npm install
npm run dev
```

Open http://localhost:3000. The development server takes readings, forecasts and place search from DiCRA's pre-production site, so no keys are needed.

Tests of the sync and the lookup, with no network and no AWS:

```bash
python3 -m unittest discover tests
```

## Fetch IMD data yourself

The sync needs an IMD API key, an IMD account and a fixed address that IMD has whitelisted for that key. Set `IMD_API_KEY`, `IMD_EMAIL` and `IMD_PASSWORD` in the environment, then from the whitelisted network:

```bash
pip install -r requirements.txt
python3 -m sync observations forecast alerts stations --dry-run
```

`--dry-run` prints what a run would write and writes nothing. To run it on AWS, set the parameters of `infra/weather-sync.yaml` to your own account and deploy it with CloudFormation.

## Architecture

![Architecture of DiCRA Weather](docs/architecture.svg)

| Part | Folder | What it does |
| --- | --- | --- |
| Page | `ui/` | React page, served from S3 through CloudFront |
| Lookup | `lookup/` | AWS Lambda behind CloudFront. For the place a visitor picks, it answers with the nearest station's reading, the nearest forecast city and the district's rainfall forecast and warnings |
| Sync | `sync/` | Scheduled ECS Fargate tasks. Readings every 15 minutes and forecasts every hour, from IMD and NDMA Sachet into a private S3 bucket |
| Infrastructure | `infra/` | CloudFormation stack for the sync, the bucket and the lookup, and a script that routes the lookup on a CloudFront distribution |

IMD's files stay in the private bucket. The page never downloads them and asks the lookup for one place at a time. Only the Sachet nowcast alerts, which are public already, sit next to the page as `data/alerts.json`.

`docker/` holds the sync image, `tests/` the unit tests and `docs/` the figures and screenshots. Words of the page are in `ui/i18n/locales/<code>.json`. The translations have not yet been reviewed by native speakers.

## Technology stack

| Area | Used |
| --- | --- |
| Page | TypeScript 5.8, React 19, Vite 6, Tailwind CSS |
| Maps | MapLibre GL JS 6, PMTiles, Protomaps basemaps, DiCRA's base map of India |
| Charts and icons | Recharts, Lucide |
| Sync and lookup | Python 3, boto3 |
| AWS | ECS on Fargate, EventBridge Scheduler, Lambda, S3, CloudFront, Secrets Manager, ECR, CloudFormation |
| Data | IMD API, NDMA Sachet nowcast alerts, DiCRA place search |

## Licence

The code is under the [MIT licence](LICENSE). Names, logos, fonts and third party data keep their own terms.
