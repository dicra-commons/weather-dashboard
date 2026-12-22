"""Weather page lookup: the nearest IMD station reading and city forecast for one place.

GET /api/nearby?lat=12.97&lon=77.59 (pre-prod) or /weather/api/nearby?... (production), through CloudFront only.
Answers {"generated_at", "station", "forecast", "history", "district"}: one station's latest reading, its readings of
the last 24 hours, one city's 7-day forecast and one district's 5-day rainfall forecast and warnings, never the full
files, which the sync job keeps private in the archive bucket under current/.

    python3 lookup/nearby.py <folder with latest.json, forecast.json, ...> <lat> <lon>    from local files
"""
import json
import math
import os
import re
import sys
import time
from datetime import date, datetime, timedelta, timezone

FRESH_SECONDS = 3 * 3600  # an older reading is not current weather (the page marks it stale)
RELOAD_SECONDS = 60  # readings change every 15 minutes, so a warm function rereads its files every minute
ANSWER_MAX_AGE = 120  # CloudFront keeps an answer 2 minutes: new readings reach the page about 4 minutes after a run
_loaded: dict = {}
_s3 = None


def km(lat1, lon1, lat2, lon2):
    r = math.radians
    a = math.sin(r(lat2 - lat1) / 2) ** 2 + math.cos(r(lat1)) * math.cos(r(lat2)) * math.sin(r(lon2 - lon1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(a))


def closest(items, lat, lon):
    return min(items, key=lambda i: km(lat, lon, i["lat"], i["lon"]), default=None)


def seconds(stamp):
    return datetime.fromisoformat(stamp.replace("Z", "+00:00")).timestamp()


def hourly(history, station, now):
    """The station's hourly series ({"hours": [...], "temp": [...], ...}). None when there is none, when the file is
    not what the sync job writes, or when the job stopped writing it: a series built over three hours ago is not the
    last 24 hours. Nothing in here may cost the answer its reading and forecast."""
    try:
        series = history["stations"][station["id"]]
        return {"hours": history["hours"], **series} if now - seconds(history["generated_at"]) <= FRESH_SECONDS else None
    except (KeyError, TypeError, ValueError, AttributeError):
        return None


def squash(name):
    """A district or state as IMD's different lists spell it, down to its letters: "JAMMU & KASHMIR", "Jammu and
    Kashmir" and "JAMMU_AND_KASHMIR" are one name."""
    return re.sub(r"[^A-Z]", "", str(name or "").upper().replace("&", "AND"))


# IMD's station register and its district forecast spell one district in two ways, and neither list carries a code the
# other knows. Left: the station register's district, squashed, behind its state and a slash where two states have a
# district of that name (the forecast tells those apart by misspelling one: BILAASPUR, HAMIRPURR, BIJAAPUR). Right:
# the district forecast's, squashed, and after a slash its state where the forecast files the district under another
# state than the register does (Ghaziabad and Gurgaon stand under Delhi in the register, Lakshadweep under Kerala in
# the forecast).
# Every pair was read against both lists of 3 December 2026. A few stations carry a town for a district: it stands
# here with the district it lies in. Left out on purpose, so that they get no district forecast rather than a wrong
# one: DELHI, JAINTIA HILLS and BARDHAMAN (which of several districts?), districts the forecast does not list
# (Mayiladuthurai, Hnahthial, Khawzawl, Chitradurga), and the register's stations in Bangladesh, Nepal and Bhutan.
# ponytail: a table by hand, and a new spelling in either list is a district without a rainfall view until it is added
# here (the check below counts them). A fuzzy match was tried and dropped: it takes AGAR for SAGAR, MOHALI for MOGA.
SPELT = dict(pair.split(">") for pair in """
KAMRUPMETROPOLITAN>KAMRUPMETRO KAMRUP>KAMRUPRURAL KARBIANGLONGWEST>WESTKARBIANGLONG KARBIANGLONG>KARBIANALOG
KARBIANGLONGEAST>KARBIANALOG MARIGAON>MORIGAON HAJOI>HOJAI SIVASAGAR>SIBSAGAR
GAJAPATI>GAJAPATHI KHURDHA>KHORDHA BALASORE>BALESHWAR SUNDERGARH>SUNDARGARH
KORIYA>KOREA PENDRAROAD>GAURELAPENDRAMARWAHI
BANGALOREURBAN>BANGLOREURBAN BANGALORERURAL>BANGLORERURAL MANDYA>MANDHYA SHIVAMOGGA>SHIMOGA RAMANAGARA>RAMNAGAR
DAVANAGERE>DAVANGERE DAKSHINAKANNADA>DAKSHINKANNADA
NORTHTWENTYFOURPARGANAS>NORTHPARGANAS SOUTHTWENTYFOURPARGANAS>SOUTHPARGANAS NORTHDINAJPUR>UTTARDINAJPUR
SOUTHDINAJPUR>DAKSHINDINAJPUR PURBAMEDNIPUR>PURBAMEDINIPUR EASTBURDWAN>PURBABARDHAMAN ASANSOL>PASHCHIMBARDHAMAN
DURGAPUR>PASHCHIMBARDHAMAN
MOHALI>SASNAGAR SHAHIDBHAGATSINGHNAGAR>NAWASHAHR ROPAR>RUPNAGAR
VISAKHAPATNAM>VISHAKHAPATNAM ANANTAPUR>ANANTAPURAMU SRIPOTTISRIRAMULUNELLORE>SPSRNELLORE KADAPA>YSRKADAPA
TIRUVALLUR>THIRUVALLUR THIRUNINRAVUR>THIRUVALLUR KANCHIPURAM>KANCHEEPURAM TIRUVANNAMALAI>THIRUVANNAMALAI
TIRUCHIRAPPALLI>THIRUCHIRAPALLI KALLAKURICHI>KALLAKKURICHI TIRUNELVELI>THIRUNELVELI RANIPET>RANIPPETTAI
THENILGIRIS>NILGIRIS VILUPPURAM>VILLUPURAM SIVAGANGA>SIVAGANGAI TIRUPPUR>THIRUPPUR TIRUPATTUR>TIRUPPATTAR
TIRUVARUR>THIRUVARUR
AHMEDABAD>AHMADABAD DWARKA>DEVBHOOMIDWARKA ARAWALI>ARAVALLI DANG>DANGS DADARNAGAR>DADARANDNAGARHAVELI
SHEOPUR>SHEOPURKALAN AGAR>AGARMALWA
MAHBUBNAGAR>MAHABUBNAGAR MEDCHALMALKAJGIRI>MMALKAJGIRI BHADRADRIKOTHAGUDEM>BKOTHAGUDEM YADADRIBHONGIR>YBHUVANAGIRI
WARANGALRURAL>WARANGAL
GAZIABAD>GHAZIABAD/UTTARPRADESH GURGAON>GURGAON/HARYANA MUZAFFARNAGAR>MUZAFARNAGAR GAUTAMBUDDHANAGAR>GAUTAMBUDHNAGAR BULANDSHAHAR>BULANDSAHAR
NMANDAMAN>NORTHANDMIDDLEANDAMAN GANGANAGAR>SRIGANGANAGAR CHITTAURGARH>CHITTORGARH
KRISHNAGANJ>KISHANGANJ SHEIKPURA>SHEIKHPURA LAHAULANDSPITI>LAHULANDSPITI BADGAM>BUDGAM CHARKHIDADRI>CHARKIDADRI
UPPERSUBHANSERI>UPPERSUBANSIRI SIPAHIJALA>SEPAHIJALA UNAKOTI>UNOKOTI
EASTSINGHBHUM>PURBISINGBHUMI WESTSINGHBHUM>PASCHIMSINGHBHUMI DEOGHAR>DEOGAARH PANAJI>NORTHGOA
HIMACHALPRADESH/BILASPUR>BILAASPUR HIMACHALPRADESH/HAMIRPUR>HAMIRPURR KARNATAKA/BIJAPUR>BIJAAPUR
MAHARASHTRA/AURANGABAD>AURANGABAAD KAVARATTI>LAKSHADWEEP/KERALA
PAURI>PAURIGARHWAL TEHRI>TEHRIGARHWAL USNAGAR>UDHAMSINGHNAGAR BARGARH>BARAGARH ANGUL>ANUGUL JAJPUR>JAJAPUR
RAYAGADA>RAYAGARHA NUAPADA>NUAPARHA BOUDH>BAUDA KENDRAPARA>KENDRAPARHA DEBAGARH>DEOGARH ODISHA/DEOGHAR>DEOGARH
SONEPUR>SUBARNAPUR TIRUPATI>TIRUPATHI NELLORE>SPSRNELLORE GODDA>GOODA JUNAGADH>JUNAGARH UTTARAKANNADA>UTTARKANNADA
GHAZIPUR>GAZIPUR RAEBARELI>RAIBEARELI RAJASMAND>RAJSAMAND SANTRAVIDASNAGAR>BHADOHI SHIROHI>SIROHI KHEDA>KHERA
MEHSANA>MAHESANA PEDDAPALLI>PEDDAPALLE SARAIKELAKHARSAWAN>SARAIKELA PAKKEKESANG>PAKKEKESSANG DANTEWADA>DANTEWARA
SAHIBGANJ>SAHEBGANJ LAKHIMPURIKHERI>LAKHIMPURKHERI KUMURAMBHEEMASIFABAD>KUMARAMBHEEM EASTMEDINIPUR>PURBAMEDINIPUR
WESTMEDINIPUR>PASCHIMMEDINIPUR HANUMAKONDA>HANAMKONDA BHIRBHUM>BIRBHUM MANKACHAR>SOUTHSALMARAMANCACHAR
LAKSHADWEEP>LAKSHADWEEP/KERALA AMINI>LAKSHADWEEP/KERALA KIRIBURU>PASCHIMSINGHBHUMI SASARAM>ROHTAS KASHGANJ>KANSHIRAMNAGAR
""".split())
# The station register's states as the district forecast spells them, and the union territories the forecast lists
# under the state next door. The state must agree: one name alone is not enough (the forecast spells Karnataka's
# Bijapur BIJAAPUR, and a match by name alone gave it Chhattisgarh's Bijapur).
STATES = dict(pair.split(">") for pair in """
CHHATTISGARH>CHHATISGARH ODISHA>ODHISHA UTTARAKHAND>UTTRAKHAND PUDUCHERRY>TAMILNADU CHANDIGARH>HARYANA
DADRAANDNAGARHAVELI>GUJARAT DAMANANDDIU>GUJARAT
""".split())
# Stations the register places far from the district it names for them: WASHIM AWS400 stands at Gondia, 351 km from
# Washim, JALAUN near Raebareli, JAGDISHPUR of Sonipat near Ambala, NALBARI near Nagaon, DIMAPUR near Sivasagar,
# HAYULIANG CIRCLE of Anjaw at Namsai. The position or the name is wrong, so no place takes its district or its
# reading from them: with the position wrong the reading is another place's weather, with the name wrong the page
# names a station far away as the nearest. Which of the two is wrong, by the hourly readings of 2 and 3 December 2026
# against the stations around both places: JAGDISHPUR moves with Sonipat's stations (position wrong), WASHIM AWS400
# with the one station 23 km from where it is placed (name wrong, likely), NALBARI reads 8 degrees over every
# neighbour at either place (sensor), HAYULIANG CIRCLE reports no temperature, JALAUN and DIMAPUR cannot be told.
# ponytail: six ids read off the register of 3 December 2026 by hand, a register that changes wants that read again.
# One rule for all six on 30 hours of readings: if IMD confirms a position, take that station out of the set.
MISPLACED = {"MAWSH000", "UPJLO000", "A0A1840A", "A0A1FC48", "495397FA", "ARHAY000"}
# The district forecast misspells some names, a few on purpose to tell two states' districts apart: the page shows
# them as the rest of IMD writes them.
SHOWN = {"HAMIRPURR": "HAMIRPUR", "BILAASPUR": "BILASPUR", "BIJAAPUR": "BIJAPUR", "AURANGABAAD": "AURANGABAD",
         "DEOGAARH": "DEOGHAR", "KARBI ANALOG": "KARBI ANGLONG", "MANDHYA": "MANDYA", "BANGLORE URBAN": "BANGALORE URBAN",
         "BANGLORE RURAL": "BANGALORE RURAL", "LAHUL&SPITI": "LAHAUL AND SPITI", "KANSHIRAMNAGAR": "KASGANJ"}
# IMD issues a district's forecast during the day, and a small office can miss a day: a forecast two days old is still
# its current one, and the page says when it was issued. Older than that it is not shown (on 3 December 2026 all of
# Karnataka stood as issued on 30 November, and Mizoram on 17 October).
DISTRICT_FRESH_DAYS = 2
# The district of a place is that of the nearest station in IMD's register. Farther off than this the station says
# little of where the place lies, and the place gets no district forecast rather than a guess.
DISTRICT_MAX_KM = 30


def plain(name):
    """A district of the forecast without the state IMD hangs on a name two states share: "BALRAMPUR-UP"."""
    return re.sub(r"-[A-Z]{2}$", "", str(name or "").strip().upper()).replace("_", " ")


def district(rainfall, warnings, station, now):
    """IMD's rainfall forecast and warnings for the district that station stands in: {"name", "state", "issued",
    "days": [{"date", "spread", "share", "events", "color"}]}. IMD's district forecasts carry a name and no position,
    and a station carries its district, so the place gets the district of its nearest station (home() below), which
    near a border can be the next district: the page names the district. None when the forecast has no district of
    that name in that state, or has not issued one for it lately. Nothing in here may cost the answer its reading."""
    try:
        name, state = squash(station["district"]), squash(station.get("state"))
        name, _, filed = SPELT.get(f"{state}/{name}", SPELT.get(name, name)).partition("/")
        state = filed or STATES.get(state, state)
        named = [d for d in rainfall["districts"]
                 if squash(plain(d["district"])) == name and squash(d.get("state")) == state] if name else []
        # both lists number the districts alike (741 of 751 under one name, the others renamed or misspelt)
        warned = {w["id"]: w for w in (warnings or {}).get("districts", [])}
        if len(named) > 1:  # the forecast names two districts of Karnataka CHIKBALLAPUR: the warnings know which is
            named = [d for d in named if squash(warned.get(d["id"], {}).get("district")) == name]
        if len(named) != 1:
            return None
        hit = named[0]
        today = datetime.fromtimestamp(now, timezone(timedelta(hours=5, minutes=30))).date()
        fresh = lambda doc: (today - date.fromisoformat(doc["issued"][:10])).days <= DISTRICT_FRESH_DAYS  # noqa: E731
        if not fresh(hit):
            return None
        twin = warned.get(hit["id"])
        alarm = {day["date"]: day for day in twin["days"]} if twin and fresh(twin) else {}
        return {"name": SHOWN.get(plain(hit["district"]), plain(hit["district"])), "state": hit.get("state"), "issued": hit["issued"][:10],
                "days": [{**day, "events": alarm[day["date"]]["events"] if day["date"] in alarm else None,
                          "color": alarm[day["date"]]["color"] if day["date"] in alarm else None} for day in hit["days"]]}
    except (KeyError, TypeError, AttributeError, IndexError, ValueError):
        return None


def home(register, lat, lon):
    """The station that tells which district a place lies in: the nearest of IMD's whole register (stations.json,
    about 3,100 with a position and a district), reporting or not, within DISTRICT_MAX_KM. Only a third of the
    register reports, and by the reporting stations alone 115 of 310 district towns got a neighbour's district
    (Kanpur got Lucknow's). By the register 24 of the 310 still do, where the register itself is wrong or thin.
    ponytail: nearest station, not the district's boundary. A point in polygon match against district boundaries is
    the upgrade, and wants the boundary file's names paired with the forecast's as SPELT pairs the register's."""
    try:
        known = [s for s in register["stations"] if s.get("district") and s.get("lat") is not None
                 and s.get("lon") is not None and s.get("id") not in MISPLACED]
        near = closest(known, lat, lon)
        return near if near and km(lat, lon, near["lat"], near["lon"]) <= DISTRICT_MAX_KM else None
    except (KeyError, TypeError, AttributeError, ValueError):
        return None


def nearby(latest, forecast, lat, lon, now, history=None, rainfall=None, warnings=None, register=None):
    """Nearest fresh reading with a temperature, else the nearest fresh reading, else the nearest reading. Never a
    station of MISPLACED: the next nearest answers for the place."""
    stations = [s for s in latest.get("stations", []) if s.get("id") not in MISPLACED]
    fresh = [s for s in stations if now - seconds(s["time"]) <= FRESH_SECONDS]
    station = (closest([s for s in fresh if s.get("temp") is not None], lat, lon)
               or closest(fresh, lat, lon) or closest(stations, lat, lon))
    return {"generated_at": latest.get("generated_at"), "station": station,
            "forecast": closest(forecast.get("cities", []), lat, lon), "history": hourly(history, station, now),
            "district": district(rainfall, warnings, home(register, lat, lon), now)}


def load(name):
    global _s3
    hit = _loaded.get(name)
    if hit and time.time() - hit[0] < RELOAD_SECONDS:
        return hit[1]
    if _s3 is None:
        import boto3  # in the Lambda runtime; the local mode below reads files instead

        _s3 = boto3.client("s3")
    key = os.environ.get("DATA_PREFIX", "current/") + name
    doc = json.loads(_s3.get_object(Bucket=os.environ["DATA_BUCKET"], Key=key)["Body"].read())
    _loaded[name] = (time.time(), doc)
    return doc


def load_optional(name):
    """load(), or on a failure the copy read before, or None when there is none: the answer goes out without that part."""
    try:
        return load(name)
    except Exception as err:
        doc = (_loaded.get(name) or (0, None))[1]
        _loaded[name] = (time.time(), doc)  # try again after RELOAD_SECONDS, not on every request
        print(json.dumps({"event": "load_failed", "file": name, "error": str(err)[:300]}))
        return doc


def respond(status, doc, max_age):
    return {"statusCode": status, "body": json.dumps(doc, separators=(",", ":")),
            "headers": {"content-type": "application/json", "cache-control": f"public, max-age={max_age}"}}


def place(query):
    """lat and lon rounded to about 1 km, or None when missing or outside India's box (as the sync uses)."""
    try:
        lat, lon = round(float(query["lat"]), 2), round(float(query["lon"]), 2)
    except (KeyError, TypeError, ValueError):
        return None
    return (lat, lon) if 5 <= lat <= 40 and 65 <= lon <= 100 else None


def handler(event, context):
    if not event.get("rawPath", "").endswith("/nearby"):
        return respond(404, {"error": "not found"}, 3600)
    where = place(event.get("queryStringParameters") or {})
    if not where:
        return respond(400, {"error": "lat and lon of a place in India are required"}, 3600)
    answer = nearby(load("latest.json"), load("forecast.json"), *where, time.time(), load_optional("history.json"),
                    load_optional("rainfall.json"), load_optional("warnings.json"), load_optional("stations.json"))
    return respond(200, answer, ANSWER_MAX_AGE)


if __name__ == "__main__":
    folder, lat, lon = sys.argv[1], sys.argv[2], sys.argv[3]
    read = lambda name: json.load(open(os.path.join(folder, name)))  # noqa: E731
    where = place({"lat": lat, "lon": lon})
    extra = [read(name) if os.path.exists(os.path.join(folder, name)) else None for name in ("history.json", "rainfall.json", "warnings.json", "stations.json")]
    print(json.dumps(nearby(read("latest.json"), read("forecast.json"), *where, time.time(), *extra) if where else None))
