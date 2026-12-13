#!/usr/bin/env python3
"""Box World release tool. Python 3.9+, standard library only.

Local package/verify commands never contact Docker or the running database.
Linux apply/status/cancel use the fixed compose project and external data volume.
"""
import argparse
import contextlib
import datetime
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import uuid

PROJECT = "box-world"
SCHEMA = 1
STARTUP_FILES = {"public/legacy/local-scenes.js", "public/legacy/data/mission-catalog.json"}
REQUIRED_FILES = STARTUP_FILES | {"package.json", "package-lock.json", ".npmrc", "server/index.mjs",
    "deploy/Dockerfile.backend", "deploy/compose.production.yaml", "deploy/db-maintenance.mjs"}
BACKEND_DEPLOY = {"deploy/Dockerfile.backend", "deploy/db-maintenance.mjs", "deploy/compose.production.yaml"}
DEPLOY_FILES = BACKEND_DEPLOY | {"deploy/release.py", "deploy/README-PRODUCTION.md",
    "deploy/nginx.locations.conf", "deploy/nginx.http.conf", "deploy/test-release.py"}
HASH = re.compile(r"^[a-f0-9]{64}$")
IDENTIFIER = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$")


class ReleaseError(Exception):
    pass


class Deferred(ReleaseError):
    pass


def utc():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def digest(path):
    result = hashlib.sha256()
    with Path(path).open("rb") as handle:
        for block in iter(lambda: handle.read(1024 * 1024), b""):
            result.update(block)
    return result.hexdigest()


def identifier(value):
    if not isinstance(value, str) or not IDENTIFIER.fullmatch(value) or value in (".", ".."):
        raise ReleaseError("Invalid release ID: use 1-80 ASCII letters, digits, dot, dash, underscore")
    return value


def safe_name(name):
    if not isinstance(name, str) or not name or "\\" in name or len(name) > 1000:
        raise ReleaseError("Invalid manifest filename: " + repr(name))
    parts = name.split("/")
    if any(not part or part in (".", "..") or ":" in part or any(ord(c) < 32 or ord(c) == 127 for c in part) for part in parts):
        raise ReleaseError("Unsafe manifest filename: " + repr(name))
    if any(part.startswith(".") for part in parts) and name != ".npmrc":
        raise ReleaseError("Hidden files are forbidden in release payload: " + repr(name))
    if name not in {"package.json", "package-lock.json", ".npmrc"} and not name.startswith(("public/", "server/")) and name not in DEPLOY_FILES:
        raise ReleaseError("File outside the deployment allowlist: " + name)
    if name.startswith("public/_deploy/"):
        raise ReleaseError("public/_deploy is reserved for deployment version metadata")
    if re.search(r"\.(?:sqlite(?:3)?(?:-(?:wal|shm))?|db(?:-(?:wal|shm))?|env|pem|key|p12|pfx)$", name, re.I):
        raise ReleaseError("Runtime data/credentials are forbidden: " + name)
    return name


def checked_path(root, name):
    safe_name(name)
    root = Path(root).absolute()
    current = root
    if root.is_symlink():
        raise ReleaseError("Symlink root is forbidden: " + str(root))
    for part in PurePosixPath(name).parts:
        current = current / part
        if current.is_symlink():
            raise ReleaseError("Symlink in release/live path: " + str(current))
    try:
        current.resolve().relative_to(root.resolve())
    except ValueError:
        raise ReleaseError("Filename escapes its root")
    return current


def atomic_bytes(path, body, mode=0o644):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".deploy-" + uuid.uuid4().hex + ".tmp")
    try:
        with temporary.open("xb") as handle:
            handle.write(body)
            handle.flush()
            os.fsync(handle.fileno())
        os.chmod(temporary, mode)
        os.replace(temporary, path)
    finally:
        if temporary.exists():
            temporary.unlink()


def atomic_json(path, value, mode=0o644):
    atomic_bytes(path, canonical(value) + b"\n", mode)


def atomic_copy(source, destination, expected):
    destination.parent.mkdir(parents=True, exist_ok=True)
    temporary = destination.with_name(destination.name + ".deploy-" + uuid.uuid4().hex + ".tmp")
    try:
        shutil.copyfile(source, temporary)
        if digest(temporary) != expected:
            raise ReleaseError("File changed or copy corrupted: " + str(source))
        os.chmod(temporary, 0o644)
        os.replace(temporary, destination)
    finally:
        if temporary.exists():
            temporary.unlink()


