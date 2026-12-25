import datetime
import hashlib
import math
from urllib.parse import quote
import json
import os
import re
import shutil
import tempfile
import uuid
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[1] / 'public' / 'data'
MAX_ASSET_BYTES = 25 * 1024 * 1024
BASE_FILE = DATA_DIR / 'shuttle_base.json'
UPDATE_FILE = DATA_DIR / 'shuttle_update.json'
MANUAL_FILE = DATA_DIR / 'shuttle_manual.json'
OUTPUT_FILE = DATA_DIR / 'shuttle_data.json'
META_FILE = DATA_DIR / 'shuttle_meta.json'
CHANGELOG_FILE = DATA_DIR / 'shuttle_changelog.json'
MAX_CHANGE_LOG_ENTRIES = 100
MAX_TIME_CHANGES = 500
# Reserve space for the original summaries, route lists and manual edits.
MAX_TIME_CHANGE_BYTES = 160 * 1024

def load_json(path):
    if not os.path.exists(path):
        return {}
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)

def get_stop_key(stop):
    # Unique key for a stop within a route
    return f"{stop.get('Order')}_{stop.get('Name')}"

def empty_change_stats():
    return {
        "centersAdded": 0,
        "centersRemoved": 0,
        "centersChanged": 0,
        "routesAdded": 0,
        "routesRemoved": 0,
        "routesChanged": 0,
        "stopsAdded": 0,
        "stopsRemoved": 0,
        "stopsChanged": 0,
    }

def count_stop_changes(before_stops, after_stops, stats):
    before_by_key = {get_stop_key(stop): stop for stop in before_stops}
    after_by_key = {get_stop_key(stop): stop for stop in after_stops}

    for key in set(before_by_key) | set(after_by_key):
        before_stop = before_by_key.get(key)
        after_stop = after_by_key.get(key)
        if before_stop is None:
            stats["stopsAdded"] += 1
        elif after_stop is None:
            stats["stopsRemoved"] += 1
        elif before_stop != after_stop:
            stats["stopsChanged"] += 1

def summarize_data_changes(before, after):
    stats = empty_change_stats()
    affected_centers = set()
    affected_routes = []

    for fc in set(before) | set(after):
        before_fc = before.get(fc)
        after_fc = after.get(fc)

        if before_fc is None:
            stats["centersAdded"] += 1
            affected_centers.add(fc)
        elif after_fc is None:
            stats["centersRemoved"] += 1
            affected_centers.add(fc)
        elif before_fc.get("center", {}) != after_fc.get("center", {}):
            stats["centersChanged"] += 1
            affected_centers.add(fc)

        before_shifts = (before_fc or {}).get("shifts", {})
        after_shifts = (after_fc or {}).get("shifts", {})
        for shift in set(before_shifts) | set(after_shifts):
            before_routes = before_shifts.get(shift, {})
            after_routes = after_shifts.get(shift, {})

            for route in set(before_routes) | set(after_routes):
                before_exists = route in before_routes
                after_exists = route in after_routes
                before_stops = before_routes.get(route, [])
                after_stops = after_routes.get(route, [])
                change = None

                if not before_exists and after_exists:
                    stats["routesAdded"] += 1
                    change = "added"
                elif before_exists and not after_exists:
                    stats["routesRemoved"] += 1
                    change = "removed"
                elif before_stops != after_stops:
                    stats["routesChanged"] += 1
                    change = "changed"

                if change:
                    affected_centers.add(fc)
                    if len(affected_routes) < 100:
                        affected_routes.append({
                            "fc": fc,
                            "shift": shift,
                            "route": route,
                            "change": change,
                        })
                    count_stop_changes(before_stops, after_stops, stats)

    center_count = (
        stats["centersAdded"]
        + stats["centersRemoved"]
        + stats["centersChanged"]
    )
    route_count = (
        stats["routesAdded"]
        + stats["routesRemoved"]
        + stats["routesChanged"]
    )
    stop_count = (
        stats["stopsAdded"]
        + stats["stopsRemoved"]
        + stats["stopsChanged"]
    )
    summary_parts = []
    if center_count:
        summary_parts.append(f"센터 {center_count}개")
    if route_count:
        summary_parts.append(f"노선 {route_count}개")
    if stop_count:
        summary_parts.append(f"정류장 {stop_count}개")

    return {
        "stats": stats,
        "affectedCenters": sorted(affected_centers),
        "affectedRoutes": affected_routes,
        "summary": (
            f"{' · '.join(summary_parts)} 변경"
            if summary_parts
            else "데이터 변경 없음"
        ),
    }

