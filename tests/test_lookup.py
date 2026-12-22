import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lookup"))
import nearby  # noqa: E402

NOW = 1796133600.0  # 2026-12-01T14:00:00Z
LATEST = {"generated_at": "2026-12-01T14:05:00Z", "stations": [
    {"id": "A", "name": "NEAR STALE", "lat": 12.97, "lon": 77.59, "time": "2026-12-01T08:00:00Z", "temp": 20.0},
    {"id": "B", "name": "NEAR NO TEMP", "lat": 13.00, "lon": 77.60, "time": "2026-12-01T14:00:00Z", "temp": None},
    {"id": "C", "name": "FAR FRESH", "lat": 13.50, "lon": 77.90, "time": "2026-12-01T13:00:00Z", "temp": 18.5},
    {"id": "D", "name": "DELHI", "lat": 28.61, "lon": 77.21, "time": "2026-12-01T14:00:00Z", "temp": 15.0},
]}
FORECAST = {"generated_at": "2026-12-01T06:25:00Z", "cities": [
    {"code": "1", "name": "Bengaluru", "lat": 12.97, "lon": 77.59, "issued": "2026-12-01", "days": []},
    {"code": "2", "name": "Delhi", "lat": 28.61, "lon": 77.21, "issued": "2026-12-01", "days": []},
]}


HISTORY = {"generated_at": "2026-12-01T14:05:00Z", "hours": ["2026-12-01T13:00:00Z", "2026-12-01T14:00:00Z"],
           "stations": {"D": {"temp": [14.0, 15.0], "rain": [0.0, 0.5]}}}
DAY = lambda spread, share, date="2026-12-01": {"date": date, "spread": spread, "share": share}  # noqa: E731
RAINFALL = {"districts": [  # spelt as IMD's district forecast spells them
    {"id": "7", "district": "NEW DELHI", "state": "DELHI", "issued": "2026-12-01", "days": [DAY("Dry", 0), DAY("Isolated", 25, "2026-12-02")]},
    {"id": "8", "district": "BILAASPUR", "state": "HIMACHAL PRADESH", "issued": "2026-11-30", "days": [DAY("Scattered", 50)]},
    {"id": "9", "district": "BILASPUR", "state": "CHHATISGARH", "issued": "2026-12-01", "days": [DAY("Dry", 0)]},
    {"id": "10", "district": "AHMADABAD", "state": "GUJARAT", "issued": "2026-12-01", "days": [DAY("Widespread", 100)]},
    {"id": "11", "district": "PRATAPGARH-UP", "state": "UTTAR PRADESH", "issued": "2026-12-01", "days": [DAY("Dry", 0)]},
    {"id": "12", "district": "PRATAPGARH-RJ", "state": "RAJASTHAN", "issued": "2026-12-01", "days": [DAY("Isolated", 25)]},
    {"id": "13", "district": "GHAZIABAD", "state": "UTTAR PRADESH", "issued": "2026-12-01", "days": [DAY("Dry", 0)]},
    {"id": "14", "district": "MYSORE", "state": "KARNATAKA", "issued": "2026-11-28", "days": [DAY("Dry", 0)]},  # not issued for three days
    {"id": "90", "district": "CHIKBALLAPUR", "state": "KARNATAKA", "issued": "2026-12-01", "days": [DAY("Scattered", 50)]},  # Chitradurga by its id
    {"id": "91", "district": "CHIKBALLAPUR", "state": "KARNATAKA", "issued": "2026-12-01", "days": [DAY("Dry", 0)]},
]}
WARNINGS = {"districts": [
    {"id": "7", "district": "NEW DELHI", "issued": "2026-12-01", "days": [{"date": "2026-12-02", "events": ["Fog"], "color": "yellow"}]},
    {"id": "8", "district": "BILASPUR", "issued": "2026-11-27", "days": [{"date": "2026-12-01", "events": ["Heavy Snow"], "color": "red"}]},  # too old
    {"id": "10", "district": "AHMEDABAD", "issued": "2026-12-01 11:40:58", "days": [{"date": "2026-12-01", "events": [], "color": None}]},
    {"id": "90", "district": "CHITRADURGA", "issued": "2026-12-01", "days": []},
    {"id": "91", "district": "CHIKBALLAPUR", "issued": "2026-12-01", "days": []},
]}
# IMD's whole register, reporting or not: the place's district is that of its nearest station here
REGISTER = {"stations": [
    {"id": "Q", "name": "QUIET IN NEW DELHI", "district": "NEW DELHI", "state": "DELHI", "lat": 28.62, "lon": 77.21},
    {"id": "G", "name": "GHAZIABAD", "district": "GAZIABAD", "state": "DELHI", "lat": 28.67, "lon": 77.45},
    {"id": "N", "name": "NO POSITION", "district": "AHMEDABAD", "state": "GUJARAT", "lat": None, "lon": None},
]}
FILES = {"latest.json": LATEST, "forecast.json": FORECAST, "history.json": HISTORY, "rainfall.json": RAINFALL, "warnings.json": WARNINGS,
         "stations.json": REGISTER}