def read_json(path):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise ReleaseError("Cannot read JSON " + str(path) + ": " + str(error))


def is_backend(name):
    return name.startswith("server/") or name in {"package.json", "package-lock.json", ".npmrc"} or name in BACKEND_DEPLOY


def subset_hash(files, predicate):
    return hashlib.sha256(canonical({name: sha for name, sha in files.items() if predicate(name)})).hexdigest()


def manifest_hash(manifest):
    return hashlib.sha256(canonical({key: value for key, value in manifest.items() if key != "releaseSha256"})).hexdigest()


def validate_manifest(manifest):
    if not isinstance(manifest, dict) or manifest.get("schema") != SCHEMA:
        raise ReleaseError("Unsupported manifest schema")
    identifier(manifest.get("id"))
    if manifest.get("baseId") is not None:
        identifier(manifest["baseId"])
    files, payload = manifest.get("files"), manifest.get("payloadFiles")
    if not isinstance(files, dict) or not isinstance(payload, dict) or not isinstance(manifest.get("removedFiles"), list):
        raise ReleaseError("Invalid manifest file collections")
    for name, sha in list(files.items()) + list(payload.items()):
        safe_name(name)
        if not isinstance(sha, str) or not HASH.fullmatch(sha):
            raise ReleaseError("Invalid SHA256 for " + name)
    if not REQUIRED_FILES.issubset(files):
        raise ReleaseError("Release is missing required files: " + ", ".join(sorted(REQUIRED_FILES - set(files))))
    for name in manifest["removedFiles"]:
        safe_name(name)
    if len(set(manifest["removedFiles"])) != len(manifest["removedFiles"]):
        raise ReleaseError("Duplicate removed filenames")
    if any(files.get(name) != sha for name, sha in payload.items()) or any(name in files for name in manifest["removedFiles"]):
        raise ReleaseError("Payload/removed file map conflicts with release file map")
    expected_backend = subset_hash(files, is_backend)
    expected_startup = subset_hash(files, lambda name: name in STARTUP_FILES)
    if manifest.get("backendSha256") != expected_backend or manifest.get("startupSha256") != expected_startup:
        raise ReleaseError("Backend/startup hash mismatch")
    if manifest.get("releaseSha256") != manifest_hash(manifest):
        raise ReleaseError("Manifest release SHA256 mismatch")
    if manifest.get("baseId") is None and (payload != files or manifest["removedFiles"]):
        raise ReleaseError("First deployment must contain the full payload")
    return manifest


def load_manifest(path):
    return validate_manifest(read_json(path))


def changed_files(files, base_files):
    return {name: sha for name, sha in files.items() if base_files.get(name) != sha}


def verify_release(release, base=None):
    release = Path(release).absolute()
    if release.is_symlink():
        raise ReleaseError("Symlink release directory is forbidden")
    manifest = load_manifest(release / "manifest.json")
    if base is not None:
        if manifest["baseId"] != base["id"]:
            raise ReleaseError("Delta does not match the currently deployed release")
        if manifest["payloadFiles"] != changed_files(manifest["files"], base["files"]):
            raise ReleaseError("Delta must contain every changed/new file and only those files")
        if set(manifest["removedFiles"]) != set(base["files"]) - set(manifest["files"]):
            raise ReleaseError("Delta removed-file list does not match its base")
    payload = release / "payload"
    actual = set()
    if payload.is_symlink() or not payload.is_dir():
        raise ReleaseError("Missing or unsafe payload directory")
    for directory, dirs, names in os.walk(payload, followlinks=False):
        for entry in dirs + names:
            if (Path(directory) / entry).is_symlink():
                raise ReleaseError("Symlink payload entry is forbidden")
        for name in names:
            item = Path(directory) / name
            relative = item.relative_to(payload).as_posix()
            safe_name(relative)
            actual.add(relative)
    if actual != set(manifest["payloadFiles"]):
        raise ReleaseError("Payload file inventory differs from the manifest")
    for name, sha in manifest["payloadFiles"].items():
        if digest(checked_path(payload, name)) != sha:
            raise ReleaseError("Payload SHA256 mismatch: " + name)
    sums = "".join(sha + "  payload/" + name + "\n" for name, sha in sorted(manifest["payloadFiles"].items()))
    if (release / "SHA256SUMS").read_text(encoding="utf-8") != sums:
        raise ReleaseError("SHA256SUMS differs from manifest")
    return manifest