def build_change_log(timestamp, before, after):
    changes = summarize_data_changes(before, after)
    change_log = load_json(CHANGELOG_FILE)
    if not isinstance(change_log, dict):
        change_log = {}
    entries = change_log.get("entries", [])
    if not isinstance(entries, list):
        entries = []

    entry = {
        "id": str(uuid.uuid4()),
        "timestamp": timestamp,
        "source": "automatic",
        "action": "auto_deploy",
        "summary": changes["summary"],
        "stats": changes["stats"],
        "affectedCenters": changes["affectedCenters"],
        "affectedRoutes": changes["affectedRoutes"],
    }
    attach_time_changes(entry, *collect_timetable_changes(before, after))
    change_log["entries"] = [entry, *entries][:MAX_CHANGE_LOG_ENTRIES]

    return change_log


def departure_minutes(stop):
    match = re.fullmatch(r'([01]?\d|2[0-3]):([0-5]\d)', str(stop.get('Time', '')).strip())
    return int(match[1]) * 60 + int(match[2]) if match else None


def _return_time_issue(shift, route, stops):
    # Same full-route guard as shared/passengerStops.mjs, on both snapshots.
    if len(stops) < 2:
        return False
    name = route or stops[0].get('route') or stops[0].get('Route Name') or ''
    if not any(re.search(r'퇴근\s*(?:편도|만\s*운행)', str(label)) for label in (shift, name)):
        return False
    times = [departure_minutes(stop) for stop in stops]
    if all(time == 0 for time in times):
        return True
    start = times[0]
    if len(stops) < 4 or start is None or any(
            time != (start + index) % 1440 for index, time in enumerate(times)):
        return False
    if start <= 1 and start + len(stops) <= 60:
        return True
    if '센터' not in str(stops[0].get('Name') or ''):
        return False
    planned = any(re.search(r'운행\s*예정', str(label)) for label in (shift, name))
    for a, b in zip(stops, stops[1:]):
        km = segment_km(coordinates(a), coordinates(b))
        if km >= 20 or (planned and km * 60 > 100):
            return True
    return False


def _clean(value):
    return ' '.join(value.split()) if isinstance(value, str) else ''


def _unique_stops(stops):
    # Stop order can shift after an insertion. Repeated visits have no stable identity.
    indexed = {}
    for stop in stops:
        name = _clean(stop.get('Name'))
        if name and not name.isdecimal():
            indexed[name] = None if name in indexed else stop
    return indexed


def _unique_orders(stops):
    indexed = {}
    for stop in stops:
        raw = str(stop.get('Order', '')).strip()
        if re.fullmatch(r'[0-9]{1,15}', raw) and int(raw) > 0:
            order = int(raw)
            indexed[order] = None if order in indexed else stop
    return indexed


def collect_route_changes(fc, shift, route, previous_stops, current_stops):
    if (not previous_stops or not current_stops or previous_stops == current_stops
            or _return_time_issue(shift, route, previous_stops) or _return_time_issue(shift, route, current_stops)):
        return [], []
    previous = _unique_stops(previous_stops)
    changes = []
    for name, new in _unique_stops(current_stops).items():
        old = previous.get(name)
        if (not old or not new or old.get('timeNeedsCheck') or new.get('timeNeedsCheck')
                or _clean(old.get('Address')) != _clean(new.get('Address'))):
            continue
        start, end = departure_minutes(old), departure_minutes(new)
        if start is None or end is None or start == end:
            continue
        changes.append({
            'fc': fc, 'shift': shift, 'route': route, 'name': name,
            'previous': f'{start // 60:02}:{start % 60:02}',
            'current': f'{end // 60:02}:{end % 60:02}',
        })
    # A revised pickup description can come with a small coordinate correction.
    # Compare a unique order, a known matching address and an unchanged clock.
    previous_by_order = _unique_orders(previous_stops)
    boarding = []
    for order, new in _unique_orders(current_stops).items():
        old = previous_by_order.get(order)
        if not old or not new or old.get('timeNeedsCheck') or new.get('timeNeedsCheck'):
            continue
        address = _clean(new.get('Address'))
        time = departure_minutes(new)
        if (not address or address != _clean(old.get('Address'))
                or time is None or time != departure_minutes(old)):
            continue
        before, after = _clean(old.get('Name')), _clean(new.get('Name'))
        if (not before or not after or before.isdecimal() or after.isdecimal()
                or before.replace(' ', '') == after.replace(' ', '')):
            continue
        boarding.append({
            'fc': fc, 'shift': shift, 'route': route, 'order': order,
            'time': f'{time // 60:02}:{time % 60:02}', 'previous': before, 'current': after,
        })
    return changes, boarding


