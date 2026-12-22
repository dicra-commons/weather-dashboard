"""python -m unittest discover tests   (no network, no AWS: IMD is a local fake, S3 a stub)"""
import gzip
import http.server
import io
import json
import sys
import threading
import types
import unittest
from contextlib import redirect_stdout
from datetime import datetime, timezone
from unittest import mock

from sync import build, sources
from sync import __main__ as cli

NOW = datetime(2026, 12, 1, 11, 24, tzinfo=timezone.utc)

# Rows shaped like the real /aws_data, /cityforecastloc and Sachet answers of 2026-12-01.
OBS = [
    {"ID": "A0AEF408", "DISTRICT": "ALLURI_SITHARAMA_RAJU", "STATE": "ANDHRA_PRADESH", "STATION": "CHINTAPALLI_AMFU",
     "DATE": "2026-12-01", "TIME": "11:00:00", "CURR_TEMP": "22.6", "DEW_POINT_TEMP": None, "RH": "71",
     "WIND_DIRECTION": 122, "WIND_SPEED": 1.9, "WIND_MAX": 5, "MSLP": "1013.1", "MIN_TEMP": "12.8", "MAX_TEMP": None,
     "Latitude": "17.895", "Longitude": "82.3417", "RAINFALL_SEL": "NULL", "RAINFALL": "0.0", "Feel Like": "22.6",
     "WEATHER_MESSAGE": "Clear Sky"},
    {"ID": "A0AEF408", "DATE": "2026-12-01", "TIME": "10:00:00", "Latitude": "17.895", "Longitude": "82.3417"},
    {"ID": "B1", "DATE": "2026-12-01", "TIME": "11:00", "Latitude": "82.3", "Longitude": "17.8"},   # swapped
    {"ID": "B2", "DATE": "2026-12-01", "TIME": "23:00:00", "Latitude": "20", "Longitude": "80"},   # future
    {"ID": "", "DATE": "2026-12-01", "TIME": "11:00:00", "Latitude": "20", "Longitude": "80"},
    {"ID": "B3", "DATE": "2026-11-30", "TIME": "03:00", "Latitude": "28.6", "Longitude": "77.2", "CURR_TEMP": "NA"},
]
CITY = {"Date": "2026-12-01", "Station_Code": "53", "Station_Name": "Kanpur Airforce", "Latitude": "26.44",
        "Longitude": "80.36", "Todays_Forecast_Max_Temp": "25.0", "Todays_Forecast_Min_temp": "9.0",
        "Todays_Forecast": "Fog or Mist would occur in early morning",
        **{f"Day_{n}_{k}": v for n in range(2, 8) for k, v in (("Max_Temp", "24.0"), ("Min_temp", "8.0"), ("Forecast", "Mainly Clear sky"))}}
ALERT = {"severity": "Watch", "effective_start_time": "Tue Dec 01 16:00:00 IST 2026",
         "effective_end_time": "Tue Dec 01 19:00:00 IST 2026", "identifier": "64532eb9", "area_description": "Ennore",
         "event_category": "Thunderstorm", "severity_color": "Yellow",
         "location": {"coordinates": [80.3364, 13.2705], "type": "Point"}, "events": "Moderate Rain"}


