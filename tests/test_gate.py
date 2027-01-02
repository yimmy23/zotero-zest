"""Fail-closed release checks using only synthetic records and ZIPs."""

import hashlib
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import gate
import installed_gate as native


class GateTests(unittest.TestCase):
    def test_missing_sentinel_cannot_be_replaced_by_another_pass(self):
        report = {
            "inputs": "build",
            "host": "10.0.10",
            "probes": {k: {"ok": list(v), "fail": []} for k, v in gate.PROBES.items()},
        }
        gate.validate_probes(report, "10", "build")
        for host, source in [("11", "build"), ("10", "stale")]:
            with self.assertRaises(ValueError):
                gate.validate_probes(report, host, source)
        phase = report["probes"]["phase-e"]
        phase["fail"].append("other")
        with self.assertRaises(ValueError):
            gate.validate_probes(report, "10", "build")
        phase["fail"].clear()
        phase["ok"].remove("lifecycle.walCheckReleasesPane")
        phase["ok"].append("unrelated")
        with self.assertRaises(ValueError):
            gate.validate_probes(report, "10", "build")

    def test_every_sentinel_still_exists_in_its_probe(self):
        for name, sentinels in gate.PROBES.items():
            source = (gate.ROOT / "scripts" / f"{name}-probe.js").read_text(encoding="utf-8")
            for sentinel in sentinels:
                with self.subTest(probe=name, sentinel=sentinel):
                    self.assertIn(f'"{sentinel}"', source)

    def test_installed_gate_requires_a_real_check_and_usable_pane(self):
        rows = [
            {
                "step": step,
                "host": "11.0",
                "sha256": "xpi",
                "checks": int(step in ("recover", "enable")),
                "unlocked": True,
                "selected": True,
                "active": seconds is not None,
                "seconds": seconds,
                "mainWal": 0,
                "readingWal": 42 if step == "off" else 0,
            }
            for step, seconds in zip(native.STEPS, (0, 123, 123, None, None, 246, 246))
        ]
        native.validate(rows, "11.0", "xpi")
        for key, value in [
            ("checks", 0),
            ("unlocked", False),
            ("selected", False),
            ("seconds", 246),
            ("readingWal", 42),
            ("mainWal", 42),
            ("sha256", "other"),
            ("host", "10.0"),
        ]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                native.validate([rows[0], dict(rows[1], **{key: value}), *rows[2:]], "11.0", "xpi")
        with self.assertRaises(ValueError):
            native.validate(rows[:-1], "11.0", "xpi")

    def test_early_quits_are_counted_and_cannot_be_left_out(self):
        n = native.EARLY
        early = {"starts": n, "ended_early": n, "crashes": 2, "dialogs": 3, "other": []}
        native.validate_early(early)
        for key, value in [
            ("starts", 0),
            ("ended_early", n - 1),
            ("crashes", None),
            ("other", ["timeout"]),
        ]:
            with self.subTest(key=key), self.assertRaises(ValueError):
                native.validate_early(dict(early, **{key: value}))

    def test_public_package_and_feed_must_match(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            xpi = folder / "zest.xpi"
            manifest = {
                "version": "1.2.3",
                "applications": {
                    "zotero": dict(
                        gate.COMPAT, id=gate.ADDON, update_url=gate.BASE + "release/update.json"
                    )
                },
            }
            with zipfile.ZipFile(xpi, "w") as z:
                z.writestr("manifest.json", json.dumps(manifest))
                for name in (
                    "bootstrap.js",
                    "content/scripts/zest.js",
                    "locale/en-US/zest-addon.ftl",
                    "locale/zh-CN/zest-addon.ftl",
                ):
                    z.writestr(name, "fixture")
            update = {
                "version": "1.2.3",
                "update_link": gate.BASE + "v1.2.3/zest.xpi",
                "update_hash": "sha512:" + hashlib.sha512(xpi.read_bytes()).hexdigest(),
                "applications": {"zotero": gate.COMPAT},
            }

            def write_feed(entry):
                gate.save(folder / "update.json", {"addons": {gate.ADDON: {"updates": [entry]}}})

            write_feed(update)
            self.assertEqual(gate.check_package(folder, "1.2.3"), gate.sha(xpi))
            for field in ("update_hash", "version", "update_link", "applications"):
                write_feed(dict(update, **{field: "bad"}))
                with self.assertRaises(ValueError):
                    gate.check_package(folder, "1.2.3")
            with zipfile.ZipFile(xpi, "a") as z:
                z.writestr("content/dev.js", "zest-dev/eval")
            write_feed(
                dict(update, update_hash="sha512:" + hashlib.sha512(xpi.read_bytes()).hexdigest())
            )
            with self.assertRaisesRegex(ValueError, "Development content"):
                gate.check_package(folder, "1.2.3")

    def test_a_name_that_got_no_value_stops_the_package(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            for name, stops in (("content/scripts/zest.js", False), ("content/a.xhtml", True)):
                with zipfile.ZipFile(folder / "zest.xpi", "w") as z:
                    for other in (
                        "bootstrap.js",
                        "manifest.json",
                        "content/scripts/zest.js",
                        "locale/en-US/zest-addon.ftl",
                        "locale/zh-CN/zest-addon.ftl",
                        "content/a.xhtml",
                    ):
                        z.writestr(other, "built on __buildTime__" if other == name else "{}")
                with self.assertRaises((ValueError, KeyError)) as found:
                    gate.check_package(folder, "1.2.3")
                self.assertEqual("No value for" in str(found.exception), stops, name)