def collect_timetable_changes(before, after):
    """Follow the new timetable's route and stop order, independent of the summary limit."""
    changes, boarding = [], []
    for fc, center in after.items():
        previous = before.get(fc, {}).get('shifts', {})
        for shift, routes in center.get('shifts', {}).items():
            for route, stops in routes.items():
                times, descriptions = collect_route_changes(
                    fc, shift, route, previous.get(shift, {}).get(route, []), stops
                )
                changes.extend(times)
                boarding.extend(descriptions)
    return changes, boarding


def collect_time_changes(before, after):
    return collect_timetable_changes(before, after)[0]


def attach_time_changes(entry, changes, boarding=()):
    # Account for nested indentation and multibyte names at the public file's actual depth.
    remaining = MAX_TIME_CHANGE_BYTES
    for key, rows in [('timeChanges', changes), ('boardingChanges', boarding)]:
        limited = []
        for item in rows[:MAX_TIME_CHANGES]:
            size = len(encoded({'entries': [{key: [item]}]}))
            if size > remaining:
                break
            remaining -= size
            limited.append(item)
        entry[key] = limited
        if len(limited) < len(rows):
            entry[key + 'Truncated'] = True


def has_new_timing_issue(stops, previous):
    # The official and combined lists have the same stop order.
    before = None
    last_changed = False
    for stop, original in zip(stops, previous):
        current = departure_minutes(stop)
        changed = stop.get('Time') != original.get('Time')
        if current is None:
            if changed:
                return True
        elif before is not None and current < before and (changed or last_changed):
            if not (before >= 18 * 60 and current < 6 * 60):
                return True
        before, last_changed = current, changed
    return False


def route_schedule(stops):
    return [(get_stop_key(stop), stop.get('Time')) for stop in stops]


def merge_stops(base_stops, update_stops, manual_stops):
    # A full route edit can include renamed, inserted, or removed stops.
    if manual_stops is None:
        return update_stops
    if update_stops == base_stops:
        return manual_stops

    base_dict = {get_stop_key(s): s for s in base_stops}
    manual_dict = {get_stop_key(s): s for s in manual_stops}
    
    # Keep a location and its directions together, even when just the photo changed.
    location_fields = ('Latitude', 'Longitude', 'Address')
    final_stops = []
    for stop in update_stops:
        key = get_stop_key(stop)
        base_match = base_dict.get(key)
        manual_match = manual_dict.get(key)
        
        if not base_match or not manual_match:
            final_stops.append(stop)
            continue
        merged = dict(stop)
        moved = any(base_match.get(k) != stop.get(k) for k in location_fields)
        for field, value in manual_match.items():
            if moved and field in (*location_fields, 'Naver Map', 'Kakao Map', 'Distance (km)', 'Remarks'):
                continue
            if base_match.get(field) == stop.get(field) and base_match.get(field) != value:
                merged[field] = value
        final_stops.append(merged)

    # Applying only part of an old timetable can put departure after the next stop.
    # Independent edits such as an address must survive the schedule change.
    if route_schedule(base_stops) != route_schedule(update_stops):
        merged_times = dict(route_schedule(final_stops))
        split_edit = any(
            manual_dict[key].get('Time') != base_dict[key].get('Time')
            and merged_times.get(key) != manual_dict[key].get('Time')
            for key in manual_dict.keys() & base_dict.keys()
        )
        if split_edit or has_new_timing_issue(final_stops, update_stops):
            final_stops = [dict(merged, Time=official['Time']) if 'Time' in official else merged
                           for merged, official in zip(final_stops, update_stops)]
    return final_stops

def coordinates(stop):
    try:
        lat, lng = float(stop['Latitude']), float(stop['Longitude'])
        if 33 <= lat <= 39 and 124 <= lng <= 132:
            return lat, lng
    except (KeyError, TypeError, ValueError, OverflowError):
        pass
    return None


