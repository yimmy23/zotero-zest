"""Exercise only a newly generated pair of Zotero profile and data directories."""

import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
import zipfile
from pathlib import Path

STEPS = ("fresh", "recover", "restart", "disable", "off", "enable", "clean")
SEED = {"recover": 123, "off": 246}
# Starts that end while Zotero still updates its own translators. Zotero itself
# can crash there on Linux (docs/zest-core-review.zh-CN.md), so crashes are
# counted and reported; a hang, another exit or a damaged database fails.
EARLY = 20
CRASHED = (139, -11)
ADDON = "zest@zotero-zest.app"
HELPER = "zest-gate@isolated.local"


def prepare(root, version, xpi):
    profile = root / ".scaffold/dev-profile"
    data = root / ".scaffold/dev-data"
    extensions = profile / "extensions"
    extensions.mkdir(parents=True)
    data.mkdir()
    prefs = {
        "extensions.zotero.dataDir": str(data),
        "extensions.zotero.useDataDir": True,
        "extensions.zotero.httpServer.enabled": False,
        "extensions.zotero.automaticScraperUpdates": False,
        "extensions.zotero.firstRun": False,
        "extensions.zotero.firstRun2": False,
        "extensions.zotero.firstRunGuidance": False,
        "extensions.zotero.firstRun.skipFirefoxProfileAccessCheck": True,
        "extensions.zoteroMacWordIntegration.skipInstallation": True,
        "extensions.zoteroOpenOfficeIntegration.skipInstallation": True,
        "extensions.autoDisableScopes": 0,
        "extensions.update.enabled": False,
        "extensions.update.autoUpdateDefault": False,
        "app.update.enabled": False,
        "app.update.auto": False,
        "datareporting.healthreport.uploadEnabled": False,
    }
    (profile / "user.js").write_text(
        "".join(f'user_pref("{k}",{json.dumps(v)});\n' for k, v in prefs.items())
    )
    installed = extensions / (ADDON + ".xpi")
    shutil.copyfile(xpi, installed)
    config = {
        "root": str(root),
        "profile": str(profile),
        "data": str(data),
        "version": version,
        "addon": ADDON,
    }
    script = Path(__file__).with_name("gate-installed.js").read_text(encoding="utf-8")
    manifest = {
        "manifest_version": 2,
        "name": "Isolated Zest check",
        "version": "1.0.0",
        "applications": {
            "zotero": {
                "id": HELPER,
                "strict_min_version": "10.0",
                "strict_max_version": "11.*",
                "update_url": "https://example.invalid/zest-gate.json",
            }
        },
    }
    with zipfile.ZipFile(extensions / (HELPER + ".xpi"), "w") as helper:
        helper.writestr("manifest.json", json.dumps(manifest))
        helper.writestr("bootstrap.js", "var GATE = " + json.dumps(config) + ";\n" + script)
    return profile, data, installed


def wal_size(db):
    wal = Path(str(db) + "-wal")
    return wal.stat().st_size if wal.exists() else 0


def seed(root, seconds, fixture):
    # Zotero is stopped. Work only on a copy of the generated fixture. Keep
    # committed pages in its matching WAL without force-quitting the host.
    db = root / ".scaffold/dev-data/zest.sqlite"
    if db.resolve() != db or wal_size(db):
        raise ValueError("Unexpected path or dirty fixture")
    tmp = root / f"stage-{seconds}.sqlite"
    shutil.copyfile(db, tmp)
    conn = sqlite3.connect(tmp)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA wal_autocheckpoint=0")
        conn.execute(
            "INSERT OR REPLACE INTO page_time VALUES(?,?,'TESTPDF2',7,?)",
            (fixture["library"], fixture["item"], seconds),
        )
        conn.commit()
        if not wal_size(tmp):
            raise ValueError("No committed WAL to replay")
        for suffix in ("", "-wal", "-shm"):
            dest = Path(str(db) + suffix)
            if dest.is_symlink():
                raise ValueError("Unexpected symlink in fixture")
            shutil.copyfile(str(tmp) + suffix, dest)
    finally:
        conn.close()


def validate(rows, host, package):
    if [r["step"] for r in rows] != list(STEPS):
        raise ValueError("Missing or reordered installed tests")
    for row, seconds in zip(rows, (0, 123, 123, None, None, 246, 246)):
        step = row["step"]
        expected = {
            "host": host,
            "sha256": package,
            "active": seconds is not None,
            "unlocked": True,
            "selected": True,
            "seconds": seconds,
            "mainWal": 0,
            "checks": int(step in ("recover", "enable")),
        }
        if (
            row.get("error")
            or any(row.get(k, object()) != v for k, v in expected.items())
            or (row["readingWal"] <= 0 if step == "off" else row["readingWal"] != 0)
        ):
            raise ValueError(f"Installed gate failed at {step}: {row}")


def validate_early(early):
    if (
        early["starts"] != EARLY
        or early["ended_early"] != EARLY
        or not isinstance(early["crashes"], int)
        or not 0 <= early["crashes"] <= EARLY
        or early["other"] != []
    ):
        raise ValueError(f"Early quits were not recorded in full: {early}")


def exercise(major, version, xpi):
    import hashlib

    binary = Path(os.environ[f"ZOTERO_{major}_BIN"]).resolve(strict=True)
    rows = []
    with tempfile.TemporaryDirectory(prefix=f"zest-gate-{major}-") as tmp:
        root = Path(tmp).resolve()
        profile, data, installed = prepare(root, version, xpi)

        def launch():
            with (root / "run.log").open("wb") as log:
                code = subprocess.run(
                    [
                        binary,
                        "--purgecaches",
                        "-no-remote",
                        "-profile",
                        profile,
                        "--dataDir",
                        data,
                        "-ZoteroDebugText",
                    ],
                    timeout=90,
                    stdout=log,
                    stderr=subprocess.STDOUT,
                ).returncode
            return code, (root / "run.log").read_text(errors="replace")

        for step in STEPS:
            if step in SEED:
                seed(root, SEED[step], rows[0])
            (root / "step").write_text(step)
            code, log = launch()
            if code:
                raise ValueError(f"{major} {step}: Zotero ended with {code}")
            row = json.loads((root / f"result-{step}.json").read_text())
            if "error" in row:
                raise ValueError(f"{major} {step}: {row['error']}")
            if any(
                s in log
                for s in ("[db] close failed", "[db] init failed", "Error running bootstrap")
            ):
                raise ValueError(f"Database or plugin error during {step}")
            row.update(
                sha256=hashlib.sha256(installed.read_bytes()).hexdigest(),
                mainWal=wal_size(data / "zotero.sqlite"),
                readingWal=wal_size(data / "zest.sqlite"),
                checks=log.count("[zest] Database integrity OK"),
            )
            print(row["host"], step, row.get("seconds"), row.get("unlocked"), flush=True)
            rows.append(row)
        early = {"starts": EARLY, "ended_early": 0, "crashes": 0, "dialogs": 0, "other": []}
        (root / "step").write_text("early")
        for _ in range(EARLY):
            code, log = launch()
            early["ended_early"] += "[gate] ended early" in log
            early["dialogs"] += "Prompter.sys.mjs" in log
            if code in CRASHED:
                early["crashes"] += 1
            elif code:
                early["other"].append(code)
        print(rows[0]["host"], "early quits:", early, flush=True)
        for name in ("zotero.sqlite", "zest.sqlite"):
            db = sqlite3.connect((data / name).as_uri() + "?mode=ro&immutable=1", uri=True)
            try:
                if db.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise ValueError(f"Final integrity check failed for {name}")
            finally:
                db.close()
    return rows, early