def collect_source(source):
    source = Path(source).absolute()
    npmrc = (source / ".npmrc").read_text(encoding="utf-8")
    if re.search(r"(?im)^\s*[^#;\n]*(?:_auth|token|password|username)\s*=", npmrc):
        raise ReleaseError(".npmrc contains authentication settings; remove credentials before packaging")
    paths = {"package.json", "package-lock.json", ".npmrc"}
    for prefix in ("server", "public"):
        root = source / prefix
        if not root.is_dir() or root.is_symlink():
            raise ReleaseError("Required source directory missing/unsafe: " + str(root))
        for directory, dirs, names in os.walk(root, followlinks=False):
            for name in dirs + names:
                if (Path(directory) / name).is_symlink():
                    raise ReleaseError("Symlink source entry is forbidden")
            for name in names:
                paths.add((Path(directory) / name).relative_to(source).as_posix())
    paths.update(name for name in DEPLOY_FILES if (source / name).is_file())
    return {safe_name(name): digest(checked_path(source, name)) for name in sorted(paths)}


def package(args):
    release_id = identifier(args.id)
    source, out = Path(args.source).absolute(), Path(args.out).absolute()
    if out.exists():
        raise ReleaseError("Output already exists; use a fresh release directory")
    base = load_manifest(args.base) if args.base else None
    if base and base["id"] == release_id:
        raise ReleaseError("A new release must have a new ID")
    files = collect_source(source)
    manifest = {"schema": SCHEMA, "id": release_id, "baseId": base["id"] if base else None,
        "createdUtc": utc(), "files": files, "payloadFiles": changed_files(files, base["files"] if base else {}),
        "removedFiles": sorted(set(base["files"] if base else {}) - set(files)),
        "backendSha256": subset_hash(files, is_backend), "startupSha256": subset_hash(files, lambda name: name in STARTUP_FILES)}
    manifest["releaseSha256"] = manifest_hash(manifest)
    validate_manifest(manifest)
    out.mkdir(parents=True)
    (out / "payload").mkdir()
    for name, sha in manifest["payloadFiles"].items():
        atomic_copy(checked_path(source, name), checked_path(out / "payload", name), sha)
    atomic_json(out / "manifest.json", manifest)
    sums = "".join(sha + "  payload/" + name + "\n" for name, sha in sorted(manifest["payloadFiles"].items()))
    atomic_bytes(out / "SHA256SUMS", sums.encode("utf-8"))
    verify_release(out, base)
    print(json.dumps({"id": release_id, "release": str(out), "files": len(files), "payloadFiles": len(manifest["payloadFiles"]),
        "payloadBytes": sum((out / "payload" / name).stat().st_size for name in manifest["payloadFiles"]),
        "releaseSha256": manifest["releaseSha256"]}, ensure_ascii=False))


def materialize(release, manifest, base_snapshot=None):
    snapshot = release / "snapshot"
    if snapshot.exists():
        verify_snapshot(snapshot, manifest)
        return snapshot
    temporary = release / ("snapshot-building-" + uuid.uuid4().hex)
    temporary.mkdir()
    try:
        for name, sha in manifest["files"].items():
            origin = release / "payload" if name in manifest["payloadFiles"] else base_snapshot
            if origin is None:
                raise ReleaseError("Delta base snapshot is required")
            atomic_copy(checked_path(origin, name), checked_path(temporary, name), sha)
        os.replace(temporary, snapshot)
    except Exception:
        # Keep partial staging for inspection; never recursively delete a calculated path.
        raise
    return snapshot


def verify_snapshot(snapshot, manifest):
    for name, sha in manifest["files"].items():
        path = checked_path(snapshot, name)
        if not path.is_file() or digest(path) != sha:
            raise ReleaseError("Snapshot SHA256 mismatch: " + name)


def install_public(root, snapshot, manifest, previous=None, full=False):
    live = root / "live"
    live.mkdir(parents=True, exist_ok=True)
    (live / "public").mkdir(exist_ok=True)
    for directory in (live, live / "public", live / "public" / "_deploy"):
        if directory.is_symlink():
            raise ReleaseError("Symlink in stable public/version path: " + str(directory))
    changed = manifest["files"] if full or previous is None else changed_files(manifest["files"], previous["files"])
    for name, sha in sorted(changed.items()):
        if name.startswith("public/"):
            atomic_copy(checked_path(snapshot, name), checked_path(live, name), sha)
    # Removed assets intentionally remain available to already-open clients.
    atomic_json(live / "public" / "_deploy" / "version.json", {"releaseId": manifest["id"],
        "releaseSha256": manifest["releaseSha256"], "backendSha256": manifest["backendSha256"], "publishedUtc": utc()})


