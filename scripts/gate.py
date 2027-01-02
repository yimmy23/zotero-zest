"""Local and CI checks for the Zest build. No upload or account access."""

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BUILD = ROOT / ".scaffold" / "build"
REPORTS = ROOT / ".scaffold" / "gate"
ADDON = "zest@zotero-zest.app"
BASE = "https://github.com/yimmy23/zotero-zest/releases/download/"
COMPAT = {"strict_min_version": "10.0", "strict_max_version": "11.*"}
HOSTS = ("10", "11")
# Behavioral sentinels, not a total that can be met by unrelated passing tests.
PROBES = {
    "phase-c": {"tagtree.mounted", "tagtree.branchFilter"},
    "phase-d": {"authors.roleFromItemType", "authors.markNotInSortKey"},
    "phase-e": {
        "retired.nativeTabsAndCollectionsUntouched",
        "libraryViews.separateState",
        "lifecycle.appShutdownStopsSweepRecovery",
        "lifecycle.walNativeCheckPassed",
        "lifecycle.walReadingRestored",
        "lifecycle.walCheckReleasesPane",
        "reading.retryPersistsExactlyOnce",
        "extra.replacePreservesMixedLineEndings",
        "status.thresholdPreservesCustomExtra",
        "matrix.passiveAdditionKeepsOneOfThree",
        "matrix.incompleteScanPreservesReadableSibling",
        "matrix.retryRestoresExactPick",
        "workbench.worksCountsEachPaperOnce",
        "workbench.worksGoesOnWithoutRefs",
        "workbench.locateUsesItsOwnWindow",
        "workbench.closingOneKeepsOther",
    },
    "phase-f": {"status.manual", "reader.noListeners"},
    "ui": {
        "labels.clickShowsOnlyItsPapers",
        "menus.onePaper",
        "workbench.keyboardIsInTheListAtOnce",
        "workbench.everyPageFitsANarrowWindow",
        "strings.everythingHasWords",
        "colors.labelsReadInTheLight",
        "colors.labelsReadInTheDark",
    },
    "preferences": {
        "preferences.everyGroupIsBuilt",
        "preferences.narrowPaneNoOverflow",
        "preferences.storedKeyNeverEntersTheWindow",
    },
    "reading-schema": {
        "failed marker rolls back all original rows",
        "native SQLite quick_check passes",
    },
}
# and every check that the record of failures counts on
for _probe, _check in re.findall(
    r"`scripts/([\w-]+)-probe\.js › ([^`]+)`",
    (ROOT / "docs" / "failures.zh-CN.md").read_text(encoding="utf-8"),
):
    PROBES.setdefault(_probe, set()).add(_check)


def require(ok, reason):
    if not ok:
        raise ValueError(reason)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def inputs():
    paths = [ROOT / f for f in ("package.json", "package-lock.json", "zotero-plugin.config.ts")]
    for folder in ("addon", "src", "scripts", "tests"):
        paths.extend(
            p
            for p in (ROOT / folder).rglob("*")
            if p.is_file() and "__pycache__" not in p.parts and not p.name.startswith(".")
        )
    digest = hashlib.sha256()
    for p in sorted(paths):
        digest.update(p.relative_to(ROOT).as_posix().encode() + b"\0" + sha(p).encode())
    return digest.hexdigest()


def check_package(folder, version):
    xpi = folder / "zest.xpi"
    with zipfile.ZipFile(xpi) as archive:
        names = archive.namelist()
        require(
            len(names) == len(set(names)) and not archive.testzip(), "Duplicate or broken XPI entry"
        )
        required = {
            "bootstrap.js",
            "manifest.json",
            "content/scripts/zest.js",
            "locale/en-US/zest-addon.ftl",
            "locale/zh-CN/zest-addon.ftl",
        }
        require(required.issubset(names), "Missing runtime file or locale")
        for name in names:
            require(
                not name.startswith(("/", "tests/", "scripts/"))
                and ".." not in Path(name).parts
                and not name.endswith((".sqlite", ".pdf", ".map", ".env")),
                f"Unexpected file: {name}",
            )
            content = archive.read(name)
            require(
                not any(
                    marker in content
                    for marker in (
                        b"zest-dev/eval",
                        b"zest-dev-",
                        b"/Users/",
                        b".scaffold/dev-profile",
                    )
                ),
                f"Development content in {name}",
            )
            # the scripts have names of their own that look like this
            left = re.findall(rb"__\w+?__", content) if not name.startswith("content/scripts/") else []
            require(not left, f"No value for {left} in {name}")
        manifest = json.loads(archive.read("manifest.json"))
    require(
        manifest["version"] == version
        and manifest["applications"]["zotero"]
        == dict(COMPAT, id=ADDON, update_url=BASE + "release/update.json"),
        "XPI version, ID or update URL",
    )
    expected = {
        "version": version,
        "update_link": BASE + f"v{version}/zest.xpi",
        "update_hash": "sha512:" + hashlib.sha512(xpi.read_bytes()).hexdigest(),
        "applications": {"zotero": COMPAT},
    }
    require(
        read(folder / "update.json") == {"addons": {ADDON: {"updates": [expected]}}},
        "Update feed does not match the exact XPI, URL and host range",
    )
    return sha(xpi)


