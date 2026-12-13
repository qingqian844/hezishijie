"""Targeted release call-chain tests. No Docker, HTTP, SQLite or packaging runs."""
import argparse
import contextlib
import copy
import importlib.util
import io
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

sys.dont_write_bytecode = True
SPEC = importlib.util.spec_from_file_location(
    "drawing_release_under_test", Path(__file__).resolve().parents[1] / "deploy/release.py")
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)
MODULE = "server/drawguess-rooms.mjs"


def healthy(count=0):
    return {"ok": True, "_deploymentDrainSupported": True,
            "drawguess": {"protocol": 1, "busy": count}}


class LiveBusy(unittest.TestCase):
    def busy(self, health, *, installed=True, database_total=0):
        base = {"files": {MODULE: "frozen"} if installed else {}}
        original = {"filename": "existing.sqlite", "busy": {"duel": database_total, "total": database_total}}
        with mock.patch.object(release, "load_current", return_value=({}, base, None)) as current, \
                mock.patch.object(release, "http_json", return_value=health) as http, \
                mock.patch.object(release, "db_command", return_value=original) as database:
            result = release.busy_with_live(Path("unused"), {"port": 3000}, {"Id": "live"})
        current.assert_called_once()
        http.assert_called_once_with({"port": 3000}, "/api/health")
        database.assert_called_once_with("live", "status")
        self.assertEqual(original["busy"], {"duel": database_total, "total": database_total})
        return result

    def test_legacy_r15_without_module_and_health_field_keeps_database_count(self):
        result = self.busy({"ok": True}, installed=False, database_total=2)
        self.assertEqual(result["busy"], {"duel": 2, "drawguess": 0, "total": 2})

    def test_live_count_is_added_without_mutating_database_result_even_on_legacy(self):
        for installed in (False, True):
            with self.subTest(installed=installed):
                self.assertEqual(self.busy(healthy(3), installed=installed, database_total=2)["busy"],
                                 {"duel": 2, "drawguess": 3, "total": 5})

    def test_deployed_module_requires_live_field_and_health(self):
        for health in ({"ok": True}, {"ok": False}, None, [], {"ok": True, "drawguess": None}):
            with self.subTest(health=health), self.assertRaises(release.ReleaseError):
                self.busy(health)

    def test_present_field_is_strict_on_current_and_legacy_deployments(self):
        invalid = [None, [], {}, {"protocol": 1}, {"protocol": True, "busy": 0},
                   {"protocol": 1.0, "busy": 0}, {"protocol": 2, "busy": 0}]
        invalid += [{"protocol": 1, "busy": value} for value in
                    [True, False, -1, 0.5, float("nan"), float("inf"), 9007199254740992, "0"]]
        for installed in (False, True):
            for drawing in invalid:
                with self.subTest(installed=installed, drawing=drawing), self.assertRaises(release.ReleaseError):
                    self.busy({"ok": True, "drawguess": drawing}, installed=installed)

    def test_combined_count_must_remain_a_safe_nonnegative_integer(self):
        for total in (True, -1, 1.5, 9007199254740991):
            with self.subTest(total=total), self.assertRaises(release.ReleaseError):
                self.busy(healthy(1), database_total=total)
        self.assertEqual(self.busy(healthy(9007199254740991))["busy"]["total"], 9007199254740991)

    def test_unavailable_health_fails_before_database_status(self):
        with mock.patch.object(release, "load_current", return_value=({}, {"files": {MODULE: "x"}}, None)), \
                mock.patch.object(release, "http_json", side_effect=OSError("unavailable")), \
                mock.patch.object(release, "db_command") as database, self.assertRaises(OSError):
            release.busy_with_live(Path("unused"), {}, {"Id": "live"})
        database.assert_not_called()

    def test_real_drain_loop_rechecks_live_count_until_zero(self):
        with tempfile.TemporaryDirectory() as directory:
            calls = []
            def database(container, mode, *args):
                calls.append(mode)
                return {"busy": {"total": 0}} if mode == "status" else {}
            with mock.patch.object(release, "load_current", return_value=({}, {"files": {MODULE: "x"}}, None)), \
                    mock.patch.object(release, "http_json", side_effect=[healthy(0), healthy(1), healthy(0)]), \
                    mock.patch.object(release, "db_command", side_effect=database), \
                    mock.patch.object(release, "pending_record"), \
                    mock.patch.object(release.time, "sleep") as sleep, \
                    mock.patch.object(release.time, "monotonic", return_value=0):
                token = release.drain_to_idle(Path(directory), {}, {"Id": "live"},
                                              {"id": "next", "releaseSha256": "next-hash"}, "image", 20)
            self.assertEqual(len(token), 32)
            self.assertEqual(calls, ["drain", "status", "drain", "status"])
            sleep.assert_called_once()


