"""Fetch IMD and Sachet data, archive the raw responses and write the weather page's JSON files.

    python -m sync observations alerts     every 15 minutes: latest.json, history.json (the last 24 hours) and alerts.json
    python -m sync forecast stations       hourly from 05:55 to 23:55 IST: forecast.json and stations.json
    python -m sync rainfall warnings       IMD's five-day rainfall forecast and warnings for each district: rainfall.json, warnings.json
    python -m sync forecast --dry-run      fetch and build, print a summary, write nothing
    python -m sync --probe ENDPOINT ...    call IMD endpoints the sync does not use yet, log what each answers, write nothing

IMD's readings, forecasts and station register stay private: they go to current/ in the archive bucket, where
the lookup function (lookup/nearby.py) answers the page one station and one city at a time. Only alerts.json,
Sachet's public nowcasts, is published next to the page.

Environment: IMD_API_KEY, IMD_EMAIL, IMD_PASSWORD (from Secrets Manager), PUBLISH_TARGETS
(comma separated s3://bucket/prefix/ for alerts.json), ARCHIVE_BUCKET (private: raw responses, alert state, current/).
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import sys
import zlib
from datetime import datetime, timedelta, timezone

from sync import build
from sync.sources import IMDClient, fetch_sachet, log

SOURCES = {"observations": "aws_data", "forecast": "cityforecastloc", "alerts": "sachet", "stations": "aws_data_mapping",
           "rainfall": "state_district_rainfall_forecast", "warnings": "districtwarning"}
FILES = {"observations": "latest.json", "forecast": "forecast.json", "alerts": "alerts.json", "stations": "stations.json",
         "rainfall": "rainfall.json", "warnings": "warnings.json"}
CACHE_SECONDS = {"latest.json": 300, "history.json": 300, "alerts.json": 300, "forecast.json": 900, "stations.json": 3600,
                 "rainfall.json": 900, "warnings.json": 900}
ALERT_STATE_KEY = "state/alerts.json"
PUBLIC_FILES = {"alerts.json"}
CURRENT_PREFIX = "current/"
# IMD lists about 1,280 forecast cities. A shorter answer is a partial one: published, it would give a place the
# forecast of a city far away (with 300 cities Kochi gets Palakkad's, 104 km off), so the file of the last run is kept.
MIN_FORECAST_CITIES = 1000
# Both district lists hold about 750 districts. A far shorter one would take the rainfall view from most of India.
MIN_DISTRICTS = 600


def dumps(doc) -> bytes:
    return json.dumps(doc, separators=(",", ":")).encode()


def archive(s3, bucket: str, source: str, raw: bytes, now: datetime) -> None:
    s3.put_object(Bucket=bucket, Key=f"raw/{source}/{now:%Y/%m/%d/%H%M%S}Z.json.gz", Body=gzip.compress(raw),
                  ContentType="application/json", ContentEncoding="gzip")


def publish(s3, targets: list[str], name: str, doc: dict) -> None:
    body = dumps(doc)
    for target in targets:
        bucket, _, prefix = target.removeprefix("s3://").partition("/")
        s3.put_object(Bucket=bucket, Key=prefix + name, Body=body, ContentType="application/json",
                      CacheControl=f"public, max-age={CACHE_SECONDS[name]}")
    log("published", file=name, bytes=len(body), targets=len(targets))


def hourly_answers(s3, bucket: str, now: datetime):
    """Every archived /aws_data answer of the last 26 hours, one at a time (about 104 files of 55 KB). Each holds
    every station's latest reading, and IMD releases the reading taken on the hour anywhere from 11 to over 40
    minutes late (at 00:20 UTC on 2026-12-03 most stations still showed 23:30), so the series reads every run."""
    since = now - timedelta(hours=build.HISTORY_HOURS + 2)  # the series needs 25 hours, and a slow run starts late
    for day in (since.date() + timedelta(days=n) for n in range((now.date() - since.date()).days + 1)):
        prefix = f"raw/{SOURCES['observations']}/{day:%Y/%m/%d}/"
        # ponytail: one listing per day, fine while a day holds under 1000 runs (96 now)
        for item in s3.list_objects_v2(Bucket=bucket, Prefix=prefix).get("Contents", []):
            stamp = item["Key"].rsplit("/", 1)[-1][:6]  # HHMMSS of 112400Z.json.gz
            taken = datetime.strptime(f"{day} {stamp}", "%Y-%m-%d %H%M%S").replace(tzinfo=timezone.utc)
            if not since <= taken <= now:
                continue
            body = s3.get_object(Bucket=bucket, Key=item["Key"])["Body"].read()
            try:  # the archive keeps whatever IMD sent: one answer that is not JSON must not cost 26 hours of series
                answer = json.loads(gzip.decompress(body))
            except (ValueError, OSError, EOFError, zlib.error) as err:
                log("history_skipped", key=item["Key"], error=str(err)[:200])
                continue
            yield answer


def previous_alerts(s3, bucket: str) -> list:
    try:
        return json.loads(s3.get_object(Bucket=bucket, Key=ALERT_STATE_KEY)["Body"].read()).get("alerts", [])
    except s3.exceptions.NoSuchKey:
        return []


def make(product: str, raw: bytes, previous: list, now: datetime) -> tuple[dict, list]:
    """Build the product's document from its raw payload; returns (document, its item list)."""
    data = json.loads(raw)
    if product == "observations":
        doc = build.observations(data, now)
        return doc, doc["stations"]
    if product == "forecast":
        doc = build.forecast(data, now)
        return doc, doc["cities"]
    if product == "stations":
        doc = build.stations(data.get("data") if isinstance(data, dict) else data, now)
        return doc, doc["stations"]
    if product in ("rainfall", "warnings"):
        doc = getattr(build, product)(data, now)
        return doc, doc["districts"]
    doc = build.alerts(previous, data.get("nowcastDetails", []) if isinstance(data, dict) else [], now)
    return doc, doc["alerts"]