def validate_probes(report, major, source):
    require(
        report["inputs"] == source and report["host"].split(".")[0] == major,
        f"Stale or wrong-host evidence for Zotero {major}",
    )
    for name, required in PROBES.items():
        result = report["probes"][name]
        require(
            result["fail"] == []
            and isinstance(result["ok"], list)
            and required.issubset(result["ok"]),
            f"Failed or missing {name} checks on Zotero {major}",
        )


def collect(major, version, source):
    path = REPORTS / f"zotero-{major}.json"
    path.unlink(missing_ok=True)
    report = {"inputs": source, "probes": {}}
    # Guard every request, including after a dev server restart or port reuse.
    guard = f"""
if (!PathUtils.profileDir.endsWith("/.scaffold/dev-profile")
    || !Zotero.DataDirectory.dir.endsWith("/.scaffold/dev-data")
    || !Zotero.version.startsWith("{major}.")
    || addon.data.env !== "development" || addon.api?.version !== {json.dumps(version)})
  throw Error("Expected isolated Zotero {major} running Zest {version}");
"""
    with tempfile.TemporaryDirectory(prefix="zest-probes-") as tmp:
        probe = Path(tmp) / "probe.js"
        for name in PROBES:
            body = (ROOT / "scripts" / f"{name}-probe.js").read_text(encoding="utf-8")
            probe.write_text(
                guard
                + "\nconst result = await (async () => {\n"
                + body
                + "\n})(); return JSON.stringify({host: Zotero.version, result});",
                encoding="utf-8",
            )
            raw = subprocess.check_output([ROOT / "scripts/dev-eval.sh", "-f", probe], text=True)
            require(raw.startswith("{"), f"{name}: {raw[:300]}")
            response = json.loads(raw)
            require(report.setdefault("host", response["host"]) == response["host"], "Host changed")
            result = response["result"]
            if isinstance(result, str):
                result = json.loads(result)
            require(result["fail"] == [], f"{name}: {result['fail']}")
            report["probes"][name] = {"ok": result["ok"], "fail": []}
            print(report["host"], name, len(result["ok"]), "passed", flush=True)
    require(source == inputs(), "Inputs changed during probes")
    validate_probes(report, major, source)
    save(path, report)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["package", "probe", "installed", "verify"])
    parser.add_argument("major", nargs="?", choices=HOSTS)
    args = parser.parse_args()
    version = read(ROOT / "package.json")["version"]
    lock = read(ROOT / "package-lock.json")
    require(
        lock["version"] == lock["packages"][""]["version"] == version, "Lockfile version mismatch"
    )
    source = inputs()
    if args.action == "probe":
        require(args.major, "Specify 10 or 11")
        return collect(args.major, version, source)
    package = check_package(BUILD, version)
    print(f"Zest {version} SHA-256 {package}", flush=True)
    if args.action == "package":
        return
    from installed_gate import exercise, validate, validate_early

    candidate = REPORTS / "candidate.json"
    evidence = {"inputs": source, "version": version, "sha256": package, "hosts": {}, "early": {}}
    if args.action == "installed":
        candidate.unlink(missing_ok=True)
    else:
        evidence = read(candidate)
        require(
            (evidence["inputs"], evidence["version"], evidence["sha256"])
            == (source, version, package),
            "The tested source or XPI changed",
        )
    for major in HOSTS:
        report = read(REPORTS / f"zotero-{major}.json")
        validate_probes(report, major, source)
        if args.action == "installed":
            evidence["hosts"][major], evidence["early"][major] = exercise(
                major, version, BUILD / "zest.xpi"
            )
        validate(evidence["hosts"][major], report["host"], package)
        validate_early(evidence["early"][major])
    require(source == inputs() and package == check_package(BUILD, version), "Candidate changed")
    for major, early in evidence["early"].items():
        print(
            f"Zotero {major}: {early['crashes']} of {early['starts']} early quits crashed"
            f", {early['dialogs']} showed an error"
        )
    if args.action == "installed":
        save(candidate, evidence)
    print("Both native gates passed. Nothing was published. Follow AGENTS.md for CI and release.")


if __name__ == "__main__":
    main()