class Lookup(unittest.TestCase):
    def test_prefers_fresh_reading_with_temperature(self):
        got = nearby.nearby(LATEST, FORECAST, 12.97, 77.59, NOW)
        self.assertEqual((got["station"]["id"], got["forecast"]["name"]), ("C", "Bengaluru"))
        no_temp = {"stations": [s for s in LATEST["stations"] if s["id"] in "AB"]}
        self.assertEqual(nearby.nearby(no_temp, FORECAST, 12.97, 77.59, NOW)["station"]["id"], "B")
        stale = {"stations": LATEST["stations"][:1]}
        self.assertEqual(nearby.nearby(stale, FORECAST, 28.6, 77.2, NOW)["station"]["id"], "A")

    def test_handler_answers_one_station_and_one_city(self):
        with mock.patch.object(nearby, "load", side_effect=FILES.__getitem__), mock.patch.object(nearby.time, "time", return_value=NOW):
            res = nearby.handler({"rawPath": "/weather/api/nearby", "queryStringParameters": {"lat": "28.6139", "lon": "77.209"}}, None)
        body = json.loads(res["body"])
        self.assertEqual((res["statusCode"], body["station"]["id"], body["forecast"]["name"]), (200, "D", "Delhi"))
        self.assertEqual(set(body), {"generated_at", "station", "forecast", "history", "district"})
        self.assertEqual(body["district"]["name"], "NEW DELHI")  # of the register's nearest station, which reports nothing
        self.assertEqual(body["history"], {"hours": HISTORY["hours"], "temp": [14.0, 15.0], "rain": [0.0, 0.5]})  # that station only
        self.assertEqual(res["headers"]["cache-control"], "public, max-age=120")

    def test_district_of_the_nearest_station(self):
        find = lambda name, state=None, now=NOW: nearby.district(RAINFALL, WARNINGS, {"district": name, "state": state}, now)  # noqa: E731
        got = find("NEW_DELHI", "DELHI")
        self.assertEqual(got, {"name": "NEW DELHI", "state": "DELHI", "issued": "2026-12-01", "days": [
            {"date": "2026-12-01", "spread": "Dry", "share": 0, "events": None, "color": None},  # the warnings hold no such day
            {"date": "2026-12-02", "spread": "Isolated", "share": 25, "events": ["Fog"], "color": "yellow"}]})
        # the station register's spelling finds the forecast's, and the warnings come by the district's number
        self.assertEqual((find("AHMEDABAD", "GUJARAT")["name"], find("AHMEDABAD", "GUJARAT")["days"][0]["events"]), ("AHMADABAD", []))
        # one name in two states: the forecast misspells one or hangs the state on it, and the station's state decides
        hp = find("Bilaspur", "HIMACHAL_PRADESH")
        self.assertEqual((hp["name"], hp["days"][0]["spread"], hp["days"][0]["events"]), ("BILASPUR", "Scattered", None))  # shown as IMD spells it elsewhere; its warnings are too old
        self.assertEqual(find("BILASPUR", "CHHATTISGARH")["state"], "CHHATISGARH")
        self.assertEqual((find("PRATAPGARH", "RAJASTHAN")["name"], find("PRATAPGARH", "RAJASTHAN")["days"][0]["spread"]), ("PRATAPGARH", "Isolated"))
        self.assertEqual(find("PRATAPGARH", "UTTAR PRADESH")["days"][0]["spread"], "Dry")
        # the state must agree: a name alone gave Karnataka's Bijapur the forecast of Chhattisgarh's
        for elsewhere in (find("BILASPUR", "PUNJAB"), find("BILASPUR"), find("NEW DELHI")):
            self.assertIsNone(elsewhere)
        self.assertEqual(find("GAZIABAD", "DELHI")["state"], "UTTAR PRADESH")  # the register files Ghaziabad under Delhi
        # two districts under one name in the forecast: the warnings, numbered alike, say which is which
        self.assertEqual(find("CHIKBALLAPUR", "KARNATAKA")["days"][0]["spread"], "Dry")
        self.assertIsNone(find("CHITRADURGA", "KARNATAKA"))
        # a forecast IMD has not issued for three days is not the forecast, two days old it still is
        self.assertIsNone(find("MYSORE", "KARNATAKA"))
        self.assertIsNotNone(find("NEW DELHI", "DELHI", NOW + 2 * 86400))
        self.assertIsNone(find("NEW DELHI", "DELHI", NOW + 3 * 86400))
        for nothing in ({"district": "NOWHERE", "state": "DELHI"}, {"district": None}, None, {}):
            self.assertIsNone(nearby.district(RAINFALL, WARNINGS, nothing, NOW))
        at = {"district": "NEW DELHI", "state": "DELHI"}
        self.assertIsNone(nearby.district(None, WARNINGS, at, NOW))
        self.assertIsNone(nearby.district({"districts": "broken"}, WARNINGS, at, NOW))
        self.assertIsNone(nearby.district(RAINFALL, None, at, NOW)["days"][1]["events"])  # no warnings file: the rainfall alone

    def test_district_comes_from_the_whole_register(self):
        where = lambda lat, lon, register=REGISTER: nearby.nearby(LATEST, FORECAST, lat, lon, NOW, None, RAINFALL, WARNINGS, register)  # noqa: E731
        self.assertEqual(where(28.6, 77.2)["district"]["name"], "NEW DELHI")
        # the reading is Delhi's still, the district is that of the nearer station that reports nothing
        east = where(28.67, 77.44)
        self.assertEqual((east["station"]["id"], east["district"]["name"]), ("D", "GHAZIABAD"))
        self.assertIsNone(where(28.6, 76.7)["district"])  # 49 km from the nearest station: no guess
        # no register, or one that is not what the sync writes: no district, and the reading goes out all the same
        for broken in (None, {}, {"stations": None}, {"stations": [{"district": "NEW DELHI", "lat": "x", "lon": 1}]}, {"stations": [None]}):
            got = where(28.6, 77.2, broken)
            self.assertEqual((got["station"]["id"], got["district"]), ("D", None), broken)

    def test_misplaced_station_gives_neither_reading_nor_district(self):
        # nearest, fresh and with a temperature, but the register places it far from the district it names
        wrong = {**LATEST["stations"][3], "id": "MAWSH000", "name": "WASHIM AWS400", "district": "AHMEDABAD", "state": "GUJARAT"}
        right = {**LATEST["stations"][3], "lat": 28.8, "district": "NEW DELHI", "state": "DELHI"}
        history = {**HISTORY, "stations": {"MAWSH000": {"temp": [1.0, 2.0]}, **HISTORY["stations"]}}
        got = nearby.nearby({"stations": [wrong, right]}, FORECAST, 28.61, 77.21, NOW, history, RAINFALL, WARNINGS, {"stations": [wrong, right]})
        self.assertEqual((got["station"]["id"], got["district"]["name"]), ("D", "NEW DELHI"))  # the next nearest station
        self.assertEqual(got["history"]["temp"], [14.0, 15.0])  # and its hours, not the misplaced station's
        for sid in nearby.MISPLACED:  # each of them, and a place with no other station gets none
            only = {"stations": [{**wrong, "id": sid}]}
            alone = nearby.nearby(only, FORECAST, 28.61, 77.21, NOW, history, RAINFALL, WARNINGS, only)
            self.assertEqual((alone["station"], alone["history"], alone["district"], alone["forecast"]["name"]), (None, None, None, "Delhi"), sid)

    def test_every_spelling_is_one_pair(self):
        for left, right in nearby.SPELT.items():
            self.assertRegex(left, r"^([A-Z]+/)?[A-Z]+$")
            self.assertRegex(right, r"^[A-Z]+(/[A-Z]+)?$")

    def test_answers_without_history(self):
        self.assertIsNone(nearby.nearby(LATEST, FORECAST, 12.97, 77.59, NOW, HISTORY)["history"])  # station C has no series
        self.assertIsNone(nearby.nearby(LATEST, FORECAST, 28.6, 77.2, NOW)["history"])

        def load(name):  # history.json not written yet, or unreadable: the reading and forecast still go out
            if name == "history.json":
                raise KeyError("NoSuchKey")
            return FILES[name]
        with mock.patch.object(nearby, "load", side_effect=load), mock.patch.object(nearby.time, "time", return_value=NOW), \
                mock.patch("builtins.print"):
            res = nearby.handler({"rawPath": "/api/nearby", "queryStringParameters": {"lat": "28.6139", "lon": "77.209"}}, None)
        body = json.loads(res["body"])
        self.assertEqual((res["statusCode"], body["station"]["id"], body["history"]), (200, "D", None))

    def test_history_that_is_old_or_malformed_is_left_out(self):
        self.assertEqual(nearby.nearby(LATEST, FORECAST, 28.6, 77.2, NOW, HISTORY)["history"]["temp"], [14.0, 15.0])
        later = nearby.nearby(LATEST, FORECAST, 28.6, 77.2, NOW + 4 * 3600, HISTORY)  # the job stopped writing it
        self.assertEqual((later["station"]["id"], later["history"]), ("D", None))
        for bad in ("x", [], {"stations": []}, {"stations": {"D": [1]}, "hours": [], "generated_at": HISTORY["generated_at"]},
                    {**HISTORY, "generated_at": None}, {**HISTORY, "generated_at": "soon"}, {"stations": HISTORY["stations"]}):
            self.assertIsNone(nearby.nearby(LATEST, FORECAST, 28.6, 77.2, NOW, bad)["history"], bad)

    def test_history_reload_failure_serves_the_copy_read_before(self):
        with mock.patch.object(nearby, "load", side_effect=KeyError("NoSuchKey")), mock.patch("builtins.print"), \
                mock.patch.dict(nearby._loaded, {"history.json": (0, HISTORY)}):
            self.assertIs(nearby.load_optional("history.json"), HISTORY)
            self.assertIs(nearby._loaded["history.json"][1], HISTORY)
            self.assertIsNone(nearby.load_optional("other.json"))

    def test_handler_refuses_bad_requests_without_reading_data(self):
        with mock.patch.object(nearby, "load", side_effect=AssertionError("must not load")):
            for query in ({}, {"lat": "x", "lon": "77"}, {"lat": "51.5", "lon": "-0.1"}, {"lat": "nan", "lon": "77"}):
                res = nearby.handler({"rawPath": "/api/nearby", "queryStringParameters": query}, None)
                self.assertEqual(res["statusCode"], 400, query)
            self.assertEqual(nearby.handler({"rawPath": "/api/latest.json"}, None)["statusCode"], 404)


if __name__ == "__main__":
    unittest.main()
