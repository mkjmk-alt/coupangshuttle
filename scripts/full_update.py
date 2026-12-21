import hashlib
from pathlib import Path
import json
import os
import subprocess
import sys
from datetime import datetime

if __package__:
    from .shuttle_merger import merge_data, source_key
else:
    from shuttle_merger import merge_data, source_key


TARGET_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_SOURCE_DIR = os.path.abspath(
    os.path.join(TARGET_DIR, "..", "CoupangShuttleExtractor")
)
SOURCE_BASE_DIR = os.environ.get(
    "COUPANG_SHUTTLE_SOURCE_DIR",
    DEFAULT_SOURCE_DIR,
)
PUBLIC_DATA_DIR = os.path.join(TARGET_DIR, "public", "data")
DEPLOY_FILES = [
    "public/data/shuttle_base.json",
    "public/data/shuttle_changelog.json",
    "public/data/shuttle_data.json",
    "public/data/shuttle_meta.json",
    "public/data/shuttle_update.json",
]


class UpdateError(RuntimeError):
    pass


def verified_input():
    """Read only the run explicitly marked complete by the extractor."""
    root = Path(SOURCE_BASE_DIR)
    try:
        state = json.loads((root / "latest_extraction.json").read_text(encoding="utf-8"))
        if (not isinstance(state, dict) or state.get("ready") is not True
                or state.get("limited") is not False or state.get("failed") != {}
                or not isinstance(state.get("catalog"), dict)):
            raise UpdateError("전체 추출이 완료되지 않아 자동 배포를 중단했습니다.")
        for field in ("fresh", "unregistered"):
            codes = state.get(field)
            if (not isinstance(codes, list) or not all(isinstance(c, str) and c for c in codes)
                    or len(codes) != len(set(codes))):
                raise UpdateError("추출 기록의 센터 목록 형식이 올바르지 않습니다.")
        fresh, empty = set(state["fresh"]), set(state["unregistered"])
        if not fresh or fresh & empty or fresh | empty != set(state["catalog"]):
            raise UpdateError("전체 센터의 조회 결과를 확인할 수 없습니다.")
        name = state["folder"]
        source_key(name)
        folder = root / name
        path = folder / f"shuttle_data_{name}.json"
        if folder.is_symlink() or path.is_symlink():
            raise UpdateError("연결된 추출 경로를 사용할 수 없습니다.")
        manifest = json.loads((folder / "extraction.json").read_text(encoding="utf-8"))
        if manifest != state:
            raise UpdateError("추출 실행 정보가 일치하지 않습니다.")
        content = path.read_bytes()
        if hashlib.sha256(content).hexdigest() != state["sha256"]:
            raise UpdateError("검증 후 추출 파일이 변경됐습니다.")
        data = json.loads(content)
        if set(data) != fresh or any(not fc.get("shifts") for fc in data.values()):
            raise UpdateError("추출 파일의 센터 목록 또는 근무조가 올바르지 않습니다.")
        return path, content
    except (OSError, KeyError, TypeError, ValueError, AttributeError) as exc:
        raise UpdateError(f"완료된 전체 추출 기록을 읽지 못했습니다. {exc}") from exc


def get_latest_shuttle_json():
    return str(verified_input()[0])


def run_command(args, cwd=TARGET_DIR, check=True):
    print(f"Executing: {subprocess.list2cmdline(args)}", flush=True)
    result = subprocess.run(
        args,
        cwd=cwd,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if result.stdout.strip():
        print(result.stdout.strip(), flush=True)
    if result.stderr.strip():
        print(result.stderr.strip(), flush=True)
    if check and result.returncode != 0:
        raise UpdateError(
            f"명령이 실패했습니다({result.returncode}): "
            f"{subprocess.list2cmdline(args)}"
        )
    return result


def validate_metadata():
    meta_path = os.path.join(PUBLIC_DATA_DIR, "shuttle_meta.json")
    try:
        with open(meta_path, "r", encoding="utf-8") as meta_file:
            last_updated = json.load(meta_file).get("lastUpdated")
    except (OSError, ValueError) as exc:
        raise UpdateError(f"메타데이터를 읽을 수 없습니다: {exc}") from exc

    if not last_updated:
        raise UpdateError("shuttle_meta.json에 lastUpdated가 없습니다.")
    return last_updated


def main():
    started_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"--- Shuttle Data Auto Update Started ({started_at}) ---", flush=True)

    try:
        branch = run_command(["git", "branch", "--show-current"]).stdout.strip()
        if branch != "main":
            raise UpdateError("자동 배포는 main 브랜치에서 실행해 주세요.")
        source_json, content = verified_input()
        print(f"Latest source: {source_json}", flush=True)
        if not merge_data(content, source_run_id=source_json.parent.name):
            # A success exit triggers an external Pages check even without a push.
            raise UpdateError("이미 반영한 추출본입니다. 변경 이력과 갱신 시각을 유지하고 배포를 건너뜁니다.")
        last_updated = validate_metadata()
        print(f"Metadata timestamp: {last_updated}", flush=True)

        status = run_command(
            ["git", "status", "--porcelain", "--", *DEPLOY_FILES],
        )
        if not status.stdout.strip():
            commit_sha = run_command(
                ["git", "rev-parse", "HEAD"],
            ).stdout.strip()
            print("No deployable data changes were found.", flush=True)
            print(f"DEPLOY_COMMIT_SHA={commit_sha}", flush=True)
            return 0

        run_command(["git", "add", "--", *DEPLOY_FILES])
        staged = run_command(
            ["git", "diff", "--cached", "--quiet", "--", *DEPLOY_FILES],
            check=False,
        )
        if staged.returncode not in (0, 1):
            raise UpdateError("스테이징된 변경 사항을 확인할 수 없습니다.")
        if staged.returncode == 0:
            raise UpdateError("커밋할 데이터 변경 사항이 없습니다.")

        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M")
        run_command(
            [
                "git",
                "commit",
                "--only",
                "-m",
                f"Auto-update shuttle data: {timestamp}",
                "--",
                *DEPLOY_FILES,
            ],
        )
        commit_sha = run_command(
            ["git", "rev-parse", "HEAD"],
        ).stdout.strip()
        run_command(["git", "push", "origin", "main"])

        print(f"DEPLOY_COMMIT_SHA={commit_sha}", flush=True)
        print(
            "GitHub push completed. Waiting for the caller to verify "
            "Cloudflare Pages.",
            flush=True,
        )
        return 0
    except (OSError, ValueError, UpdateError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr, flush=True)
        return 1


if __name__ == "__main__":
    sys.exit(main())
