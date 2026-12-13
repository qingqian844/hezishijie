#!/usr/bin/env python3
"""Deployment-only tests. All files/SQLite databases live under TemporaryDirectory."""
import argparse
import contextlib
import importlib.util
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest import mock

DEPLOY = Path(__file__).resolve().parent
SPEC = importlib.util.spec_from_file_location("box_world_release", DEPLOY / "release.py")
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)


class Fixture(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="box-world-deploy-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.source = self.root / "source"
        self.source.mkdir()
        for name in release.REQUIRED_FILES:
            path = self.source / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("fixture " + name, encoding="utf-8")
        (self.source / "public/old.png").write_bytes(b"old asset")
        (self.source / "public/client.js").write_bytes(b"version one")

    def pack(self, release_id, base=None):
        destination = self.root / release_id
        with contextlib.redirect_stdout(io.StringIO()):
            release.package(argparse.Namespace(id=release_id, source=str(self.source), out=str(destination), base=str(base) if base else None))
        return destination, release.load_manifest(destination / "manifest.json")

    def rewrite(self, path, manifest):
        manifest["backendSha256"] = release.subset_hash(manifest["files"], release.is_backend)
        manifest["startupSha256"] = release.subset_hash(manifest["files"], lambda name: name in release.STARTUP_FILES)
        manifest["releaseSha256"] = release.manifest_hash(manifest)
        release.atomic_json(path / "manifest.json", manifest)
        sums = "".join(sha + "  payload/" + name + "\n" for name, sha in sorted(manifest["payloadFiles"].items()))
        (path / "SHA256SUMS").write_text(sums, encoding="utf-8")

    def test_full_delta_and_snapshot_preserve_all_bytes(self):
        first, one = self.pack("r1")
        original = release.materialize(first, one)
        (self.source / "public/client.js").write_bytes(b"version two")
        (self.source / "public/new.png").write_bytes(b"new asset")
        (self.source / "public/old.png").unlink()
        second, two = self.pack("r2", first / "manifest.json")
        self.assertEqual(set(two["payloadFiles"]), {"public/client.js", "public/new.png"})
        self.assertEqual(two["removedFiles"], ["public/old.png"])
        self.assertEqual(two["backendSha256"], one["backendSha256"])
        release.verify_release(second, one)
        snapshot = release.materialize(second, two, original)
        self.assertFalse((snapshot / "public/old.png").exists())
        self.assertEqual((snapshot / "server/index.mjs").read_bytes(), (original / "server/index.mjs").read_bytes())

    def test_static_apply_keeps_public_root_and_removed_asset(self):
        first, one = self.pack("r1")
        first_snapshot = release.materialize(first, one)
        runtime = self.root / "runtime"
        release.install_public(runtime, first_snapshot, one)
        public = runtime / "live/public"
        inode = public.stat().st_ino
        (self.source / "public/client.js").write_bytes(b"version two")
        (self.source / "public/old.png").unlink()
        second, two = self.pack("r2", first / "manifest.json")
        snapshot = release.materialize(second, two, first_snapshot)
        release.install_public(runtime, snapshot, two, one)
        self.assertEqual(public.stat().st_ino, inode)
        self.assertEqual((public / "old.png").read_bytes(), b"old asset")
        self.assertEqual((public / "client.js").read_bytes(), b"version two")
        self.assertEqual(json.loads((public / "_deploy/version.json").read_text())["releaseSha256"], two["releaseSha256"])
        release.install_public(runtime, first_snapshot, one, two, full=True)
        self.assertEqual((public / "client.js").read_bytes(), b"version one")

    def test_corruption_and_extra_payload_rejected(self):
        first, _ = self.pack("r1")
        (first / "payload/public/client.js").write_bytes(b"tampered")
        with self.assertRaisesRegex(release.ReleaseError, "SHA256 mismatch"):
            release.verify_release(first)
        second, _ = self.pack("r2")
        (second / "payload/public/unlisted.js").write_bytes(b"extra")
        with self.assertRaisesRegex(release.ReleaseError, "inventory differs"):
            release.verify_release(second)

    def test_delta_missing_changed_file_rejected_even_with_rehashed_manifest(self):
        first, one = self.pack("r1")
        (self.source / "public/client.js").write_bytes(b"new version")
        second, two = self.pack("r2", first / "manifest.json")
        (second / "payload/public/client.js").unlink()
        two["payloadFiles"].pop("public/client.js")
        self.rewrite(second, two)
        with self.assertRaisesRegex(release.ReleaseError, "every changed"):
            release.verify_release(second, one)

    def test_path_traversal_credentials_reserved_and_outside_roots_rejected(self):
        for name in ["public/../../data/world.sqlite", "/public/x", "public\\x", "server/.env", "public/a.pem", "public/_deploy/version.json", "private/key.txt", "public/a\nb"]:
            with self.subTest(name=name), self.assertRaises(release.ReleaseError):
                release.safe_name(name)

    def test_local_scenes_and_mission_catalog_trigger_startup_hash_change(self):
        first, one = self.pack("r1")
        for index, name in enumerate(sorted(release.STARTUP_FILES), 2):
            (self.source / name).write_text("startup changed " + str(index))
            _, changed = self.pack("r" + str(index), first / "manifest.json")
            self.assertNotEqual(changed["startupSha256"], one["startupSha256"])

    def test_unsafe_live_symlink_rejected_before_copy(self):
        if os.name == "nt":
            self.skipTest("Windows symlink permission differs; path traversal tests still run")
        (self.root / "live").mkdir()
        (self.root / "outside").mkdir()
        (self.root / "live/public").symlink_to(self.root / "outside", target_is_directory=True)
        with self.assertRaisesRegex(release.ReleaseError, "Symlink"):
            release.checked_path(self.root / "live", "public/client.js")

    def prepare_runtime(self):
        first, manifest = self.pack("r1")
        runtime = self.root / "runtime"
        (runtime / "releases").mkdir(parents=True)
        saved = runtime / "releases/r1"
        shutil.move(str(first), str(saved))
        snapshot = release.materialize(saved, manifest)
        release.install_public(runtime, snapshot, manifest)
        release.atomic_copy(snapshot / "deploy/compose.production.yaml", runtime / "compose.yaml", manifest["files"]["deploy/compose.production.yaml"])
        release.atomic_json(runtime / "state/current.json", {"id": "r1", "releaseSha256": manifest["releaseSha256"],
            "image": "box-world:r1", "runtimeBackendSha256": manifest["backendSha256"]})
        return runtime, saved, manifest

    def stage_delta(self, runtime, first):
        path, manifest = self.pack("r2", first / "manifest.json")
        staged = runtime / "releases/r2"
        shutil.move(str(path), str(staged))
        return staged, manifest

    @contextlib.contextmanager
    def fake_host(self, events, compose_failure=False):
        info = {"Id": "fixture-container", "State": {"Running": True}}
        def build(snapshot, manifest):
            events.append("build")
            return "box-world:r2"
        def drain(*args):
            events.append("drain")
            return "a" * 32
        def live_health(settings, path):
            self.assertEqual(path, "/api/health")
            events.append("health")
            return {"ok": True, "drawguess": {"protocol": 1, "busy": 0}}
        def database(container_id, mode, *args):
            events.append(mode)
            if mode == "backup":
                return {"path": "/app/data/backups/fixture.sqlite", "integrity": "ok"}
            return {"busy": {"total": 0}} if mode == "status" else {}
        def compose(*args, **kwargs):
            events.append("compose")
            if compose_failure:
                raise release.ReleaseError("fixture compose failure after mutation")
            return ""
        with contextlib.ExitStack() as stack:
            for name, value in {"exclusive": lambda root: contextlib.nullcontext(), "container": lambda *args: info,
                "check_identity": lambda *args: None, "ensure_volume": lambda *args: None,
                "build_image": build, "drain_to_idle": drain, "db_command": database, "http_json": live_health,
                "compose": compose, "health_version": lambda *args, **kwargs: {"fixture": True}}.items():
                stack.enter_context(mock.patch.object(release, name, value))
            yield

    def test_static_apply_never_builds_drains_or_recreates_container(self):
        runtime, first, _ = self.prepare_runtime()
        (self.source / "public/client.js").write_bytes(b"new static")
        second, _ = self.stage_delta(runtime, first)
        events = []
        with self.fake_host(events), contextlib.redirect_stdout(io.StringIO()):
            release.apply(argparse.Namespace(root=str(runtime), release=str(second), wait_idle=0))
        self.assertEqual(events, [])
        self.assertEqual(release.read_json(runtime / "state/current.json")["id"], "r2")

    def test_failed_compose_is_conservatively_after_schema_boundary(self):
        runtime, first, _ = self.prepare_runtime()
        (self.source / "server/index.mjs").write_bytes(b"new backend")
        (self.source / "public/client.js").write_bytes(b"new static")
        second, _ = self.stage_delta(runtime, first)
        events = []
        with self.fake_host(events, compose_failure=True), self.assertRaisesRegex(release.ReleaseError, "fixture compose"):
            release.apply(argparse.Namespace(root=str(runtime), release=str(second), wait_idle=0))
        self.assertEqual(events, ["build", "drain", "health", "status", "backup", "assert-idle",
                                  "drain", "health", "status", "assert-idle", "compose"])
        self.assertNotIn("clear-drain", events)
        self.assertTrue(release.read_json(runtime / "state/failure.json")["containerRecreated"])
        self.assertEqual(release.read_json(runtime / "state/current.json")["id"], "r1")
        self.assertEqual((runtime / "live/public/client.js").read_bytes(), b"new static")

    def test_partial_public_copy_is_restored_before_recreation(self):
        runtime, first, _ = self.prepare_runtime()
        (self.source / "public/client.js").write_bytes(b"new static")
        second, _ = self.stage_delta(runtime, first)
        actual_install = release.install_public
        def partial(root, snapshot, manifest, previous=None, full=False):
            actual_install(root, snapshot, manifest, previous, full)
            if manifest["id"] == "r2":
                raise release.ReleaseError("fixture partial copy failure")
        with self.fake_host([]), mock.patch.object(release, "install_public", partial), self.assertRaisesRegex(release.ReleaseError, "partial copy"):
            release.apply(argparse.Namespace(root=str(runtime), release=str(second), wait_idle=0))
        self.assertEqual((runtime / "live/public/client.js").read_bytes(), b"version one")
        self.assertFalse(release.read_json(runtime / "state/failure.json")["containerRecreated"])


@unittest.skipUnless(shutil.which("node"), "Node24 required for fixture SQLite maintenance checks")
class SQLiteFixture(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory(prefix="box-world-deploy-sqlite-test-")
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        self.database = self.root / "fixture.sqlite"
        self.env = dict(os.environ, DATA_FILE=str(self.database))
        self.token = "a" * 32
        self.sql("CREATE TABLE yinwei_duels(id TEXT,status TEXT); CREATE TABLE garage_pk_sessions(id TEXT,status TEXT); CREATE TABLE test_values(value TEXT); INSERT INTO test_values VALUES('committed-in-WAL');")

    def sql(self, sql):
        body = "const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(process.env.DATA_FILE);db.exec('PRAGMA journal_mode=WAL');db.exec(" + json.dumps(sql) + ");db.close();"
        result = subprocess.run(["node", "-e", body], env=self.env, capture_output=True, text=True)
        self.assertEqual(result.returncode, 0, result.stderr)

    def command(self, mode, *arguments, expected=0):
        result = subprocess.run(["node", str(DEPLOY / "db-maintenance.mjs"), mode] + list(arguments), env=self.env, capture_output=True, text=True)
        self.assertEqual(result.returncode, expected, result.stderr)
        return json.loads(result.stdout) if result.stdout else result.stderr

    def test_active_match_defers_backup_without_changing_fixture(self):
        self.command("drain", self.token, "r1")
        self.sql("INSERT INTO yinwei_duels VALUES('d1','active'); INSERT INTO garage_pk_sessions VALUES('p1','pending');")
        self.assertEqual(self.command("status")["busy"]["total"], 2)
        self.command("assert-idle", self.token, expected=75)
        self.command("backup", self.token, "before.sqlite", expected=1)
        self.assertFalse((self.root / "backups/before.sqlite").exists())
        self.assertEqual(self.command("status")["busy"]["total"], 2)

    def test_vacuum_backup_integrity_and_token_ownership(self):
        self.command("drain", self.token, "r1")
        backup = self.command("backup", self.token, "before.sqlite")
        self.assertEqual(backup["integrity"], "ok")
        self.assertEqual(backup["sha256"], release.digest(self.root / "backups/before.sqlite"))
        self.command("clear-drain", "b" * 32, expected=1)
        self.assertTrue((self.root / "deploy-drain.json").exists())
        self.command("clear-drain", self.token)
        self.assertFalse((self.root / "deploy-drain.json").exists())
        self.command("backup", self.token, "another.sqlite", expected=1)

    def test_missing_database_never_created(self):
        self.database.unlink()
        self.command("status", expected=1)
        self.assertFalse(self.database.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
