import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import shuttle_merger
from apply_manual_queue import apply_queue, load_json, write_json
from shuttle_merger import merge_stops


class ManualUpdateTest(unittest.TestCase):
    def test_non_overlapping_time_edits_stay_together(self):
        base = [{"Order": 1, "Name": "A", "Time": "06:10"},
                {"Order": 2, "Name": "B", "Time": "06:20"},
                {"Order": 3, "Name": "C", "Time": "06:30"}]
        edited = [dict(base[0], Time="06:12"), dict(base[1], Time="06:22"), base[2]]
        updated = [*base[:2], dict(base[2], Time="06:31")]
        self.assertEqual(merge_stops(base, updated, edited), [*edited[:2], updated[2]])

    def test_merge_does_not_worsen_an_existing_reversal(self):
        base = [{"Order": 1, "Name": "A", "Time": "06:15"},
                {"Order": 2, "Name": "B", "Time": "07:40"}]
        edited = [dict(base[0], Time="07:30"), base[1]]
        updated = [base[0], dict(base[1], Time="06:14")]
        self.assertEqual(merge_stops(base, updated, edited), updated)

    def test_official_schedule_change_cannot_inherit_a_stale_first_departure(self):
        base = [{"Order": 1, "Name": "A", "Time": "06:15"},
                {"Order": 2, "Name": "B", "Time": "07:40"}]
        edited = [dict(base[0], Time="07:30", Address="확인한 주소"), base[1]]
        updated = [base[0], dict(base[1], Time="06:23")]
        self.assertEqual(merge_stops(base, updated, edited),
                         [dict(base[0], Address="확인한 주소"), updated[1]])
        self.assertEqual(edited[0]["Time"], "07:30")
        self.assertNotIn("Address", base[0])

    def test_official_change_cannot_split_an_older_whole_route_schedule(self):
        base = [{"Order": 1, "Name": "A", "Time": "06:50"},
                {"Order": 2, "Name": "B", "Time": "07:00"}]
        edited = [dict(base[0], Time="06:40"), dict(base[1], Time="06:49")]
        updated = [base[0], dict(base[1], Time="06:55")]
        self.assertEqual(merge_stops(base, updated, edited), updated)
        # An unrelated photo edit does not change departure times.
        photo = [base[0], dict(base[1], **{"Image URL": "https://example.test/photo"})]
        result = merge_stops(base, photo, edited)
        self.assertEqual([stop["Time"] for stop in result], ["06:40", "06:49"])
        self.assertEqual(result[1]["Image URL"], photo[1]["Image URL"])

    def test_midnight_crossing_keeps_a_valid_single_departure_correction(self):
        base = [{"Order": 1, "Name": "A", "Time": "23:50"},
                {"Order": 2, "Name": "B", "Time": "00:10"}]
        edited = [dict(base[0], Time="23:45"), base[1]]
        updated = [base[0], dict(base[1], Time="00:05")]
        self.assertEqual(merge_stops(base, updated, edited), [edited[0], updated[1]])

    def test_location_correction_survives_photo_change_but_not_official_move(self):
        stop = {"Order": 1, "Name": "A", "Time": "07:00", "Latitude": "1", "Longitude": "1"}
        edited = dict(stop, Latitude="37.5", Longitude="126.8", Address="확인한 주소")
        photo = dict(stop, **{"Image URL": "https://example.test/photo"})
        self.assertEqual(merge_stops([stop], [photo], [edited]),
                         [dict(edited, **{"Image URL": photo["Image URL"]})])
        moved = dict(stop, Latitude="37.6", Longitude="126.9")
        self.assertEqual(merge_stops([stop], [moved], [edited]), [moved])

    def test_refresh_preserves_corrections_and_compact_downloads(self):
        with tempfile.TemporaryDirectory() as tmp:
            files = {f'{name.upper()}_FILE': Path(tmp) / f'shuttle_{name}.json'
                     for name in ('base', 'update', 'manual', 'meta', 'changelog', 'output')}
            original = {"FC": {"code": "FC", "center": {}, "shifts": {"조": {"노선": [
                {"Name": "출발", "Order": 1, "Time": "07:00"},
            ]}}}}
            correction = {"FC": {"code": "FC", "center": {}, "shifts": {"조": {"노선": [
                {"Name": "출발", "Order": 1, "Time": "06:20"},
            ]}}}}
            write_json(files['BASE_FILE'], original)
            write_json(files['UPDATE_FILE'], original)
            write_json(files['MANUAL_FILE'], correction)
            with patch.multiple(shuttle_merger, **files):
                shuttle_merger.merge_data()
            expected = json.dumps(correction, ensure_ascii=False, separators=(',', ':'))
            self.assertEqual(files['OUTPUT_FILE'].read_text(encoding='utf-8').strip(), expected)

    def test_unchanged_official_route_keeps_full_manual_edit(self):
        official = [{"Order": 1, "Name": "A", "Time": "07:00"}]
        edited = [{"Order": 1, "Name": "B", "Time": "07:10"}]
        self.assertEqual(merge_stops(official, official, edited), edited)
        self.assertEqual(merge_stops(official, official, []), [])
        self.assertEqual(merge_stops(official, official, None), official)
        changed = [{"Order": 1, "Name": "A", "Time": "07:05"}]
        self.assertEqual(merge_stops(official, changed, edited), changed)

    def test_stale_batch_cannot_overwrite_newer_data_or_block_next_batch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / "public/data"
            data_dir.mkdir(parents=True)
            queue = root / "manual_queue"
            queue.mkdir()
            original = [{"Name": "A", "Order": 1, "Time": "07:00"}]
            updated = [{"Name": "A", "Order": 1, "Time": "07:45"}]
            data_file = data_dir / "shuttle_data.json"
            write_json(data_file, {"FC": {"shifts": {"day": {"r1": original, "r2": updated, "r3": original}}}})
            patch = {"fc": "FC", "shift": "day", "route": "r1", "previousStops": original, "stops": updated}
            stale = dict(patch, route="r2", stops=[])
            write_json(queue / "1.json", {"changes": [patch, stale]})
            for file in ["2.json", "3.json"]:
                write_json(queue / file, {"changes": [dict(patch, route="r3")]})

            apply_queue(root)
            routes = load_json(data_file, {})["FC"]["shifts"]["day"]
            self.assertEqual(routes, {"r1": original, "r2": updated, "r3": updated})
            self.assertEqual(len(data_file.read_text(encoding='utf-8').splitlines()), 1)
            self.assertTrue((queue / "conflicts/1.json").exists())
            entry, = load_json(data_dir / "shuttle_changelog.json", {})["entries"]
            self.assertEqual(entry["timeChanges"], [
                dict(fc="FC", shift="day", route="r3", name="A", previous="07:00", current="07:45")
            ])
            self.assertEqual(entry["stopChanges"][0]["before"], original[0])
            self.assertEqual(entry["stopChanges"][0]["after"], updated[0])
            self.assertEqual(apply_queue(root), 0)

    def test_queue_time_changes_only_reflect_the_published_batch(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / "public/data"
            data_dir.mkdir(parents=True)
            queue = root / "manual_queue"
            queue.mkdir()
            original = [{"Name": "정류장", "Order": 1, "Time": "07:00"}]
            write_json(data_dir / "shuttle_data.json", {
                "FC": {"shifts": {"day": {"r1": original, "r2": original}}}
            })
            changes = [
                {"fc": "FC", "shift": "day", "route": route, "stops": [dict(original[0], Time=value)]}
                for route, value in (("r1", "07:10"), ("r1", "07:20"), ("r2", "07:05"), ("r2", "07:00"))
            ]
            write_json(queue / "1.json", {"changes": changes})
            self.assertEqual(apply_queue(root), 1)
            entry, = load_json(data_dir / "shuttle_changelog.json", {})["entries"]
            self.assertEqual(entry["timeChanges"], [
                dict(fc="FC", shift="day", route="r1", name="정류장", previous="07:00", current="07:20")
            ])
            self.assertEqual(len(entry["stopChanges"]), 4)

    def test_queue_matches_published_boarding_instructions_and_ignores_whitespace(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data_dir = root / "public/data"
            data_dir.mkdir(parents=True)
            queue = root / "manual_queue"
            queue.mkdir()
            original = dict(Name="정류장 10m앞", Order=1, Time="07:18", Address="합정동 977")
            write_json(data_dir / "shuttle_data.json", {
                "FC": {"shifts": {"day": {"r1": [original], "r2": [original]}}}
            })
            changes = [
                {"fc": "FC", "shift": "day", "route": route, "stops": [dict(original, Name=value)]}
                for route, value in (("r1", "정류장 옆"), ("r1", "정류장 10m뒤"), ("r2", "정류장 10m 앞"))
            ]
            write_json(queue / "1.json", {"changes": changes})
            self.assertEqual(apply_queue(root), 1)
            entry, = load_json(data_dir / "shuttle_changelog.json", {})["entries"]
            self.assertEqual(entry["timeChanges"], [])
            self.assertEqual(entry["boardingChanges"], [
                dict(fc="FC", shift="day", route="r1", order=1, time="07:18",
                     previous="정류장 10m앞", current="정류장 10m뒤")
            ])


if __name__ == "__main__":
    unittest.main()
