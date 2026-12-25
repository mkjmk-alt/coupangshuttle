import hashlib
import json
from copy import deepcopy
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

    def test_verified_run_is_applied_only_once_even_after_a_manual_correction(self):
        files = {f'{name.upper()}_FILE': self.root / f'{name}.json'
                 for name in ('base', 'update', 'manual', 'meta', 'changelog', 'output')}
        content = self.path.read_bytes()
        run_id = self.folder.name
        with patch.multiple(shuttle_merger, **files):
            self.assertTrue(shuttle_merger.merge_data(content, source_run_id=run_id))
            meta = json.loads(files['META_FILE'].read_text())
            self.assertEqual(meta['sourceStartedAt'], '2026-12-19 13:25')
            self.assertEqual(meta['sourceRunId'], run_id)
            self.assertEqual(meta['sourceSha256'], self.state['sha256'])
            corrected = deepcopy(self.data)
            corrected['A']['shifts']['day']['bus'][0]['Time'] = '08:12'
            for key in ('MANUAL_FILE', 'OUTPUT_FILE'):
                files[key].write_text(json.dumps(corrected))
            meta.update(lastUpdated='2026-12-20 09:00', lastManualChange='2026-12-20 09:00')
            files['META_FILE'].write_text(json.dumps(meta))
            snapshot = {p: p.read_bytes() for p in files.values()}
            self.assertFalse(shuttle_merger.merge_data(content, source_run_id=run_id))
            self.assertFalse(shuttle_merger.merge_data())
            with self.assertRaisesRegex(ValueError, '다른 원본'):
                shuttle_merger.merge_data(content + b'\n', source_run_id=run_id)
            with self.assertRaisesRegex(ValueError, '오래된'):
                shuttle_merger.merge_data(content, source_run_id='20261219_1324')
            with self.assertRaises(ValueError):
                shuttle_merger.merge_data(content, source_run_id='20261319_1325')
            self.assertEqual(snapshot, {p: p.read_bytes() for p in files.values()})
            # Identical bytes from a genuinely new run are a fresh observation.
            self.assertTrue(shuttle_merger.merge_data(content, source_run_id=run_id + '_01'))
            self.assertTrue(shuttle_merger.merge_data(content, source_run_id='20261220_1210'))
            meta = json.loads(files['META_FILE'].read_text())
            self.assertEqual(meta['sourceStartedAt'], '2026-12-20 12:10')
            self.assertEqual(meta['lastManualChange'], '2026-12-20 09:00')
            self.assertEqual(json.loads(files['OUTPUT_FILE'].read_text()), corrected)
            self.assertEqual(len(json.loads(files['CHANGELOG_FILE'].read_text())['entries']), 3)

    def test_duplicate_stops_before_any_staging_or_deployment_check(self):
        with patch.object(full_update, 'run_command') as command, \
                patch.object(full_update, 'merge_data', return_value=False) as merge:
            command.return_value.stdout = 'main\n'
            self.assertNotEqual(full_update.main(), 0)
            command.assert_called_once_with(['git', 'branch', '--show-current'])
            merge.assert_called_once_with(self.path.read_bytes(), source_run_id=self.folder.name)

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

    def test_time_history_matches_unique_stops_across_insertions_and_omits_raw_fields(self):
        previous = self.data['A']['shifts']['day']['bus']
        previous[:] = [
            dict(Order=1, Name='온수역 8번출구', Time='5:40', Address='온수동  119', Remarks='internal'),
            dict(Order=2, Name='광명사거리역', Time='05:52'),
        ]
        updated = deepcopy(self.data)
        updated['A']['shifts']['day']['bus'] = [
            dict(Order=1, Name='첫 정류장', Time='05:30'),
            dict(previous[0], Order=2, Address='온수동 119', Time='05:55'),
            dict(previous[1], Order=3, Time='06:09'),
        ]
        with patch.object(shuttle_merger, 'CHANGELOG_FILE', self.root / 'history.json'):
            entry, = shuttle_merger.build_change_log('2026-12-19 14:01', self.data, updated)['entries']
        self.assertEqual(entry['timeChanges'], [
            dict(fc='A', shift='day', route='bus', name='온수역 8번출구', previous='05:40', current='05:55'),
            dict(fc='A', shift='day', route='bus', name='광명사거리역', previous='05:52', current='06:09'),
        ])
        self.assertNotIn('timeChangesTruncated', entry)
        self.assertEqual(entry['stats'], shuttle_merger.summarize_data_changes(self.data, updated)['stats'])

    def test_time_history_excludes_ambiguous_or_unverified_changes(self):
        original, = self.data['A']['shifts']['day']['bus']
        changed = dict(original, Time='08:10')
        for stops in (
            [dict(changed, Name='replacement')],
            [dict(changed, Address='different place')],
            [changed, dict(changed, Order=2, Time='08:30')],
            [dict(changed, Time='08:60')],
            [dict(changed, timeNeedsCheck=True)],
            [dict(changed, Time='8:01')],
        ):
            updated = {'A': {'shifts': {'day': {'bus': stops}, 'night': {'bus': [changed]}}}}
            with self.subTest(stops=stops):
                self.assertEqual(shuttle_merger.collect_time_changes(self.data, updated), [])
                self.assertEqual(shuttle_merger.collect_time_changes(updated, self.data), [])

    def test_time_history_suppresses_return_numbering_but_keeps_midnight_timetables(self):
        def route(times):
            stops = [dict(Order=i + 1, Name='역' + str(i), Time=t) for i, t in enumerate(times)]
            return {'A': {'shifts': {'오후조(퇴근만 운행)': {'bus': stops}}}}

        timetable = route(['23:55', '00:05', '00:20', '00:30'])
        for first in (0, 1):
            fake = route([f'00:0{i + first}' for i in range(4)])
            self.assertEqual(shuttle_merger.collect_time_changes(timetable, fake), [])
            self.assertEqual(shuttle_merger.collect_time_changes(fake, timetable), [])
        changed = route(['00:00', '00:05', '00:20', '00:30'])
        row, = shuttle_merger.collect_time_changes(timetable, changed)
        self.assertEqual((row['previous'], row['current']), ('23:55', '00:00'))

    def test_time_detail_limit_keeps_the_full_change_counts(self):
        stops = self.data['A']['shifts']['day']['bus']
        stops.append(dict(Order=2, Name='next', Time='08:10'))
        updated = deepcopy(self.data)
        for stop in updated['A']['shifts']['day']['bus']:
            stop['Time'] = stop['Time'].replace('08:', '09:')
        with patch.multiple(shuttle_merger, CHANGELOG_FILE=self.root / 'history.json', MAX_TIME_CHANGES=1):
            entry, = shuttle_merger.build_change_log('2026-12-19 14:01', self.data, updated)['entries']
        self.assertEqual(entry['stats']['stopsChanged'], 2)
        self.assertEqual(len(entry['timeChanges']), 1)
        self.assertTrue(entry['timeChangesTruncated'])

    def test_distant_minute_return_stops_are_not_compared_in_either_direction(self):
        raw = [dict(Name=f'역{i}' if i else '출발 센터', Order=i + 1, Time=f'05:2{i}',
                    Address='안성', Latitude=37 + 0.3 * bool(i), Longitude=127) for i in range(4)]
        fixed = [dict(stop, Time=f'06:0{i}') for i, stop in enumerate(raw)]
        fixed[1].update(Name='수정역', Time='05:21')
        args = ('A', '오후조(퇴근만운행)', '병점')
        self.assertEqual(shuttle_merger.collect_route_changes(*args, raw, fixed), ([], []))
        self.assertEqual(shuttle_merger.collect_route_changes(*args, fixed, raw), ([], []))
        close = [dict(stop, Latitude=37 + i/1000) for i, stop in enumerate(raw)]
        self.assertFalse(shuttle_merger._return_time_issue('퇴근편도', '병점', close))
        self.assertFalse(shuttle_merger._return_time_issue('출근', '병점', raw))

    def test_planned_return_minute_sequence_with_impossible_speed(self):
        raw = [dict(Name='출발 센터' if i == 0 else f'정류장{i}', Time=f'12:5{i}',
                    Latitude=37.5 + i * 0.02, Longitude=126.7) for i in range(4)]
        shift = '주간숏_(퇴근편도)'
        route = '부평_(운행 예정)'
        self.assertTrue(shuttle_merger._return_time_issue(shift, route, raw))
        self.assertFalse(shuttle_merger._return_time_issue(shift, '부평', raw))
        self.assertFalse(shuttle_merger._return_time_issue('주간조', route, raw))
        self.assertFalse(shuttle_merger._return_time_issue(shift, route, [dict(s, Latitude=37.5) for s in raw]))
        raw[-1]['Time'] = '13:10'
        self.assertFalse(shuttle_merger._return_time_issue(shift, route, raw))

    def test_return_midnight_and_route_only_markers_are_not_published_as_changes(self):
        actual = [dict(Order=i, Name='역' + str(i), Time=f'23:0{i}', Address='주소') for i in range(1, 5)]
        midnight = [dict(stop, Time='00:00') for stop in actual[:2]]
        sequence = [dict(stop, Time=f'00:0{i}') for i, stop in enumerate(actual)]
        for shift, route in [('오후조', '버스(퇴근 편도)'), ('퇴근만 운행', '일반')]:
            for fake in [midnight, sequence]:
                verified = actual[:len(fake)]
                for before, after in [(verified, fake), (fake, verified), (fake, [dict(s, Name='수정') for s in fake])]:
                    self.assertEqual(shuttle_merger.collect_route_changes('A', shift, route, before, after), ([], []))
        times, _ = shuttle_merger.collect_route_changes('A', '주간조', '일반', actual[:2], midnight)
        self.assertEqual(len(times), 2)

    def test_boarding_instructions_match_only_a_unique_order_address_and_time(self):
        old = dict(Order=2, Name='버스정류장 10m앞', Address='합정동  977', Latitude='36.989948', Time='7:18')
        new = dict(old, Order='2', Name='버스정류장 10m뒤', Address='합정동 977', Latitude='36.989853', Time='07:18')
        before = {'ANS8': {'shifts': {'주간조': {'평택/안성공도': [old]}}}}
        after = {'ANS8': {'shifts': {'주간조': {'평택/안성공도': [new]}}}}
        with patch.object(shuttle_merger, 'CHANGELOG_FILE', self.root / 'history.json'):
            entry, = shuttle_merger.build_change_log('2026-12-19 14:01', before, after)['entries']
        self.assertEqual(entry['timeChanges'], [])
        self.assertEqual(entry['boardingChanges'], [
            dict(fc='ANS8', shift='주간조', route='평택/안성공도', order=2, time='07:18',
                 previous=old['Name'], current=new['Name'])
        ])
        for stops in (
            [dict(new, Name='버스 정류장 10m 앞')], [dict(new, Address='다른 주소')], [dict(new, Time='07:19')],
            [dict(new, Order=3)], [dict(new, timeNeedsCheck=True)], [new, new], [dict(new, Name='')],
        ):
            for prior, next_stops in [([old], stops), (stops, [old])]:
                _, boarding = shuttle_merger.collect_route_changes('A', 'day', 'r', prior, next_stops)
                self.assertEqual(boarding, [])
        limited = {}
        with patch.object(shuttle_merger, 'MAX_TIME_CHANGES', 1):
            shuttle_merger.attach_time_changes(limited, [], entry['boardingChanges'] * 2)
        self.assertEqual(limited['boardingChanges'], entry['boardingChanges'])
        self.assertTrue(limited['boardingChangesTruncated'])
        self.assertNotIn('timeChangesTruncated', limited)

    def test_history_byte_limit_keeps_complete_unicode_records(self):
        change = dict(fc='A', shift='주간조', route='청주', name='출발', previous='07:25', current='07:30')
        entry = {}
        with patch.object(shuttle_merger, 'MAX_TIME_CHANGE_BYTES', 512):
            shuttle_merger.attach_time_changes(entry, [change, dict(change, name='위치' * 100)])
        self.assertEqual(entry['timeChanges'], [change])
        self.assertTrue(entry['timeChangesTruncated'])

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
        meta = data / 'shuttle_meta.json'
        source = dict(sourceRunId=self.folder.name, sourceStartedAt='2026-12-19 13:25',
                      sourceSha256=self.state['sha256'], lastAutoDeploy='2026-12-19 14:01')
        meta.write_text(json.dumps(source))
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
        updated_meta = json.loads(meta.read_text())
        self.assertEqual({key: updated_meta[key] for key in source}, source)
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
