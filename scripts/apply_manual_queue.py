import datetime
import json
import os
import sys
import uuid
from pathlib import Path

if __package__:
    from .shuttle_merger import attach_time_changes, collect_route_changes, encoded, install_files, refresh_route
else:
    from shuttle_merger import attach_time_changes, collect_route_changes, encoded, install_files, refresh_route


MAX_CHANGE_LOG_ENTRIES = 100
MAX_STOP_CHANGES = 500
MAX_EDITOR_RECEIPTS = 100


def load_json(path, fallback):
    if not path.exists():
        return fallback
    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def write_json(path, value, *, compact=False):
    temp_path = path.with_suffix(path.suffix + ".tmp")
    with temp_path.open("w", encoding="utf-8", newline="\n") as file:
        options = {"separators": (",", ":")} if compact else {"indent": 2}
        json.dump(value, file, ensure_ascii=False, **options)
        file.write("\n")
    os.replace(temp_path, path)


def route_stops(data, fc, shift, route):
    return (
        data.get(fc, {})
        .get("shifts", {})
        .get(shift, {})
        .get(route, [])
    )


def set_route_stops(data, fc, shift, route, stops):
    fc_data = data.setdefault(fc, {"code": fc, "center": {}, "shifts": {}})
    shifts = fc_data.setdefault("shifts", {})
    routes = shifts.setdefault(shift, {})
    routes[route] = stops


def stop_key(stop):
    return f"{stop.get('Order', '')}\0{stop.get('Name', '')}"


def changed_fields(before, after):
    fields = set((before or {}).keys()) | set((after or {}).keys())
    return sorted(
        field
        for field in fields
        if (before or {}).get(field) != (after or {}).get(field)
    )


def compare_stops(fc, shift, route, before_stops, after_stops):
    before_by_key = {stop_key(stop): stop for stop in before_stops}
    after_by_key = {stop_key(stop): stop for stop in after_stops}
    changes = []

    for key in before_by_key.keys() | after_by_key.keys():
        before = before_by_key.get(key)
        after = after_by_key.get(key)
        if before == after:
            continue
        if before is None:
            change = "added"
        elif after is None:
            change = "removed"
        else:
            change = "changed"
        changes.append({
            "fc": fc,
            "shift": shift,
            "route": route,
            "change": change,
            "changedFields": changed_fields(before, after),
            "before": before,
            "after": after,
        })

    return sorted(
        changes,
        key=lambda item: int(
            (item.get("after") or item.get("before") or {}).get("Order", 10**9)
        ),
    )


def build_change_log_entry(timestamp, route_changes, stop_changes):
    stats = {
        "centersAdded": 0,
        "centersRemoved": 0,
        "centersChanged": 0,
        "routesAdded": sum(change["change"] == "added" for change in route_changes),
        "routesRemoved": sum(change["change"] == "removed" for change in route_changes),
        "routesChanged": sum(change["change"] == "changed" for change in route_changes),
        "stopsAdded": sum(change["change"] == "added" for change in stop_changes),
        "stopsRemoved": sum(change["change"] == "removed" for change in stop_changes),
        "stopsChanged": sum(change["change"] == "changed" for change in stop_changes),
    }
    route_count = stats["routesAdded"] + stats["routesRemoved"] + stats["routesChanged"]
    stop_count = stats["stopsAdded"] + stats["stopsRemoved"] + stats["stopsChanged"]
    summary_parts = []
    if route_count:
        summary_parts.append(f"노선 {route_count}개")
    if stop_count:
        summary_parts.append(f"정류장 {stop_count}개")

    entry = {
        "id": str(uuid.uuid4()),
        "timestamp": timestamp,
        "source": "manual",
        "action": "manual_save",
        "summary": (
            f"{' · '.join(summary_parts)} 변경"
            if summary_parts
            else "데이터 변경 없음"
        ),
        "stats": stats,
        "affectedCenters": sorted({change["fc"] for change in route_changes}),
        "affectedRoutes": route_changes[:100],
    }
    if stop_changes:
        entry["stopChanges"] = stop_changes[:MAX_STOP_CHANGES]
    return entry