class ApplyCallChain(unittest.TestCase):
    def apply_fixture(self, health, *, legacy=False):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        (root / "compose.yaml").write_text("old compose", encoding="utf-8")
        files = {"deploy/compose.production.yaml": "compose-sha"}
        if not legacy:
            files[MODULE] = "old-module"
        base = {"id": "old", "files": files, "backendSha256": "old-backend",
                "startupSha256": "same-startup", "releaseSha256": "old-hash"}
        target = {"id": "new", "files": {**files, MODULE: "new-module"}, "baseId": "old",
                  "backendSha256": "new-backend", "startupSha256": "same-startup", "releaseSha256": "new-hash"}
        state = {"id": "old", "image": "old-image", "runtimeBackendSha256": "old-backend"}
        info = {"Id": "live", "State": {"Running": True}}
        calls = []
        stack = contextlib.ExitStack()
        self.addCleanup(stack.close)
        def patch(name, **kwargs):
            return stack.enter_context(mock.patch.object(release, name, **kwargs))
        def database(container, mode, *args):
            calls.append(("db", mode))
            return {"busy": {"duel": 0, "total": 0}} if mode == "status" else {"path": "safe-backup"} if mode == "backup" else {}
        def serve(settings, path):
            calls.append(("health", path))
            return next(health)
        patch("exclusive", return_value=contextlib.nullcontext())
        patch("config", return_value={"port": 3000, "dataVolume": "preserved-volume"})
        patch("load_current", return_value=(state, base, root / "base-snapshot"))
        patch("load_manifest", return_value=target)
        patch("verify_release", return_value=target)
        patch("verify_snapshot")
        patch("materialize", return_value=root / "new-snapshot")
        patch("digest", return_value="compose-sha")
        patch("container", return_value=info)
        patch("check_identity")
        patch("ensure_volume")
        patch("build_image", return_value="new-image")
        patch("pending_record")
        patch("http_json", side_effect=serve)
        patch("db_command", side_effect=database)
        install = patch("install_public")
        patch("atomic_copy")
        patch("atomic_json")
        patch("clear_pending")
        compose = patch("compose")
        patch("health_version", return_value={"ok": True})
        args = argparse.Namespace(root=str(root), release=str(root / "releases/new"), wait_idle=0)
        return args, calls, compose, install

    def test_live_busy_prevents_backup_and_cutover_through_real_apply_drain(self):
        args, calls, compose, install = self.apply_fixture(iter([healthy(0), healthy(1)]))
        with self.assertRaises(release.Deferred):
            release.apply(args)
        self.assertNotIn(("db", "backup"), calls)
        compose.assert_not_called()
        install.assert_not_called()

    def test_busy_appearing_at_last_prebackup_check_prevents_backup(self):
        args, calls, compose, install = self.apply_fixture(iter([healthy(0), healthy(0), healthy(1)]))
        with self.assertRaises(release.Deferred):
            release.apply(args)
        self.assertNotIn(("db", "backup"), calls)
        compose.assert_not_called()
        install.assert_not_called()

    def test_busy_before_container_stop_restores_public_and_never_recreates(self):
        args, calls, compose, install = self.apply_fixture(iter([healthy(0), healthy(0), healthy(0), healthy(1)]))
        with self.assertRaises(release.Deferred):
            release.apply(args)
        self.assertIn(("db", "backup"), calls)
        compose.assert_not_called()
        self.assertEqual(install.call_count, 2)
        self.assertTrue(install.call_args.kwargs["full"])

    def test_missing_or_invalid_final_count_restores_public_and_never_recreates(self):
        for final in ({"ok": True}, healthy(True), healthy(-1)):
            with self.subTest(final=final):
                args, calls, compose, install = self.apply_fixture(iter([healthy(0), healthy(0), healthy(0), final]))
                with self.assertRaises(release.ReleaseError):
                    release.apply(args)
                self.assertIn(("db", "backup"), calls)
                compose.assert_not_called()
                self.assertEqual(install.call_count, 2)

    def test_zero_at_all_real_checks_allows_single_cutover_and_preserves_db_gates(self):
        args, calls, compose, install = self.apply_fixture(iter([healthy(0)] * 4))
        with contextlib.redirect_stdout(io.StringIO()):
            release.apply(args)
        self.assertEqual([value for kind, value in calls if kind == "db"],
                         ["drain", "status", "status", "backup", "assert-idle", "drain", "status", "assert-idle"])
        compose.assert_called_once()
        self.assertIn("--force-recreate", compose.call_args.args)
        install.assert_called_once()

    def test_first_legacy_r15_cutover_does_not_require_new_health_field(self):
        legacy_health = {"ok": True, "_deploymentDrainSupported": True}
        args, calls, compose, install = self.apply_fixture(iter([legacy_health] * 4), legacy=True)
        with contextlib.redirect_stdout(io.StringIO()):
            release.apply(args)
        self.assertIn(("db", "backup"), calls)
        compose.assert_called_once()


if __name__ == "__main__":
    unittest.main(verbosity=2)
