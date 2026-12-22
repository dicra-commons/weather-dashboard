"""Pure transforms from raw IMD and Sachet payloads to the JSON files the weather page reads."""
from __future__ import annotations

import math
import re
from datetime import date, datetime, timedelta, timezone

IST = timezone(timedelta(hours=5, minutes=30))
FORECAST_DAYS = 7
# Forecasts that /cityforecastloc sends without coordinates (IMD hill and plantation areas), placed at the
# IMD station or forecast city of the same place (aws_data_mapping, cityforecast_mapping, 2026-12-01), or at
# the place on OpenStreetMap where IMD has no station there. IMD's own coordinates win when it sends them.
KNOWN_PLACES = {
    "30001": (27.5667, 91.8667),  # Tawang: IMD station TAWANG
    "90081": (13.34, 75.8),  # Chikkamagaluru: IMD station CHIKMAGALUR
    "90082": (12.42, 75.73),  # Kodagu: IMD station MADIKERI
    "90083": (9.573, 76.991),  # Travancore: IMD station PEERMADE, Central Travancore planting district
    "90084": (10.5349, 76.6933),  # Nilliampathy: Nelliyampathy, OpenStreetMap
    "90085": (11.4, 76.6833),  # Nilgiris: IMD forecast city Ooty
    "90086": (11.75, 78.16),  # Shevaroy: IMD forecast city Yercaud
    "90087": (10.328, 76.9557),  # Anaamalais: Valparai, OpenStreetMap
    "90088": (17.895, 82.3417),  # Alluri Sitharamaraju: IMD agromet unit CHINTAPALLI_AMFU
}


def iso(moment: datetime | None) -> str | None:
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") if moment else None


def num(value) -> float | None:
    """IMD sends numbers as text, int or float, and gaps as null, NA, NULL or NIL."""
    if value is None or isinstance(value, bool):
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        # Stray characters around an otherwise clean number, as in IMD's "?23.8349908".
        match = re.fullmatch(r"[^\d.+-]*([+-]?\d+(?:\.\d+)?)[^\d]*", str(value).strip())
        if not match:
            return None
        number = float(match.group(1))
    return number if math.isfinite(number) else None


def text(value) -> str | None:
    cleaned = " ".join(str(value if value is not None else "").split())
    return None if cleaned.upper() in {"", "NA", "NULL", "NIL", "NONE"} else cleaned


def label(value) -> str | None:
    """IMD names use underscores for spaces: ANDHRA_PRADESH becomes ANDHRA PRADESH."""
    return text(str(value if value is not None else "").replace("_", " "))


def position(lat_value, lon_value) -> tuple[float, float] | None:
    """(lat, lon) when both parse and fall inside India's extent; catches swapped pairs and 0,0."""
    lat, lon = num(lat_value), num(lon_value)
    if lat is None or lon is None or not (5 <= lat <= 40 and 65 <= lon <= 100):
        return None
    return lat, lon