def apply_queue(root):
    queue_dir = root / "manual_queue"
    queue_files = sorted(queue_dir.glob("*.json")) if queue_dir.exists() else []
    if not queue_files:
        print("No manual editor queue files found.")
        return 0

    data_path = root / "public/data/shuttle_data.json"
    manual_path = root / "public/data/shuttle_manual.json"
    meta_path = root / "public/data/shuttle_meta.json"
    changelog_path = root / "public/data/shuttle_changelog.json"

    data = load_json(data_path, {})
    manual = load_json(manual_path, {})
    metadata = load_json(meta_path, {})
    change_log = load_json(changelog_path, {"entries": []})
    existing_entries = change_log.get("entries", [])
    if not isinstance(existing_entries, list):
        existing_entries = []

    receipts = metadata.get("editorReceipts")
    if not isinstance(receipts, list):
        receipts = []
    processed = {item["id"]: item["status"] for item in receipts
                 if isinstance(item, dict) and isinstance(item.get("id"), str)
                 and item.get("status") in ("applied", "unchanged", "conflict")}
    new_receipts = []
    new_entries = []
    latest_timestamp = None

    conflicts = []
    for queue_file in queue_files:
        request_id = queue_file.stem
        # A repeated delivery must never reapply a request after a newer edit.
        if request_id in processed:
            if processed[request_id] == "conflict":
                conflicts.append(queue_file)
            continue

        payload = load_json(queue_file, {})
        changes = payload.get("changes")
        timestamp = payload.get("timestamp")
        if not isinstance(changes, list) or not changes:
            raise ValueError(f"Invalid queue changes: {queue_file.name}")
        if not isinstance(timestamp, str) or not timestamp:
            timestamp = datetime.datetime.now(
                datetime.timezone(datetime.timedelta(hours=9))
            ).strftime("%Y-%m-%d %H:%M")

        # Compare the entire batch before applying any of its routes. An already
        # applied request is a safe retry, even if the earlier snapshot differs.
        receipt = {"id": request_id, "timestamp": timestamp, "status": "unchanged"}
        new_receipts.append(receipt)
        stale = False
        seen = set()
        for patch in changes:
            if not isinstance(patch, dict):
                raise ValueError(f"Invalid route patch: {queue_file.name}")
            identity = (patch.get("fc"), patch.get("shift"), patch.get("route"))
            if not all(isinstance(value, str) and value for value in identity):
                raise ValueError(f"Invalid route identity: {queue_file.name}")
            fc, shift, route = identity
            # Legacy unversioned batches and imports from shuttle_manual.json
            # predate editor snapshots. A current editor request must include one.
            if "version" in payload and patch.get("source") != "manual":
                if not isinstance(patch.get("previousStops"), list) or identity in seen:
                    stale = True
                    break
                seen.add(identity)
            if "previousStops" not in patch:
                continue
            # A deleted route is distinct from a route intentionally left empty.
            existing = data.get(fc, {}).get("shifts", {}).get(shift, {}).get(route)
            pending = patch.get("stops")
            expected = refresh_route(pending) if isinstance(pending, list) else pending
            if existing is None or (existing != patch["previousStops"] and existing != expected):
                stale = True
                break
        if stale:
            receipt["status"] = "conflict"
            conflicts.append(queue_file)
            continue

        route_changes = []
        stop_changes = []
        original_routes = {}
        for patch in changes:
            fc, shift, route = patch["fc"], patch["shift"], patch["route"]

            before_stops = route_stops(data, fc, shift, route)
            if patch.get("source") == "manual":
                after_stops = route_stops(manual, fc, shift, route)
            else:
                after_stops = patch.get("stops")
            if not isinstance(after_stops, list):
                raise ValueError(f"Invalid route stops: {queue_file.name}")
            after_stops = refresh_route(after_stops)
            if before_stops == after_stops:
                continue
            original_routes.setdefault((fc, shift, route), before_stops)

            route_change = (
                "added"
                if not before_stops and after_stops
                else "removed"
                if before_stops and not after_stops
                else "changed"
            )
            route_changes.append({
                "fc": fc,
                "shift": shift,
                "route": route,
                "change": route_change,
            })
            stop_changes.extend(
                compare_stops(fc, shift, route, before_stops, after_stops)
            )
            set_route_stops(data, fc, shift, route, after_stops)
            set_route_stops(manual, fc, shift, route, after_stops)

        if route_changes:
            receipt["status"] = "applied"
            entry = build_change_log_entry(timestamp, route_changes, stop_changes)
            entry["requestId"] = request_id
            # Several patches can target one route. Only the final timetable is published.
            times, boarding = [], []
            for (fc, shift, route), original in original_routes.items():
                route_times, descriptions = collect_route_changes(
                    fc, shift, route, original, route_stops(data, fc, shift, route)
                )
                times.extend(route_times)
                boarding.extend(descriptions)
            attach_time_changes(entry, times, boarding)
            new_entries.append(entry)
            latest_timestamp = timestamp

    files = {}
    if new_entries:
        previous_last_updated = metadata.get("lastUpdated")
        metadata["lastUpdated"] = latest_timestamp
        metadata.setdefault(
            "lastAutoDeploy",
            previous_last_updated,
        )
        metadata["lastManualChange"] = latest_timestamp
        change_log["entries"] = [
            *reversed(new_entries),
            *existing_entries,
        ][:MAX_CHANGE_LOG_ENTRIES]
        files[data_path] = encoded(data, compact=True)
        files[manual_path] = encoded(manual)
        files[changelog_path] = encoded(change_log)

    # Publish a result even if every request conflicted or had no changes.
    # Advance the data timestamps only when the actual routes changed.
    if new_receipts:
        metadata["editorReceipts"] = [*reversed(new_receipts), *receipts][:MAX_EDITOR_RECEIPTS]
        files[meta_path] = encoded(metadata)
        install_files(files)

    for queue_file in queue_files:
        if queue_file in conflicts:
            conflict_dir = queue_dir / "conflicts"
            conflict_dir.mkdir(exist_ok=True)
            queue_file.rename(conflict_dir / queue_file.name)
            print(f"::warning::Newer route data found. Review manual_queue/conflicts/{queue_file.name}")
        else:
            queue_file.unlink()

    print(
        f"Processed {len(queue_files)} queue file(s), "
        f"created {len(new_entries)} change log entry(ies)."
    )
    return len(new_entries)


if __name__ == "__main__":
    project_root = (
        Path(sys.argv[1]).resolve()
        if len(sys.argv) > 1
        else Path(__file__).resolve().parents[1]
    )
    apply_queue(project_root)