def run(command, env=None, capture=True):
    result = subprocess.run(command, check=False, text=True, encoding="utf-8", errors="replace", env=env,
        stdout=subprocess.PIPE if capture else None, stderr=subprocess.PIPE if capture else None)
    if result.returncode:
        raise ReleaseError("Command failed (" + str(result.returncode) + "): " + " ".join(command[:5]) +
            ("\n" + result.stderr.strip() if capture else ""))
    return result.stdout.strip() if capture else ""


def config(root):
    path = root / "config.json"
    if path.exists():
        value = read_json(path)
    else:
        value = {"port": 31973, "publicOrigin": "https://hezi.kuocai.cn", "dataVolume": "box-world-data"}
        atomic_json(path, value, 0o600)
    if not isinstance(value.get("port"), int) or not 1024 <= value["port"] <= 65535:
        raise ReleaseError("Invalid loopback port in config.json")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,100}", value.get("dataVolume", "")):
        raise ReleaseError("Invalid external data volume")
    if not re.fullmatch(r"https://[A-Za-z0-9.-]+(?::[0-9]+)?", value.get("publicOrigin", "")):
        raise ReleaseError("publicOrigin must be an HTTPS origin with no path")
    return value


def compose(root, settings, image, *arguments, capture=True):
    env = os.environ.copy()
    env.update({"BOX_WORLD_ROOT": str(root), "BOX_WORLD_IMAGE": image, "BOX_WORLD_PORT": str(settings["port"]),
        "BOX_WORLD_ORIGIN": settings["publicOrigin"], "BOX_WORLD_DATA_VOLUME": settings["dataVolume"]})
    return run(["docker", "compose", "--project-name", PROJECT, "--project-directory", str(root),
        "-f", str(root / "compose.yaml")] + list(arguments), env, capture)


def container(root, settings, image):
    result = compose(root, settings, image, "ps", "--all", "--quiet", "game").splitlines()
    if len(result) > 1:
        raise ReleaseError("More than one game container exists; refusing to continue")
    if not result:
        return None
    info = read_docker(["docker", "inspect", result[0]])[0]
    return info


def read_docker(command):
    try:
        return json.loads(run(command))
    except ValueError as error:
        raise ReleaseError("Docker returned invalid JSON: " + str(error))


def check_identity(info, root, settings):
    if info is None:
        return
    labels = info.get("Config", {}).get("Labels", {}) or {}
    if labels.get("com.docker.compose.project") != PROJECT or labels.get("com.docker.compose.service") != "game":
        raise ReleaseError("Existing container is outside fixed compose identity")
    data = [mount for mount in info["Mounts"] if mount["Destination"] == "/app/data"]
    public = [mount for mount in info["Mounts"] if mount["Destination"] == "/app/public"]
    if len(data) != 1 or data[0].get("Name") != settings["dataVolume"]:
        raise ReleaseError("Data volume identity differs; refusing to deploy into another database")
    if len(public) != 1 or public[0].get("Source") != str(root / "live" / "public") or public[0].get("RW") is not False:
        raise ReleaseError("Stable read-only public bind mount differs")
    bindings = info.get("HostConfig", {}).get("PortBindings", {}).get("3000/tcp", [])
    if len(bindings) != 1 or bindings[0].get("HostIp") != "127.0.0.1" or bindings[0].get("HostPort") != str(settings["port"]):
        raise ReleaseError("Backend must use the configured loopback-only port")