def utc_time(day, clock) -> datetime | None:
    """aws_data DATE and TIME are UTC (checked against the clock on 2026-12-01)."""
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return datetime.strptime(f"{day} {clock}", fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def observations(records, now: datetime) -> dict:
    """Latest reading per station from /aws_data, every state. Rows without ID, position or valid time are dropped."""
    stations: dict[str, dict] = {}
    for row in records if isinstance(records, list) else []:
        when = utc_time(row.get("DATE"), row.get("TIME"))
        spot = position(row.get("Latitude"), row.get("Longitude"))
        station_id = text(row.get("ID"))
        if not station_id or not spot or when is None or when > now + timedelta(hours=1):
            continue
        if station_id in stations and stations[station_id]["time"] >= iso(when):
            continue
        stations[station_id] = {
            "id": station_id,
            "name": label(row.get("STATION")),
            "district": label(row.get("DISTRICT")),
            "state": label(row.get("STATE")),
            "lat": spot[0],
            "lon": spot[1],
            "time": iso(when),
            "temp": num(row.get("CURR_TEMP")),
            "temp_min": num(row.get("MIN_TEMP")),
            "temp_max": num(row.get("MAX_TEMP")),
            "feels_like": num(row.get("Feel Like")),
            "rh": num(row.get("RH")),
            "wind_kmh": num(row.get("WIND_SPEED")),
            "wind_max_kmh": num(row.get("WIND_MAX")),
            "wind_dir": num(row.get("WIND_DIRECTION")),
            "mslp": num(row.get("MSLP")),
            "rain_mm": num(row.get("RAINFALL")),
            "condition": text(row.get("WEATHER_MESSAGE")),
        }
    return {"generated_at": iso(now), "stations": sorted(stations.values(), key=lambda s: s["id"])}


def stations(records, now: datetime) -> dict:
    """IMD's full station register from /aws_data_mapping: AWS, AGRO and ARG, reporting or not.
    Stations whose registered position is unusable (0,0 for a few old and lab entries) keep null coordinates."""
    registry: dict[str, dict] = {}
    for row in records if isinstance(records, list) else []:
        station_id = text(row.get("ID"))
        spot = position(row.get("Latitude"), row.get("Longitude"))
        if not station_id or station_id in registry:
            continue
        registry[station_id] = {
            "id": station_id,
            "name": label(row.get("STATION")),
            "type": text(row.get("STATION_TYPE")),
            "district": label(row.get("DISTRICT")),
            "state": label(row.get("STATE")),
            "lat": spot[0] if spot else None,
            "lon": spot[1] if spot else None,
        }
    return {"generated_at": iso(now), "stations": sorted(registry.values(), key=lambda s: s["id"])}


def forecast(records, now: datetime) -> dict:
    """Seven-day city forecasts from /cityforecastloc, which carries each city's coordinates."""
    cities: dict[str, dict] = {}
    for row in records if isinstance(records, list) else []:
        code = text(row.get("Station_Code"))
        spot = position(row.get("Latitude"), row.get("Longitude")) or KNOWN_PLACES.get(code or "")
        try:
            issued = date.fromisoformat(str(row.get("Date"))[:10])
        except ValueError:
            continue
        if not code or not spot or code in cities:
            continue
        days = []
        for n in range(1, FORECAST_DAYS + 1):
            prefix = "Todays_Forecast" if n == 1 else f"Day_{n}"
            day = {
                "date": (issued + timedelta(days=n - 1)).isoformat(),
                "max": num(row.get(f"{prefix}_Max_Temp")),
                "min": num(row.get(f"{prefix}_Min_temp")),
                "text": text(row.get("Todays_Forecast" if n == 1 else f"Day_{n}_Forecast")),
            }
            if day["max"] is not None or day["min"] is not None or day["text"]:
                days.append(day)
        if days:
            cities[code] = {"code": code, "name": text(row.get("Station_Name")), "lat": spot[0], "lon": spot[1],
                            "issued": issued.isoformat(), "days": days}
    return {"generated_at": iso(now), "cities": list(cities.values())}


DISTRICT_DAYS = 5
# What a code in /districtwarning stands for, in IMD's words (API reference no. 6). Code 1 is "No Warning".
WARNINGS = {2: "Heavy Rain", 3: "Heavy Snow", 4: "Thunderstorm & Lightning, Squall etc", 5: "Hailstorm", 6: "Dust Storm",
            7: "Dust Raising Winds", 8: "Strong Surface Winds", 9: "Heat Wave", 10: "Hot Day", 11: "Warm Night",
            12: "Cold Wave", 13: "Cold Day", 14: "Ground Frost", 15: "Fog", 16: "Very Heavy Rain", 17: "Extremely Heavy Rain"}
WARNING_COLORS = {1: "red", 2: "orange", 3: "yellow", 4: "green"}


def district_rows(records, issued_field: str):
    """Each district once, with its id, name and the date its five days count from."""
    seen = set()
    for row in records if isinstance(records, list) else []:
        key, name = text(row.get("Obj_id")), text(row.get("District"))
        try:
            issued = date.fromisoformat(str(row.get(issued_field))[:10])
        except ValueError:
            continue
        if key and name and key not in seen:
            seen.add(key)
            yield row, key, name, issued


def rainfall(records, now: datetime) -> dict:
    """Rainfall forecast for each district from /state_district_rainfall_forecast: for five days, how widely IMD
    expects rain over the district ("Dry", "Isolated", "Scattered", ...) and the share of its stations that stands
    for. IMD writes the share as "Stations [26-50]%": its upper end is kept, 0 for a dry day."""
    districts = []
    for row, key, name, issued in district_rows(records, "date_obs"):
        days = []
        for n in range(1, DISTRICT_DAYS + 1):
            spread = text(row.get(f"day{n}_distribution"))
            if spread:
                share = re.search(r"-\s*(\d+)\s*\]", str(row.get(f"day{n}_distribution_percentage")))
                days.append({"date": (issued + timedelta(days=n - 1)).isoformat(), "spread": spread,
                             "share": int(share.group(1)) if share else 0 if spread.lower() == "dry" else None})
        if days:
            districts.append({"id": key, "district": name, "state": text(row.get("State")), "issued": issued.isoformat(), "days": days})
    return {"generated_at": iso(now), "districts": districts}


def warnings(records, now: datetime) -> dict:
    """Warnings for each district from /districtwarning: for five days, what IMD warns of and the colour of the
    warning. A day without a warning (IMD's code 1) keeps its place with no events. A day IMD left empty, or put under
    a code this list does not know, is a day nothing is known of (events None): the page must not call it clear."""
    districts = []
    for row, key, name, issued in district_rows(records, "Date"):
        days = []
        for n in range(1, DISTRICT_DAYS + 1):
            codes = [int(code) for code in str(row.get(f"Day_{n}") or "").split(",") if code.strip().isdigit()]
            events = [WARNINGS[code] for code in dict.fromkeys(codes) if code in WARNINGS]
            color = WARNING_COLORS.get(int(num(row.get(f"Day{n}_Color")) or 0))
            clear = bool(codes) and all(code == 1 for code in codes)
            days.append({"date": (issued + timedelta(days=n - 1)).isoformat(), "events": events if events or clear else None,
                         "color": color if events else None})
        districts.append({"id": key, "district": name, "issued": issued.isoformat(), "days": days})
    return {"generated_at": iso(now), "districts": districts}


def sachet_time(value) -> datetime | None:
    """Sachet writes times like 'Tue Dec 01 16:00:00 IST 2026'."""
    parts = str(value or "").split()
    zone = {"IST": IST, "UTC": timezone.utc, "GMT": timezone.utc}.get(parts[4]) if len(parts) == 6 else None
    if zone is None:
        return None
    try:
        return datetime.strptime(" ".join(parts[:4] + parts[5:]), "%a %b %d %H:%M:%S %Y").replace(tzinfo=zone)
    except ValueError:
        return None


def alert_id(ident: str, start: str | None) -> str:
    """Sachet's identifier names the place, not the alert: Pamban kept one through nine alerts in two days (archive of
    1 to 3 Dec 2026). So an alert is its place and its start. An id stored before this was known is the bare
    identifier and gets its start added here, which leaves an id that already has it unchanged."""
    mark = f"@{start}"
    return ident if ident.endswith(mark) else ident + mark


def alerts(previous, items, now: datetime, keep_days: int = 7) -> dict:
    """Merge the current Sachet nowcast alerts into the rolling list of the last keep_days days. "seen" is the last
    run that found the alert in Sachet's list: Sachet takes some out before their end (24 of 433 in the archive of
    1 to 3 Dec 2026, some before they began), so only an alert seen by the run that wrote the file is in force."""
    # ponytail: about 170 alerts a day in December (260 KB for the week); in the monsoon keep fewer days if the file grows
    merged = {}
    for a in previous if isinstance(previous, list) else []:
        if isinstance(a, dict) and a.get("id"):
            ident = alert_id(a["id"], a.get("start"))
            merged[ident] = {**a, "id": ident}
    for item in items if isinstance(items, list) else []:
        if not isinstance(item, dict):
            continue
        start, end = sachet_time(item.get("effective_start_time")), sachet_time(item.get("effective_end_time"))
        if not (start or end):
            continue
        location = item.get("location") if isinstance(item.get("location"), dict) else {}
        coords = location.get("coordinates") if isinstance(location.get("coordinates"), list) else []
        spot = position(coords[1], coords[0]) if len(coords) == 2 else None
        ident = alert_id(text(item.get("identifier")) or "|".join(
            str(part) for part in (iso(start), iso(end), item.get("area_description"), item.get("event_category"))), iso(start))
        merged[ident] = {
            "id": ident,
            "severity": text(item.get("severity")),
            "color": (text(item.get("severity_color")) or "").lower() or None,
            "category": text(item.get("event_category")),
            "area": text(item.get("area_description")),
            "events": text(item.get("events")),
            "start": iso(start),
            "end": iso(end),
            "lat": spot[0] if spot else None,
            "lon": spot[1] if spot else None,
            "seen": iso(now),
        }
    cutoff = iso(now - timedelta(days=keep_days))
    kept = [a for a in merged.values() if (a.get("end") or a.get("start") or "") >= cutoff]
    kept.sort(key=lambda a: a.get("start") or a.get("end") or "", reverse=True)
    return {"generated_at": iso(now), "alerts": kept}


HISTORY_HOURS = 24
# Hourly series and the /aws_data fields they come from.
HISTORY_FIELDS = {"temp": "CURR_TEMP", "rh": "RH", "wind": "WIND_SPEED", "mslp": "MSLP", "rain": "RAINFALL"}
# Minutes past the hour of the readings that may stand for it, best first. An answer holds only each station's latest
# reading, so one is in the archive only if a run fell while it was the latest: at 00:00 UTC on 2 Dec 2026 the archive
# had the reading on the hour for 14 stations, a quarter past for 73 and half past for 870.
HOUR_READINGS = (0, 15, 30)
# RAINFALL is the total since 08:30 IST. Most stations start again from zero with the 03:15 UTC reading, a few with the
# 02:45, 03:00, 03:30, 03:45 or 04:00 one (archive of 2 and 3 Dec 2026). So a total that falls on the way to the 03:00
# or 04:00 UTC hour is that restart, and the hour's rain is the new total. A fall at any other hour is a gauge fault.
RAIN_RESTART_HOURS = (3, 4)


def history(answers, now: datetime) -> dict:
    """The last 24 hourly readings of every station, from archived /aws_data answers (each holds every station's
    latest reading, IMD takes one every 15 minutes). An hour keeps the reading taken on the hour, or failing that the
    one a quarter or half an hour later: IMD never sends the 23:45 UTC reading and rarely the 00:00 one, so 05:30 IST
    mostly shows the 05:45 or 06:00 one. Rain is each hour's own amount, from the running total at both ends and
    every reading between them. A parameter a station sent no value for in the 24 hours is left out, so the page
    offers only what the station measures. An answer or a row that is not what IMD normally sends is skipped."""
    end = (now - timedelta(minutes=16)).replace(minute=0, second=0, microsecond=0)  # IMD releases readings 11-16 min late
    # one hour more than is kept: the first hour's rain is its total less the total an hour before
    hours = [end - timedelta(hours=n) for n in range(HISTORY_HOURS, -1, -1)]
    slot = {moment + timedelta(minutes=late): i for i, moment in enumerate(hours) for late in HOUR_READINGS}
    last = hours[-1] + timedelta(minutes=HOUR_READINGS[-1])
    series: dict[str, dict[str, list]] = {}
    taken: dict[tuple[str, int], datetime] = {}  # when the reading each hour kept was taken
    rain: dict[str, dict[datetime, float]] = {}  # every reading's total, to see a total fall between two hours
    for answer in answers:
        rows = answer.get("data") if isinstance(answer, dict) else answer
        for row in rows if isinstance(rows, list) else []:
            if not isinstance(row, dict):
                continue
            when, station_id = utc_time(row.get("DATE"), row.get("TIME")), text(row.get("ID"))
            if not station_id or when is None or not hours[0] <= when <= last:
                continue
            total = num(row.get("RAINFALL"))
            if total is not None:
                rain.setdefault(station_id, {})[when] = total
            i = slot.get(when)
            if i is None or taken.get((station_id, i), when) < when:
                continue  # not a reading of an hour, or the hour already has an earlier one
            taken[station_id, i] = when
            values = series.setdefault(station_id, {key: [None] * len(hours) for key in HISTORY_FIELDS})
            for key, field in HISTORY_FIELDS.items():
                values[key][i] = num(row.get(field))
    kept = {}
    for station_id, values in series.items():
        totals = rain.get(station_id, {})
        times = sorted(totals)
        values["rain"] = [None]
        for i in range(1, len(hours)):
            start, stop = taken.get((station_id, i - 1)), taken.get((station_id, i))
            if totals.get(stop) == 0:
                values["rain"].append(0.0)  # nothing on the gauge since its restart, so nothing in this hour
                continue
            if start not in totals or stop not in totals:
                values["rain"].append(None)  # no total at one end: the hour's rain is not known
                continue
            span = [totals[t] for t in times if start <= t <= stop]
            if all(earlier <= later for earlier, later in zip(span, span[1:])):
                values["rain"].append(round(span[-1] - span[0], 1))  # a gauge stuck on one total gives 0, not its total
            else:  # the total fell. ponytail: rain between the hour and the restart (15 minutes for most) is not counted
                values["rain"].append(span[-1] if hours[i].hour in RAIN_RESTART_HOURS else None)
        # WIND_SPEED is never empty: a station with no wind sensor sends 0 (447 of 1,137 stations sent nothing else in
        # the 24 hours to 07:00 UTC on 3 Dec 2026), so a full day of zeros is no measurement
        values = {key: v[1:] for key, v in values.items()
                  if any(x is not None for x in v[1:]) and (key != "wind" or any(v[1:]))}
        if values:
            kept[station_id] = values
    return {"generated_at": iso(now), "hours": [iso(h) for h in hours[1:]], "stations": kept}
