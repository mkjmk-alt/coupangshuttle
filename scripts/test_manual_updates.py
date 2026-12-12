import tempfile
import unittest
from pathlib import Path

from apply_manual_queue import apply_queue, load_json, write_json
from shuttle_merger import merge_stops


class ManualUpdateTest(unittest.TestCase):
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
            self.assertTrue((queue / "conflicts/1.json").exists())
            self.assertEqual(len(load_json(data_dir / "shuttle_changelog.json", {})["entries"]), 1)
            self.assertEqual(apply_queue(root), 0)


if __name__ == "__main__":
    unittest.main()