def db_command(container_id, mode, *arguments):
    # The first cutover still targets the old container. Run the checker beside
    # this manifest-verified release tool, never its stale /app copy or a DB patch.
    try:
        source = Path(__file__).resolve().with_name("db-maintenance.mjs").read_bytes()
    except OSError as error:
        raise ReleaseError("Packaged database maintenance checker is unavailable: " + str(error)) from error
    result = subprocess.run(["docker", "exec", "-i", container_id, "node", "--input-type=module", "-", mode] + list(arguments),
        input=source, check=False, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if result.returncode:
        detail = result.stderr.decode("utf-8", errors="replace") if isinstance(result.stderr, bytes) else result.stderr
        raise ReleaseError("Database maintenance command failed (" + str(result.returncode) + "): " + detail.strip())
    try:
        return json.loads(result.stdout)
    except ValueError as error:
        raise ReleaseError("Database maintenance returned invalid JSON: " + str(error)) from error


def http_json(settings, path):
    request = urllib.request.Request("http://127.0.0.1:" + str(settings["port"]) + path, headers={"Cache-Control": "no-cache"})
    with urllib.request.urlopen(request, timeout=5) as response:
        value = json.load(response)
        if path == "/api/health":
            value["_deploymentDrainSupported"] = response.headers.get("X-Box-World-Deployment-Drain") == "1"
        return value


def health_version(root, settings, manifest, image, runtime_backend_hash, timeout=90):
    deadline = time.monotonic() + timeout
    last = "not yet checked"
    while True:
        try:
            health = http_json(settings, "/api/health")
            version = http_json(settings, "/_deploy/version.json")
            info = container(root, settings, image)
            check_identity(info, root, settings)
            if not info or not info.get("State", {}).get("Running") or health.get("ok") is not True:
                raise ReleaseError("Game health/running state failed")
            if version.get("releaseSha256") != manifest["releaseSha256"] or version.get("releaseId") != manifest["id"]:
                raise ReleaseError("HTTP static release hash differs")
            labels = info.get("Config", {}).get("Labels", {}) or {}
            if labels.get("io.box-world.backend-sha256") != runtime_backend_hash:
                raise ReleaseError("Running image backend hash differs")
            return {"health": health, "version": version, "containerId": info["Id"], "runtimeBackendSha256": runtime_backend_hash}
        except Exception as error:
            last = str(error)
            if time.monotonic() >= deadline:
                raise ReleaseError("Health/version verification failed: " + last)
            time.sleep(2)


@contextlib.contextmanager
def exclusive(root):
    if os.name != "posix":
        raise ReleaseError("apply/status/rollback/cancel require the Linux Docker host")
    import fcntl
    root.mkdir(parents=True, exist_ok=True)
    with (root / ".deploy.lock").open("a+") as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise ReleaseError("Another deployment is running")
        yield


def load_current(root):
    path = root / "state" / "current.json"
    if not path.exists():
        return None, None, None
    state = read_json(path)
    current_id = identifier(state.get("id"))
    release = root / "releases" / current_id
    manifest = load_manifest(release / "manifest.json")
    if state.get("releaseSha256") != manifest["releaseSha256"]:
        raise ReleaseError("Current deployment state hash differs from saved manifest")
    return state, manifest, release / "snapshot"


def ensure_volume(settings, first):
    exists = subprocess.run(["docker", "volume", "inspect", settings["dataVolume"]], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0
    if not exists:
        if not first:
            raise ReleaseError("Configured data volume disappeared; refusing to create an empty replacement")
        run(["docker", "volume", "create", "--label", "io.box-world.data=production", settings["dataVolume"]])


def build_image(snapshot, manifest):
    image = PROJECT + ":" + manifest["id"]
    context = snapshot.parent / "backend-build"
    context.mkdir(exist_ok=True)
    for name, sha in manifest["files"].items():
        if is_backend(name):
            atomic_copy(checked_path(snapshot, name), checked_path(context, name), sha)
    run(["docker", "build", "--label", "io.box-world.release=" + manifest["id"], "--label",
        "io.box-world.backend-sha256=" + manifest["backendSha256"], "-t", image,
        "-f", str(context / "deploy" / "Dockerfile.backend"), str(context)], capture=False)
    return image


def pending_record(root, manifest, token, image, backup=None):
    value = {"id": manifest["id"], "releaseSha256": manifest["releaseSha256"], "token": token,
        "image": image, "updatedUtc": utc(), "backup": backup, "drainExpiresAt": int(time.time() * 1000) + 15 * 60 * 1000}
    atomic_json(root / "state" / "pending.json", value, 0o600)
    return value


def busy_with_live(root, settings, info):
    # SQLite cannot observe process-local drawing rooms. Read the deployed
    # manifest, never the incoming payload, to determine whether live counts
    # are mandatory during this cutover.
    _, current, _ = load_current(root)
    required = current is not None and "server/drawguess-rooms.mjs" in current["files"]
    health = http_json(settings, "/api/health")
    if not isinstance(health, dict) or health.get("ok") is not True:
        raise ReleaseError("Live gameplay health is unavailable; refusing cutover")
    drawing = health.get("drawguess")
    if "drawguess" not in health:
        if required:
            raise ReleaseError("Deployed drawing rooms did not report live activity; refusing cutover")
        drawing_count = 0
    else:
        if (not isinstance(drawing, dict) or type(drawing.get("protocol")) is not int or drawing["protocol"] != 1
                or type(drawing.get("busy")) is not int or not 0 <= drawing["busy"] <= 9007199254740991):
            raise ReleaseError("Invalid live drawing-room activity count; refusing cutover")
        drawing_count = drawing["busy"]
    result = db_command(info["Id"], "status")
    busy = result.get("busy") if isinstance(result, dict) else None
    if (not isinstance(busy, dict) or type(busy.get("total")) is not int
            or not 0 <= busy["total"] <= 9007199254740991 or "drawguess" in busy
            or busy["total"] + drawing_count > 9007199254740991):
        raise ReleaseError("Invalid combined gameplay activity count; refusing cutover")
    return {**result, "busy": {**busy, "drawguess": drawing_count, "total": busy["total"] + drawing_count}}


def drain_to_idle(root, settings, info, manifest, image, wait_seconds):
    health = http_json(settings, "/api/health")
    if health.get("_deploymentDrainSupported") is not True:
        raise ReleaseError("Running backend does not advertise match-admission drain support; safe cutover is unavailable")
    pending_path = root / "state" / "pending.json"
    previous = read_json(pending_path) if pending_path.exists() else None
    if previous and previous.get("id") != manifest["id"]:
        raise ReleaseError("Another release is pending; cancel or resume it first")
    token = previous["token"] if previous else uuid.uuid4().hex
    db_command(info["Id"], "drain", token, manifest["id"])
    pending_record(root, manifest, token, image)
    deadline = time.monotonic() + wait_seconds
    while True:
        result = busy_with_live(root, settings, info)
        if result["busy"]["total"] == 0:
            return token
        if time.monotonic() >= deadline:
            raise Deferred("Active or unsettled gameplay exists (duel, garage PK, antguard, capture, world battle, team combat or drawing rooms: " + json.dumps(result["busy"]) +
                "). Release remains staged; new gameplay admissions are paused for up to 15 minutes. Let current play or authoritative settlement finish, then retry apply, or run cancel.")
        db_command(info["Id"], "drain", token, manifest["id"])
        time.sleep(min(3, max(0.1, deadline - time.monotonic())))


def clear_pending(root, info=None):
    path = root / "state" / "pending.json"
    if path.exists():
        pending = read_json(path)
        if info and info.get("State", {}).get("Running"):
            db_command(info["Id"], "clear-drain", pending["token"])
        path.unlink()


def apply(args):
    root, release = Path(args.root).absolute(), Path(args.release).absolute()
    with exclusive(root):
        settings = config(root)
        state, base, base_snapshot = load_current(root)
        header = load_manifest(release / "manifest.json")
        manifest = verify_release(release, base if state and state["id"] != header["id"] and header["baseId"] else None)
        expected = root / "releases" / manifest["id"]
        if release != expected:
            raise ReleaseError("Stage the release at " + str(expected))
        if not state and manifest["baseId"] is not None:
            raise ReleaseError("First deployment cannot use a delta")
        pending_path = root / "state" / "pending.json"
        if pending_path.exists() and read_json(pending_path).get("id") != manifest["id"]:
            raise ReleaseError("Another release is pending; cancel or resume it before any update")
        if state and state["id"] == manifest["id"]:
            print(json.dumps(health_version(root, settings, manifest, state["image"], state["runtimeBackendSha256"])))
            return
        if base:
            verify_snapshot(base_snapshot, base)
        snapshot = materialize(release, manifest, base_snapshot)
        restart = not state or manifest["backendSha256"] != base["backendSha256"] or manifest["startupSha256"] != base["startupSha256"]
        # Keep the host compose file stable. A changed compose template requires recreation.
        template = snapshot / "deploy" / "compose.production.yaml"
        compose_path = root / "compose.yaml"
        if state and (not compose_path.exists() or digest(compose_path) != base["files"]["deploy/compose.production.yaml"]):
            raise ReleaseError("Host compose file was changed outside release tooling")
        if not state:
            atomic_copy(template, compose_path, manifest["files"]["deploy/compose.production.yaml"])
        info = container(root, settings, state["image"] if state else PROJECT + ":" + manifest["id"])
        check_identity(info, root, settings)
        if state and (not info or not info.get("State", {}).get("Running")):
            raise ReleaseError("Managed game is not running; investigate before applying an update")
        if not state and info:
            raise ReleaseError("An unmanaged first-deploy container already exists")
        ensure_volume(settings, not state)
        image = build_image(snapshot, manifest) if restart else state["image"]
        token, backup = None, None
        published, recreated, committed = False, False, False
        try:
            if restart and info:
                token = drain_to_idle(root, settings, info, manifest, image, args.wait_idle)
                before_backup = busy_with_live(root, settings, info)["busy"]
                if before_backup["total"]:
                    raise Deferred("Gameplay became busy before backup; cutover deferred: " + json.dumps(before_backup))
                backup_name = manifest["id"] + "-" + datetime.datetime.now(datetime.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:6] + ".sqlite"
                backup = db_command(info["Id"], "backup", token, backup_name)
                pending_record(root, manifest, token, image, backup)
                db_command(info["Id"], "assert-idle", token)
            published = True
            install_public(root, snapshot, manifest, base)
            if restart:
                atomic_copy(template, compose_path, manifest["files"]["deploy/compose.production.yaml"])
                if info:
                    # Public copy may take time: renew admission lock and recheck just before stopping.
                    db_command(info["Id"], "drain", token, manifest["id"])
                    final_matches = busy_with_live(root, settings, info)["busy"]
                    if final_matches["total"]:
                        install_public(root, base_snapshot, base, manifest, full=True)
                        atomic_copy(base_snapshot / "deploy/compose.production.yaml", compose_path, base["files"]["deploy/compose.production.yaml"])
                        published = False
                        raise Deferred("A match was admitted while the drain expired; public restored, cutover deferred. Retry apply or cancel.")
                    db_command(info["Id"], "assert-idle", token)
                # The replacement is a single-instance cutover; it disconnects WebSockets briefly.
                # Mark the possible schema-changing boundary before Docker can stop/create.
                recreated = True
                compose(root, settings, image, "up", "-d", "--no-deps", "--force-recreate", "game", capture=False)
            verified = health_version(root, settings, manifest, image, manifest["backendSha256"])
            new_state = {"id": manifest["id"], "releaseSha256": manifest["releaseSha256"], "image": image,
                "runtimeBackendSha256": manifest["backendSha256"], "appliedUtc": utc(), "previousId": state["id"] if state else None,
                "backup": backup, "backendRecreated": restart, "dataVolume": settings["dataVolume"], "root": str(root)}
            atomic_json(release / "applied.json", new_state, 0o600)
            clear_pending(root, container(root, settings, image))
            atomic_json(root / "state" / "current.json", new_state, 0o600)
            committed = True
            print(json.dumps({"applied": new_state, "verification": verified}, ensure_ascii=False))
        except Deferred:
            raise
        except Exception as error:
            # Before container recreation it is safe to restore static bytes without touching DB.
            # After recreation migrations may already have committed: do not silently run old code.
            if published and not recreated and not committed and base:
                install_public(root, base_snapshot, base, manifest, full=True)
                atomic_copy(base_snapshot / "deploy" / "compose.production.yaml", compose_path, base["files"]["deploy/compose.production.yaml"])
            pending_path = root / "state" / "pending.json"
            if not recreated and info and pending_path.exists() and read_json(pending_path).get("id") == manifest["id"]:
                try:
                    clear_pending(root, info)
                except Exception as cleanup:
                    print("Drain cleanup failed: " + str(cleanup), file=sys.stderr)
            atomic_json(root / "state" / "failure.json", {"releaseId": manifest["id"], "atUtc": utc(), "error": str(error),
                "containerRecreated": recreated, "backup": backup, "action": "inspect logs and use documented rollback; no automatic DB restore"}, 0o600)
            raise


def status(args):
    root = Path(args.root).absolute()
    with exclusive(root):
        settings = config(root)
        state, manifest, _ = load_current(root)
        if not state:
            print(json.dumps({"deployed": False, "config": settings}))
            return
        info = container(root, settings, state["image"])
        check_identity(info, root, settings)
        result = {"state": state, "container": {"id": info["Id"], "state": info["State"]} if info else None,
            "pending": read_json(root / "state" / "pending.json") if (root / "state" / "pending.json").exists() else None}
        if info and info["State"].get("Running"):
            result["database"] = busy_with_live(root, settings, info)
            result["verification"] = health_version(root, settings, manifest, state["image"], state["runtimeBackendSha256"], timeout=0)
        print(json.dumps(result, ensure_ascii=False))


def cancel(args):
    root = Path(args.root).absolute()
    with exclusive(root):
        settings = config(root)
        state, _, _ = load_current(root)
        if not state:
            raise ReleaseError("No managed current release")
        info = container(root, settings, state["image"])
        check_identity(info, root, settings)
        if not info or not info["State"].get("Running"):
            raise ReleaseError("Cannot clear drain while game is stopped; inspect pending state and data volume manually")
        clear_pending(root, info)
        print(json.dumps({"cancelled": True, "currentRelease": state["id"]}))


def rollback(args):
    root = Path(args.root).absolute()
    with exclusive(root):
        settings = config(root)
        state, current, current_snapshot = load_current(root)
        if not state:
            raise ReleaseError("No deployed release")
        if (root / "state" / "pending.json").exists():
            raise ReleaseError("A release is pending; cancel or resume it before rollback")
        target_id = identifier(args.to)
        target_release = root / "releases" / target_id
        target = load_manifest(target_release / "manifest.json")
        snapshot = target_release / "snapshot"
        verify_snapshot(snapshot, target)
        restart = target["backendSha256"] != current["backendSha256"] or target["startupSha256"] != current["startupSha256"]
        if restart:
            # A backward schema-compatible code rollback needs an explicit operator decision.
            # Data restore is deliberately a separate, documented offline operation.
            raise ReleaseError("Backend/startup-data rollback is not automated because schema migrations may be irreversible. "
                "Retain the backup and follow README-PRODUCTION.md; static-only rollback remains available.")
        info = container(root, settings, state["image"])
        check_identity(info, root, settings)
        if not info or not info["State"].get("Running"):
            raise ReleaseError("Game must be running for static-only rollback")
        try:
            install_public(root, snapshot, target, current, full=True)
            verified = health_version(root, settings, target, state["image"], state["runtimeBackendSha256"])
            new_state = dict(state, id=target_id, releaseSha256=target["releaseSha256"], previousId=state["id"], appliedUtc=utc(), backendRecreated=False)
            atomic_json(root / "state" / "current.json", new_state, 0o600)
        except Exception:
            install_public(root, current_snapshot, current, target, full=True)
            raise
        print(json.dumps({"rolledBack": new_state, "verification": verified}, ensure_ascii=False))


def parser():
    result = argparse.ArgumentParser(description=__doc__)
    sub = result.add_subparsers(dest="command", required=True)
    pack = sub.add_parser("package", help="create full/delta release without Docker or DB access")
    pack.add_argument("--source", required=True)
    pack.add_argument("--out", required=True)
    pack.add_argument("--id", required=True)
    pack.add_argument("--base", help="previous manifest.json; omit on first deploy")
    pack.set_defaults(func=package)
    check = sub.add_parser("verify", help="validate staged payload hashes and inventory")
    check.add_argument("--release", required=True)
    check.add_argument("--base", help="base manifest.json for exact delta completeness validation")
    check.set_defaults(func=lambda args: print(json.dumps({"verified": verify_release(args.release, load_manifest(args.base) if args.base else None)["id"]})))
    for name, func in (("apply", apply), ("status", status), ("cancel", cancel), ("rollback", rollback)):
        command = sub.add_parser(name)
        command.add_argument("--root", default="/opt/box-world")
        if name == "apply":
            command.add_argument("--release", required=True)
            command.add_argument("--wait-idle", type=int, default=0, help="wait up to N seconds for active/pending matches; otherwise defer with exit75")
        if name == "rollback":
            command.add_argument("--to", required=True, help="saved static-only target release ID")
        command.set_defaults(func=func)
    return result


def main():
    args = parser().parse_args()
    try:
        if getattr(args, "wait_idle", 0) < 0 or getattr(args, "wait_idle", 0) > 3600:
            raise ReleaseError("wait-idle must be between 0 and 3600 seconds")
        args.func(args)
    except Deferred as error:
        print(str(error), file=sys.stderr)
        return 75
    except (ReleaseError, OSError, KeyError, ValueError) as error:
        print(str(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