class Build(unittest.TestCase):
    def test_values(self):
        self.assertEqual([build.num(v) for v in ("22.6", 5, 1.9, None, "NA", "NULL", "NIL", "", "nan", True, "?23.83", "12a3")],
                         [22.6, 5.0, 1.9, None, None, None, None, None, None, None, 23.83, None])
        self.assertEqual(build.label("ANDHRA_PRADESH "), "ANDHRA PRADESH")
        self.assertIsNone(build.text("NULL"))
        self.assertIsNone(build.position("0", "0"))

    def test_observations(self):
        stations = build.observations(OBS, NOW)["stations"]
        self.assertEqual([s["id"] for s in stations], ["A0AEF408", "B3"])
        first = stations[0]
        self.assertEqual(first["time"], "2026-12-01T11:00:00Z")
        self.assertEqual((first["name"], first["state"], first["temp"], first["rh"], first["wind_kmh"]),
                         ("CHINTAPALLI AMFU", "ANDHRA PRADESH", 22.6, 71.0, 1.9))
        self.assertIsNone(first["temp_max"])
        self.assertIsNone(stations[1]["temp"])
        self.assertEqual(build.observations({"error": "x"}, NOW)["stations"], [])

    def test_history(self):
        def row(station, day, time, **values):
            return {"ID": station, "DATE": f"2026-{day}", "TIME": time, **values}
        runs = [  # NOW is 11:24, so the series runs from 12:00 on 30 Nov to 11:00 on 1 Dec
            [row("S", "12-01", "09:15:00", CURR_TEMP="19.5"), row("Q", "12-01", "09:15:00", CURR_TEMP="9.5"),
             row("S", "12-01", "02:00:00", RAINFALL="106.0"), row("G", "12-01", "08:00:00", RAINFALL="5.0"),
             row("H", "12-01", "00:30:00", CURR_TEMP="12.0"), row("H", "12-01", "01:30:00", CURR_TEMP="13.0")],
            None, "IMD is down", {"data": "no rows"}, [None, "row", {"ID": "S"}],  # none of these may stop the series
            [row("S", "12-01", "09:00:00", CURR_TEMP="19.0"), row("S", "12-01", "03:00:00", RAINFALL="107.0"),
             row("G", "12-01", "09:00:00", RAINFALL="5.5"), row("G", "12-01", "10:00:00", RAINFALL="4.0"),
             row("Z", "12-01", "10:00:00", CURR_TEMP="NA"), row("H", "12-01", "01:15:00", CURR_TEMP="12.5"),
             row("S", "12-01", "03:15:00", RAINFALL="0.0")],
            {"data": [row("S", "12-01", "09:15:00", CURR_TEMP="19.9"), row("S", "12-01", "04:00:00", RAINFALL="200.0"),
                      row("S", "12-01", "10:45:00", CURR_TEMP="30"), row("S", "11-30", "11:00:00", RAINFALL="1.0", CURR_TEMP="1"),
                      row("S", "11-30", "12:00:00", RAINFALL="1.5"), row("S", "12-01", "11:00:00", CURR_TEMP="22.6", RH="71")]},
            # a gauge stuck on 9.5 mm, one with no total at 03:00, one whose only reading near 03:00 came after the restart
            [row("K", "12-01", f"0{hour}:00:00", RAINFALL="9.5", WIND_SPEED=0) for hour in (3, 4, 5)],
            [row("M", "12-01", "04:00:00", RAINFALL="32.0", CURR_TEMP="20"),
             row("R", "12-01", "02:00:00", RAINFALL="5.0"), row("R", "12-01", "03:15:00", RAINFALL="0.5"),
             row("R", "12-01", "04:00:00", RAINFALL="1.0"),
             row("V", "12-01", "05:00:00", WIND_SPEED=0), row("V", "12-01", "06:00:00", WIND_SPEED=3.5, RAINFALL="0.0")],
        ]
        doc = build.history(iter(runs), NOW)
        self.assertEqual((len(doc["hours"]), doc["hours"][0], doc["hours"][-1]), (24, "2026-11-30T12:00:00Z", "2026-12-01T11:00:00Z"))
        s = doc["stations"]["S"]
        self.assertEqual(set(s), {"temp", "rh", "rain"})  # no wind or pressure in 24 hours: left out
        self.assertEqual(s["temp"][21:], [19.0, None, 22.6])  # the reading on the hour wins over 09:15, 10:45 is no hour
        self.assertEqual(doc["stations"]["Q"]["temp"][21], 9.5)  # 09:15 stands in where 09:00 never came
        # 00:30 stands in where neither 00:00 nor 00:15 came, 01:15 wins over 01:30 whichever run brought it first
        self.assertEqual(doc["stations"]["H"]["temp"][12:14], [12.0, 12.5])
        # 12:00 less the 11:00 total before the series, 03:00 less 02:00, then the 04:00 total: it fell to 0 at 03:15,
        # the 08:30 IST restart, and more rain came after it than the day before had
        self.assertEqual((s["rain"][0], s["rain"][15], s["rain"][16]), (0.5, 1.0, 200.0))
        self.assertEqual(doc["stations"]["R"]["rain"][15:17], [0.5, 0.5])  # counted once on each side of the restart
        self.assertEqual(doc["stations"]["K"], {"rain": [None] * 16 + [0.0, 0.0] + [None] * 6})  # stuck: no rain, no wind
        self.assertEqual(set(doc["stations"]["M"]), {"temp"})  # 32 mm on the gauge and no total before it: not known
        self.assertEqual(doc["stations"]["G"]["rain"][21:23], [0.5, None])  # a total that fell at 10:00 is a gauge fault
        self.assertEqual(doc["stations"]["V"]["wind"][17:19], [0.0, 3.5])  # a calm hour of a station that measures wind
        self.assertEqual(doc["stations"]["V"]["rain"][17:19], [None, 0.0])  # an empty gauge needs no total before it
        self.assertNotIn("Z", doc["stations"])

    def test_station_register(self):
        rows = [{"ID": "5618F240", "STATE": "ANDAMAN_AND_NICOBAR", "DISTRICT": "NICOBAR", "STATION": "CAMPBELL_BAY",
                 "STATION_TYPE": "AWS", "Latitude": "7.0076", "Longitude": "93.9048"},
                {"ID": "R1", "STATION_TYPE": "ARG", "Latitude": "0", "Longitude": "0"}]
        self.assertEqual(build.stations(rows, NOW)["stations"], [
            {"id": "5618F240", "name": "CAMPBELL BAY", "type": "AWS", "district": "NICOBAR",
             "state": "ANDAMAN AND NICOBAR", "lat": 7.0076, "lon": 93.9048},
            {"id": "R1", "name": None, "type": "ARG", "district": None, "state": None, "lat": None, "lon": None}])

    def test_forecast(self):
        hill = {**CITY, "Station_Code": "90085", "Station_Name": "Nilgiris", "Latitude": None, "Longitude": None}
        unknown = {**hill, "Station_Code": "77777"}
        cities = build.forecast([CITY, {**CITY, "Station_Code": "54", "Date": "bad"}, CITY, hill, unknown], NOW)["cities"]
        self.assertEqual([(c["code"], c["lat"], c["lon"]) for c in cities][1:], [("90085", 11.4, 76.6833)])
        cities = cities[:1]
        days = cities[0]["days"]
        self.assertEqual([d["date"] for d in days][::6], ["2026-12-01", "2026-12-07"])
        self.assertEqual(days[0], {"date": "2026-12-01", "max": 25.0, "min": 9.0, "text": "Fog or Mist would occur in early morning"})

    def test_district_rainfall_and_warnings(self):
        # rows as /state_district_rainfall_forecast and /districtwarning answered on 2026-12-03
        rain = {"date_obs": "2026-12-03", "Obj_id": "513", "District": "ANJAW", "State": "ARUNACHAL PRADESH",
                **{f"day{n}_distribution": "Dry" for n in (1, 2, 3)}, **{f"day{n}_distribution_percentage": "No Rain" for n in (1, 2, 3)},
                "day4_distribution": "Isolated", "day4_distribution_percentage": "Stations [1-25]%",
                "day5_distribution": "Fairly Widespread", "day5_distribution_percentage": "Stations [51-75]%"}
        got = build.rainfall([rain, rain, {**rain, "Obj_id": "9", "date_obs": "soon"}, {**rain, "Obj_id": ""}], NOW)["districts"]
        self.assertEqual([(d["id"], d["district"], d["state"], d["issued"]) for d in got], [("513", "ANJAW", "ARUNACHAL PRADESH", "2026-12-03")])
        self.assertEqual([(d["date"][-2:], d["spread"], d["share"]) for d in got[0]["days"]],
                         [("03", "Dry", 0), ("04", "Dry", 0), ("05", "Dry", 0), ("06", "Isolated", 25), ("07", "Fairly Widespread", 75)])
        warn = {"Obj_id": "1", "Date": "2026-12-03", "District": "SOUTH GARO HILLS", "Day_1": "1", "Day_2": "15,12, 15", "Day_3": "99",
                "Day_4": None, "Day_5": "2", "Day1_Color": "4", "Day2_Color": "3", "Day3_Color": "4", "Day4_Color": "", "Day5_Color": "1"}
        days = build.warnings([warn], NOW)["districts"][0]["days"]
        self.assertEqual([(d["date"][-2:], d["events"], d["color"]) for d in days],
                         [("03", [], None), ("04", ["Fog", "Cold Wave"], "yellow"), ("05", None, None), ("06", None, None), ("07", ["Heavy Rain"], "red")])  # a code unknown, a day left empty: not known, not clear
        self.assertEqual(build.rainfall({"error": "x"}, NOW)["districts"] + build.warnings(None, NOW)["districts"], [])

    def test_alerts_merge_and_expiry(self):
        old = {"id": "old", "start": "2026-11-20T00:00:00Z", "end": "2026-11-20T03:00:00Z"}
        kept = {"id": "kept", "start": "2026-11-30T00:00:00Z", "end": "2026-11-30T03:00:00Z"}
        stale_copy = {"id": "64532eb9", "start": "2026-12-01T10:30:00Z", "end": "2026-12-01T13:30:00Z", "area": "old text"}
        earlier = {"id": "64532eb9", "start": "2026-12-01T07:30:00Z", "end": "2026-12-01T10:30:00Z", "area": "Ennore"}
        doc = build.alerts([old, kept, stale_copy, earlier], [ALERT, {"identifier": "no-time"}, None], NOW)
        alerts = doc["alerts"]
        # Sachet's identifier names the place: the alert before this one for Ennore stays in the list, under its start
        self.assertEqual([a["id"] for a in alerts], ["64532eb9@2026-12-01T10:30:00Z", "64532eb9@2026-12-01T07:30:00Z",
                                                     "kept@2026-11-30T00:00:00Z"])
        self.assertEqual(build.alerts(alerts, [ALERT], NOW), doc)  # ids keep their form from run to run
        # in Sachet's list at this run, or not: the page shows only the first kind as in force
        self.assertEqual([a.get("seen") for a in alerts], ["2026-12-01T11:24:00Z", None, None])
        later = build.alerts(alerts, [], datetime(2026, 12, 1, 11, 39, tzinfo=timezone.utc))
        self.assertEqual((later["generated_at"], later["alerts"][0]["seen"]), ("2026-12-01T11:39:00Z", "2026-12-01T11:24:00Z"))
        self.assertEqual((alerts[0]["start"], alerts[0]["end"], alerts[0]["area"], alerts[0]["color"]),
                         ("2026-12-01T10:30:00Z", "2026-12-01T13:30:00Z", "Ennore", "yellow"))
        self.assertEqual((alerts[0]["lat"], alerts[0]["lon"]), (13.2705, 80.3364))


