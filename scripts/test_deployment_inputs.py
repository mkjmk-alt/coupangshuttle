import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import full_update
import shuttle_merger


class DeploymentInputTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(full_update, 'SOURCE_BASE_DIR', str(self.root)))
        self.folder = self.root / '20261219_1325'
        self.folder.mkdir()
        self.path = self.folder / 'shuttle_data_20261219_1325.json'
        self.data = {'A': {'code': 'A', 'center': {}, 'shifts': {'day': {'bus': [
            {'Order': 1, 'Name': 'station', 'Time': '08:01'},
        ]}}}}
        self.path.write_text(json.dumps(self.data))
        self.state = {
            "ready": True, "folder": self.folder.name, "fresh": ["A"],
            "failed": {}, "unregistered": ["B"], "catalog": {"A": 1, "B": 2},
            "limited": False, "sha256": hashlib.sha256(self.path.read_bytes()).hexdigest(),
        }
        self.save_state()

    def save_state(self):
        for p in [self.root / 'latest_extraction.json', self.folder / 'extraction.json']:
            p.write_text(json.dumps(self.state))

    def test_newer_untracked_files_do_not_override_manifest(self):
        other = self.root / '20261219_1400'
        other.mkdir()
        (other / 'shuttle_data_20261219_1400.json').write_text('{}')
        self.assertEqual(Path(full_update.get_latest_shuttle_json()), self.path)

    def test_partial_or_damaged_input_cannot_be_selected(self):
        for key, value in [('ready', False), ('ready', 'false'), ('failed', {'A': 'offline'}),
                           ('failed', None), ('limited', True), ('limited', None), ('fresh', []),
                           ('fresh', 'A'), ('fresh', ['A', 'A']), ('catalog', ['A', 'B']),
                           ('sha256', 'invalid')]:
            with self.subTest(change=key):
                old = self.state[key]
                self.state[key] = value
                self.save_state()
                with self.assertRaises(full_update.UpdateError):
                    full_update.get_latest_shuttle_json()
                self.state[key] = old

    def test_merge_cannot_erase_centers_or_publish_an_empty_timetable(self):
        files = {f'{name.upper()}_FILE': self.root / f'{name}.json'
                 for name in ('base', 'update', 'manual', 'meta', 'changelog', 'output')}
        before = json.dumps({**self.data, 'B': dict(self.data['A'], code='B')})
        files['OUTPUT_FILE'].write_text(before)
        with patch.multiple(shuttle_merger, **files):
            for content in ({}, self.data, {**self.data, 'B': {'code': 'B', 'shifts': {}}}):
                with self.subTest(data=content):
                    files['UPDATE_FILE'].write_text(json.dumps(content))
                    with self.assertRaises(ValueError):
                        shuttle_merger.merge_data()
                    self.assertEqual(files['OUTPUT_FILE'].read_text(), before)
                    self.assertFalse(files['META_FILE'].exists())

    def test_manual_correction_updates_both_segments_and_keeps_notices(self):
        files = {f'{name.upper()}_FILE': self.root / f'{name}.json'
                 for name in ('base', 'update', 'manual', 'meta', 'changelog', 'output')}
        stops = self.data['A']['shifts']['day']['bus']
        stops[:] = [dict(Order=i+1, Name=f'stop{i}', Time=f'07:{i*5:02}',
                         Latitude=37 + i/100, Longitude=127, **{'Distance (km)': 9000})
                    for i in range(3)]
        stops[1]['Longitude'] = 12
        for key in ('BASE_FILE', 'UPDATE_FILE'):
            files[key].write_text(json.dumps(self.data))
        stops[1]['Longitude'] = 127
        stops[1]['Remarks'] = '참고 위치 · 안내를 확인하세요.'
        stops[2]['Remarks'] = '현실 불가능한 속도 (시속 62000km/h 예상)'
        files['MANUAL_FILE'].write_text(json.dumps(self.data))
        with patch.multiple(shuttle_merger, **files):
            shuttle_merger.merge_data()
        result = json.loads(files['OUTPUT_FILE'].read_text())['A']['shifts']['day']['bus']
        self.assertEqual([s['Distance (km)'] for s in result], [0, 1.11, 1.11])
        self.assertEqual(result[1]['Remarks'], stops[1]['Remarks'])
        self.assertIn('37.01,127', result[1]['Kakao Map'])
        self.assertNotIn('속도', result[2]['Remarks'])

    def test_no_derived_link_change_can_erase_manual_location(self):
        base = dict(Order=1, Name='Station', Latitude=37, Longitude=127, **{'Kakao Map': 'old'})
        manual = dict(base, Longitude=128, Remarks='확인된 위치')
        update = dict(base, **{'Kakao Map': 'regenerated'})
        final, = shuttle_merger.merge_stops([base], [update], [manual])
        self.assertEqual(final['Longitude'], 128)
        self.assertEqual(final['Remarks'], '확인된 위치')

    def test_admin_queue_refreshes_distances_and_is_idempotent(self):
        from apply_manual_queue import apply_queue
        queue = self.root / "manual_queue"
        data = self.root / "public/data"
        queue.mkdir()
        data.mkdir(parents=True)
        path = data / "shuttle_data.json"
        stops = self.data['A']['shifts']['day']['bus']
        stops[:] = [dict(Order=i+1, Name=f'stop{i}', Time=f'07:{i*5:02}',
                         Latitude=37+i/100, Longitude=127, **{'Distance (km)': 9000})
                    for i in range(3)]
        path.write_text(json.dumps(self.data))
        change = dict(fc="A", shift="day", route="bus", previousStops=stops,
                      stops=[stops[0], dict(stops[1], Latitude='', Longitude=''), stops[2]])
        for i in range(2):
            (queue / f'{i}.json').write_text(json.dumps(dict(changes=[change])))
        apply_queue(self.root)
        result = json.loads(path.read_text())['A']['shifts']['day']['bus']
        self.assertEqual([s['Distance (km)'] for s in result], [0, 0, 0])
        self.assertFalse(result[1]['Kakao Map'])
        self.assertFalse((queue / 'conflicts/1.json').exists())

    def test_failed_map_transaction_keeps_update_data_metadata_and_baseline(self):
        files = {f'{name.upper()}_FILE': self.root / f'{name}.json'
                 for name in ('base', 'update', 'manual', 'meta', 'changelog', 'output')}
        for name, path in files.items():
            path.write_text(json.dumps({} if name in ('META_FILE', 'CHANGELOG_FILE', 'MANUAL_FILE') else self.data))
        initial = {path: path.read_bytes() for path in files.values()}
        self.data['A']['shifts']['day']['bus'][0]['Name'] = 'changed'
        original = shuttle_merger.os.replace

        def fail_metadata(src, dest):
            if Path(dest) == files['META_FILE'] and 'backup' not in str(src):
                raise OSError("no space")
            return original(src, dest)

        with patch.multiple(shuttle_merger, **files):
            with patch.object(shuttle_merger.os, 'replace', side_effect=fail_metadata):
                with self.assertRaises(OSError):
                    shuttle_merger.merge_data(json.dumps(self.data).encode())
            self.assertEqual(initial, {path: path.read_bytes() for path in files.values()})
            with self.assertRaises(ValueError):
                shuttle_merger.merge_data(b'{}')
            self.assertEqual(initial, {path: path.read_bytes() for path in files.values()})

    def test_selected_run_can_be_used_even_when_working_directory_is_different(self):
        files = {f'{name.upper()}_FILE': self.root / f'{name}.json'
                 for name in ('base', 'update', 'manual', 'meta', 'changelog', 'output')}
        with patch.multiple(shuttle_merger, **files):
            shuttle_merger.merge_data(self.path.read_bytes())
        for name in ('UPDATE_FILE', 'BASE_FILE', 'OUTPUT_FILE'):
            self.assertEqual(json.loads(files[name].read_text()), self.data)

    def test_deployable_assets_have_a_maximum_size(self):
        files = {f'{name.upper()}_FILE': self.root / f'{name}.json'
                 for name in ('base', 'update', 'manual', 'meta', 'changelog', 'output')}
        with patch.multiple(shuttle_merger, **files):
            with patch.object(shuttle_merger, 'MAX_ASSET_BYTES', 10):
                with self.assertRaises(ValueError):
                    shuttle_merger.merge_data(self.path.read_bytes())
            self.assertFalse(any(path.exists() for path in files.values()))