def segment_km(a, b):
    if not a or not b:
        return 0
    x, y, u, v = map(math.radians, (*a, *b))
    h = math.sin((u - x) / 2) ** 2 + math.cos(x) * math.cos(u) * math.sin((v - y) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


# Only remove machine-generated diagnostics. Keep operational and manual notices.
SEGMENT_WARNING = re.compile(
    r'(?:^|, )(?:전 정류장\(.*?\)과 간격 너무 멂 \([\d.]+km\)'
    r'|현실 불가능한 속도 \(시속 \d+km/h 예상\)'
    r'|동일 시간대 위치 차이 \([\d.]+km\)|시간 데이터 역행 \([^)]*\))'
)


def refresh_route(stops):
    """Derive both sides of an edited point, with a hard break at missing points."""
    if not any('Distance (km)' in s or 'Naver Map' in s or 'Kakao Map' in s for s in stops):
        return stops  # Legacy schedules that have no derived fields.
    result = []
    previous = None
    for source in stops:
        stop = dict(source)
        point = coordinates(stop)
        km = segment_km(previous, point)
        if point:
            pair = f"{stop['Latitude']},{stop['Longitude']}"
            stop['Naver Map'] = f'https://map.naver.com/v5/search/{pair}'
            stop['Kakao Map'] = f"https://map.kakao.com/link/map/{quote(stop['Name'])},{pair}"
        else:
            stop['Naver Map'] = stop['Kakao Map'] = ''
            if stop.get('Latitude') or stop.get('Longitude'):
                stop['Latitude'] = stop['Longitude'] = ''
                stop['Remarks'] = stop.get('Remarks') or '좌표 없음'
        value = round(km, 2) if km else 0
        if stop.get('Distance (km)') != value:
            # The original thresholds may be user-defined. Retire only stale
            # segment warnings. The editor checks the new speed from the points.
            if stop.get('Remarks'):
                stop['Remarks'] = SEGMENT_WARNING.sub('', stop['Remarks']).strip(', ')
            stop['Distance (km)'] = value
        result.append(stop)
        previous = point
    return result


def validate_update(base, current, update):
    if not isinstance(update, dict) or not update:
        raise ValueError("배포할 셔틀 자료가 비어 있습니다.")
    missing = (current.keys() | base.keys()) - update.keys()
    if missing:
        raise ValueError(f"기존 센터 누락으로 병합 중단 ({', '.join(sorted(missing))})")
    for code, fc in update.items():
        if not isinstance(fc, dict) or fc.get('code') != code:
            raise ValueError(f"{code}의 센터 코드가 일치하지 않습니다.")
        shifts = fc.get('shifts')
        if not isinstance(shifts, dict) or not shifts:
            raise ValueError(f"{code}의 근무조가 비어 있습니다.")
        for routes in shifts.values():
            if not isinstance(routes, dict) or not routes:
                raise ValueError(f"{code}의 노선이 비어 있습니다.")
            for stops in routes.values():
                if (not isinstance(stops, list) or not stops
                        or any(not isinstance(s, dict) or not isinstance(s.get('Name'), str)
                               or not s['Name'].strip() for s in stops)):
                    raise ValueError(f"{code}의 정류장이 비어 있습니다.")


def install_files(files):
    """Stage the entire update alongside the targets. Publish metadata last."""
    with tempfile.TemporaryDirectory(dir=Path(OUTPUT_FILE).parent) as temp:
        staging = Path(temp)
        backups = staging / "backup"
        backups.mkdir()
        for target, content in files.items():
            if len(content) > MAX_ASSET_BYTES:
                raise ValueError(f"{target.name} 파일이 Cloudflare Pages의 25MiB 제한을 넘었습니다.")
            if target.is_symlink():
                raise ValueError(f"연결된 파일은 교체할 수 없습니다 ({target.name}).")
            (staging / target.name).write_bytes(content)
            if target.exists():
                shutil.copy2(target, backups / target.name)
        replaced = []
        try:
            for target in files:
                os.replace(staging / target.name, target)
                replaced.append(target)
        except BaseException:
            for target in reversed(replaced):
                backup = backups / target.name
                if backup.exists():
                    os.replace(backup, target)
                else:
                    target.unlink(missing_ok=True)
            raise


def encoded(value, compact=False):
    options = {"separators": (",", ":")} if compact else {"indent": 2}
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, **options) + "\n").encode("utf-8")


def source_key(run_id):
    """The optional suffix is an incrementing run number within a minute."""
    if not isinstance(run_id, str) or not re.fullmatch(r'[0-9]{8}_[0-9]{4}(?:_[0-9]{2,})?', run_id):
        raise ValueError('잘못된 추출 실행 ID입니다.')
    started = datetime.datetime.strptime(run_id[:13], '%Y%m%d_%H%M')
    return started, int(run_id[14:] or '0')