def probe(endpoints: list[str]) -> int:
    """Is this key allowed to call an endpoint? IMD enables its APIs one by one for a key, and answers only the
    whitelisted address, so the question can only be asked from here. Logs the start of each answer, or the refusal."""
    imd = IMDClient(os.environ["IMD_API_KEY"], os.environ["IMD_EMAIL"], os.environ["IMD_PASSWORD"])
    for endpoint in endpoints:
        try:
            if not re.fullmatch(r"[a-z0-9_]+", endpoint):
                raise ValueError("an endpoint is a name such as districtwarning")
            body = imd.get(endpoint)
            log("probe", endpoint=endpoint, bytes=len(body), sample=body[:2000].decode("utf-8", "replace"))
        except Exception as err:
            log("probe_failed", endpoint=endpoint, error=str(err)[:500])
    return 0


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if argv[:1] == ["--probe"]:  # ahead of the parser: the scheduled runs' arguments are read exactly as before
        return probe(argv[1:])
    parser = argparse.ArgumentParser(prog="python -m sync", description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("products", nargs="+", choices=tuple(SOURCES))
    parser.add_argument("--dry-run", action="store_true", help="fetch and build, print a summary, write nothing")
    args = parser.parse_args(argv)
    products = list(dict.fromkeys(args.products))

    targets = [t.strip() for t in os.environ.get("PUBLISH_TARGETS", "").split(",") if t.strip()]
    bucket = os.environ.get("ARCHIVE_BUCKET", "").strip()
    if not args.dry_run and not (targets and bucket):
        parser.error("PUBLISH_TARGETS and ARCHIVE_BUCKET must be set, or use --dry-run")
    s3 = None
    if not args.dry_run:
        import boto3
        s3 = boto3.client("s3")
    imd = None
    if set(products) - {"alerts"}:  # every product but Sachet's alerts is IMD's
        imd = IMDClient(os.environ["IMD_API_KEY"], os.environ["IMD_EMAIL"], os.environ["IMD_PASSWORD"])

    now = datetime.now(timezone.utc).replace(microsecond=0)
    failed = []
    for product in products:  # one product failing must not stop the others
        try:
            raw = fetch_sachet() if product == "alerts" else imd.get(SOURCES[product])
            if s3:
                archive(s3, bucket, SOURCES[product], raw, now)
            previous = previous_alerts(s3, bucket) if s3 and product == "alerts" else []
            doc, items = make(product, raw, previous, now)
            if not items and product != "alerts":
                raise ValueError(f"{SOURCES[product]} gave no usable rows, the published {FILES[product]} is kept")
            if product == "forecast" and len(items) < MIN_FORECAST_CITIES:
                raise ValueError(f"{SOURCES[product]} gave {len(items)} cities, under {MIN_FORECAST_CITIES}: "
                                 f"a partial answer, the published {FILES[product]} is kept")
            if product in ("rainfall", "warnings") and len(items) < MIN_DISTRICTS:
                raise ValueError(f"{SOURCES[product]} gave {len(items)} districts, under {MIN_DISTRICTS}: "
                                 f"a partial answer, the published {FILES[product]} is kept")
            if args.dry_run:
                log("dry_run", product=product, items=len(items), bytes=len(dumps(doc)), sample=items[0] if items else None)
                continue
            if product == "alerts":
                s3.put_object(Bucket=bucket, Key=ALERT_STATE_KEY, Body=dumps(doc), ContentType="application/json")
            name = FILES[product]
            publish(s3, targets if name in PUBLIC_FILES else [f"s3://{bucket}/{CURRENT_PREFIX}"], name, doc)
        except Exception as err:
            failed.append(product)
            log("failed", product=product, error=str(err)[:500])
    if s3 and "observations" in products and "observations" not in failed:
        try:  # the last 24 hours, after every other file is out: a failure here leaves the readings and alerts untouched
            doc = build.history(hourly_answers(s3, bucket, now), now)
            if not doc["stations"]:
                raise ValueError("the archive gave no hourly readings, the published history.json is kept")
            publish(s3, [f"s3://{bucket}/{CURRENT_PREFIX}"], "history.json", doc)
        except Exception as err:
            failed.append("history")
            log("failed", product="history", error=str(err)[:500])
    log("done", products=products, failed=failed)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