class FakeIMD(http.server.BaseHTTPRequestHandler):
    tokens = iter(["expired", "fresh"])
    seen = []

    def log_message(self, *args):
        pass

    def reply(self, code, obj):
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(obj).encode())

    def do_POST(self):
        sent = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if sent["password"] != "pw-9":
            return self.reply(401, {"error": f"bad login {sent}"})
        self.reply(200, {"access_token": next(self.tokens), "expires_in": 3600})

    def do_GET(self):
        auth = self.headers.get("Authorization")
        FakeIMD.seen.append((self.path, self.headers.get("X-API-KEY"), auth))
        if auth != "Bearer fresh":
            return self.reply(401, {"error": "Invalid or expired JWT token", "echo": auth})
        if self.path.endswith("aws_data"):
            return self.reply(200, [{"ID": "X"}])
        self.reply(404, {"error": "no", "echo": self.headers.get("X-API-KEY")})


class Client(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = http.server.HTTPServer(("127.0.0.1", 0), FakeIMD)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.base = mock.patch.object(sources, "IMD_BASE", f"http://127.0.0.1:{cls.server.server_port}/api/")
        cls.base.start()

    @classmethod
    def tearDownClass(cls):
        cls.base.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def test_relogin_once_and_hide_secrets(self):
        with redirect_stdout(io.StringIO()) as out:
            imd = sources.IMDClient("k" * 64, "ops@example.org", "pw-9")
            self.assertEqual(json.loads(imd.get("aws_data")), [{"ID": "X"}])
            self.assertEqual([s[2] for s in FakeIMD.seen], ["Bearer expired", "Bearer fresh"])
            self.assertTrue(all(s[1] == "k" * 64 for s in FakeIMD.seen))
            with self.assertRaises(sources.SourceError) as err:
                imd.get("cityforecastloc")
            self.assertNotIn("k" * 64, str(err.exception))
            with self.assertRaises(sources.SourceError) as err:
                sources.IMDClient("k" * 64, "ops@example.org", "wrong-pw")._login()
        self.assertNotIn("wrong-pw", str(err.exception))
        self.assertNotIn("ops@example.org", str(err.exception))
        for line in out.getvalue().splitlines():
            self.assertEqual(json.loads(line)["event"], "imd_call")


class FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW


class StubS3:
    class exceptions:
        class NoSuchKey(Exception):
            pass

    def __init__(self):
        self.objects = {}

    def put_object(self, Bucket, Key, Body, **meta):
        self.objects[(Bucket, Key)] = (Body, meta)

    def get_object(self, Bucket, Key):
        if (Bucket, Key) not in self.objects:
            raise self.exceptions.NoSuchKey()
        return {"Body": io.BytesIO(self.objects[(Bucket, Key)][0])}

    def list_objects_v2(self, Bucket, Prefix):
        return {"Contents": [{"Key": key} for bucket, key in sorted(self.objects) if bucket == Bucket and key.startswith(Prefix)]}


class Main(unittest.TestCase):
    def run_main(self, s3, argv, cities):
        env = {"PUBLISH_TARGETS": "s3://prod-bucket/weather/data/,s3://pre-bucket/data/", "ARCHIVE_BUCKET": "arch",
               "IMD_API_KEY": "k", "IMD_EMAIL": "e", "IMD_PASSWORD": "p"}
        imd = mock.Mock()
        imd.get.side_effect = lambda endpoint: json.dumps(OBS if endpoint == "aws_data" else cities).encode()
        with mock.patch.dict("os.environ", env), mock.patch.dict(sys.modules, {"boto3": types.SimpleNamespace(client=lambda name: s3)}), \
                mock.patch.object(cli, "IMDClient", return_value=imd), mock.patch.object(cli, "datetime", FrozenDatetime), \
                mock.patch.object(cli, "fetch_sachet", return_value=json.dumps({"nowcastDetails": [ALERT]}).encode()), \
                redirect_stdout(io.StringIO()) as out:
            return cli.main(argv), [json.loads(line) for line in out.getvalue().splitlines()]

    def test_hourly_run_keeps_imd_private_and_publishes_alerts(self):
        s3 = StubS3()
        code, events = self.run_main(s3, ["observations", "alerts"], [])
        self.assertEqual(code, 0)
        body, meta = s3.objects[("arch", "current/latest.json")]
        self.assertEqual(meta, {"ContentType": "application/json", "CacheControl": "public, max-age=300"})
        self.assertEqual(len(json.loads(body)["stations"]), 2)
        history, meta = s3.objects[("arch", "current/history.json")]  # from the archived answers, this run's included
        self.assertEqual(meta["CacheControl"], "public, max-age=300")
        self.assertEqual(json.loads(history)["stations"]["A0AEF408"]["temp"][-1], 22.6)
        public = sorted(k for b, k in s3.objects if b != "arch")
        self.assertEqual(public, ["data/alerts.json", "weather/data/alerts.json"])
        self.assertIn(("arch", "state/alerts.json"), s3.objects)
        raw = [key for bucket, key in s3.objects if key.startswith("raw/")]
        self.assertEqual(sorted(k.split("/")[1] for k in raw), ["aws_data", "sachet"])
        self.assertEqual(json.loads(gzip.decompress(s3.objects[("arch", raw[0])][0]))[0]["ID"], "A0AEF408")
        self.assertEqual(events[-1], {"event": "done", "products": ["observations", "alerts"], "failed": []})
        # the history is the slow part (104 archive reads on a real run), so the alerts go out before it
        self.assertEqual([e["file"] for e in events if e["event"] == "published"], ["latest.json", "alerts.json", "history.json"])

    def test_probe_logs_what_imd_answers_and_writes_nothing(self):
        s3 = StubS3()
        code, events = self.run_main(s3, ["--probe", "districtwarning", "../oauth"], [CITY])
        self.assertEqual((code, [e["event"] for e in events], events[0]["endpoint"], s3.objects), (0, ["probe", "probe_failed"], "districtwarning", {}))
        self.assertIn("Station_Code", events[0]["sample"])

    def test_district_products_stay_private(self):
        s3 = StubS3()
        row = {"date_obs": "2026-12-01", "Obj_id": "513", "District": "ANJAW", "State": "ARUNACHAL PRADESH",
               "day1_distribution": "Dry", "day1_distribution_percentage": "No Rain"}
        code, events = self.run_main(s3, ["rainfall"], [row])  # one district of about 750: a partial answer
        self.assertEqual((code, [key for bucket, key in s3.objects if key.startswith("current/")]), (1, []))
        with mock.patch.object(cli, "MIN_DISTRICTS", 1):
            code, events = self.run_main(s3, ["rainfall"], [row])
        self.assertEqual((code, sorted(key for bucket, key in s3.objects if bucket != "arch")), (0, []))
        self.assertEqual(json.loads(s3.objects[("arch", "current/rainfall.json")][0])["districts"][0]["days"][0]["share"], 0)
        self.assertTrue(any(key.startswith("raw/state_district_rainfall_forecast/") for bucket, key in s3.objects))

    def test_history_skips_archived_answers_that_are_not_json(self):
        s3 = StubS3()
        for key, body in (("101500Z", b"<html>IMD is down</html>"), ("103000Z", gzip.compress(b"<html>IMD is down</html>")),
                          ("104500Z", gzip.compress(json.dumps(OBS).encode())[:40])):
            s3.put_object("arch", f"raw/aws_data/2026/12/01/{key}.json.gz", body)
        code, events = self.run_main(s3, ["observations"], [])
        self.assertEqual((code, [e["key"][-15:-8] for e in events if e["event"] == "history_skipped"]),
                         (0, ["101500Z", "103000Z", "104500Z"]))
        self.assertEqual(json.loads(s3.objects[("arch", "current/history.json")][0])["stations"]["A0AEF408"]["temp"][-1], 22.6)

    def test_partial_forecast_keeps_published_file_and_fails(self):
        s3 = StubS3()
        code, events = self.run_main(s3, ["forecast"], [CITY])
        self.assertEqual((code, events[-1]["failed"]), (1, ["forecast"]))
        self.assertNotIn(("arch", "current/forecast.json"), s3.objects)
        self.assertIn("1 cities, under 1000", [e for e in events if e["event"] == "failed"][0]["error"])
        with mock.patch.object(cli, "MIN_FORECAST_CITIES", 1):
            code, events = self.run_main(s3, ["forecast"], [CITY])
        self.assertEqual((code, len(json.loads(s3.objects[("arch", "current/forecast.json")][0])["cities"])), (0, 1))

    def test_empty_forecast_keeps_published_file_and_fails(self):
        s3 = StubS3()
        code, events = self.run_main(s3, ["forecast", "observations"], [])
        self.assertEqual(code, 1)
        self.assertNotIn(("arch", "current/forecast.json"), s3.objects)
        self.assertIn(("arch", "current/latest.json"), s3.objects)
        self.assertTrue(any(k.startswith("raw/cityforecastloc/") for _, k in s3.objects))
        self.assertEqual(events[-1]["failed"], ["forecast"])

    def test_history_failing_leaves_the_readings_published(self):
        s3 = StubS3()
        s3.list_objects_v2 = mock.Mock(side_effect=RuntimeError("listing refused"))
        code, events = self.run_main(s3, ["observations"], [])
        self.assertEqual((code, events[-1]["failed"]), (1, ["history"]))
        self.assertIn(("arch", "current/latest.json"), s3.objects)
        self.assertNotIn(("arch", "current/history.json"), s3.objects)
        with mock.patch.object(build, "history", return_value={"stations": {}}):  # nothing usable in the archive
            code, events = self.run_main(StubS3(), ["observations"], [])
        self.assertEqual((code, events[-1]["failed"]), (1, ["history"]))


if __name__ == "__main__":
    unittest.main()