def merge_data(candidate=None, *, source_run_id=None):
    base = load_json(BASE_FILE)
    source = Path(UPDATE_FILE).read_bytes() if candidate is None else candidate
    update = json.loads(source)
    manual = load_json(MANUAL_FILE)
    current = load_json(OUTPUT_FILE)
    metadata = load_json(META_FILE)
    if not isinstance(metadata, dict):
        raise ValueError('기존 원본 조회 기록을 확인할 수 없습니다.')
    validate_update(base, current, update)

    previous_id = metadata.get('sourceRunId')
    digest = hashlib.sha256(source).hexdigest()
    if source_run_id is not None:
        key = source_key(source_run_id)
        if previous_id:
            previous_key = source_key(previous_id)
            if key < previous_key:
                raise ValueError('이미 반영한 추출본보다 오래된 자료입니다.')
            if key == previous_key:
                if previous_id != source_run_id or metadata.get('sourceSha256') != digest:
                    raise ValueError('같은 추출 실행 ID에 다른 원본이 등록되어 있습니다.')
                return False
        metadata.update(sourceRunId=source_run_id, sourceSha256=digest,
                        sourceStartedAt=key[0].strftime('%Y-%m-%d %H:%M'))
    elif previous_id:
        # The standalone merger has no extraction manifest. Do not relabel
        # a prior run, or let an unidentified input replace verified provenance.
        if digest != metadata.get('sourceSha256'):
            raise ValueError('새 원본은 추출 실행 기록을 확인하는 full_update.py로 반영해 주세요.')
        return False

    final_data = {}
    
    for fc_code, update_fc in update.items():
        base_fc = base.get(fc_code, {})
        manual_fc = manual.get(fc_code, {})
        
        # Center info
        update_center = update_fc.get('center', {})
        base_center = base_fc.get('center', {})
        manual_center = manual_fc.get('center', {})
        
        # Current may include newer official changes than the stored manual snapshot.
        active_center = current.get(fc_code, {}).get('center', manual_center)
        final_center = (active_center if manual_center and active_center and update_center == base_center
                        else update_center)
        
        final_shifts = {}
        update_shifts = update_fc.get('shifts', {})
        base_shifts = base_fc.get('shifts', {})
        manual_shifts = manual_fc.get('shifts', {})
        
        for shift_name, update_routes in update_shifts.items():
            final_routes = {}
            base_routes = base_shifts.get(shift_name, {})
            manual_routes = manual_shifts.get(shift_name, {})
            
            for route_name, update_stops in update_routes.items():
                base_stops = base_routes.get(route_name, [])
                manual_stops = manual_routes.get(route_name)
                if manual_stops is not None:
                    # Earlier official corrections already supersede stale manual values.
                    current_routes = current.get(fc_code, {}).get("shifts", {}).get(shift_name, {})
                    manual_stops = current_routes.get(route_name, manual_stops)
                
                merged = merge_stops(base_stops, update_stops, manual_stops)
                final_routes[route_name] = refresh_route(merged)
                
            final_shifts[shift_name] = final_routes
            
        final_data[fc_code] = {
            "code": fc_code,
            "center": final_center,
            "shifts": final_shifts
        }
        
    if source_run_id is None and current == final_data and base == update:
        return False
    kst = datetime.timezone(datetime.timedelta(hours=9))
    timestamp = datetime.datetime.now(kst).strftime("%Y-%m-%d %H:%M")

    change_log = build_change_log(timestamp, current, final_data)
    metadata["lastUpdated"] = timestamp
    metadata["lastAutoDeploy"] = timestamp
    metadata.setdefault("lastManualChange", None)
    files = {Path(UPDATE_FILE): source} if candidate is not None else {}
    files[Path(BASE_FILE)] = source
    files[Path(OUTPUT_FILE)] = encoded(final_data, compact=True)
    files[Path(CHANGELOG_FILE)] = encoded(change_log)
    files[Path(META_FILE)] = encoded(metadata)
    install_files(files)
    print(f"Change log recorded: {change_log['entries'][0]['summary']}")
    print(f"Metadata timestamp updated to: {timestamp}")
        
    print(f"Merge successful! Saved to {OUTPUT_FILE}")
    print(f"Official baseline updated: {BASE_FILE}")
    return True

if __name__ == "__main__":
    if not merge_data():
        print("이미 반영한 자료입니다. 갱신 시각과 변경 기록을 유지합니다.")
