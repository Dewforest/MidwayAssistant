"""Build the Windows ZIP. Only the release owner has the key for --publish."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "dist"
PROGRAM = DIST / "MidwayAssistant.exe"
BUNDLE = DIST / "MidwayAssistant-Windows-x64.zip"
MANIFEST = DIST / "update.json"
REPO = "Dewforest/MidwayAssistant"


def run(*args, **kwargs):
    subprocess.run(args, cwd=ROOT, check=True, **kwargs)


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT, text=True).strip()


def build(version):
    DIST.mkdir(exist_ok=True)
    MANIFEST.unlink(missing_ok=True)
    run(sys.executable, "pack.py")
    winres = shutil.which("go-winres")
    if not winres:
        go_path = subprocess.check_output(["go", "env", "GOPATH"], text=True).strip()
        winres = Path(go_path.split(os.pathsep)[0]) / "bin" / ("go-winres.exe" if os.name == "nt" else "go-winres")
    run(winres, "simply", "--arch", "amd64", "--manifest", "gui", "--icon", "icon.png",
        "--product-version", version, "--file-version", version, "--product-name", "迷乱奇境 · 技能助手",
        "--file-description", "Dota 2 迷乱奇境技能助手", "--original-filename", PROGRAM.name)
    run("go", "build", "-trimpath", "-buildvcs=false", "-ldflags=-s -w -H=windowsgui",
        "-o", PROGRAM, ".", env=dict(os.environ, GOOS="windows", GOARCH="amd64", CGO_ENABLED="0"))
    files = {
        PROGRAM.name: PROGRAM.read_bytes(),
        "使用说明.txt": (ROOT / "使用说明.txt").read_text(encoding="utf-8").replace("\n", "\r\n").encode("utf-8-sig"),
        "NOTICE.txt": (ROOT / "NOTICE.txt").read_bytes(),
        "licenses/GO-OLE-LICENSE.txt": (ROOT / "GO-OLE-LICENSE.txt").read_bytes(),
    }
    for name in ("ORT-LICENSE.txt", "Paddle-LICENSE.txt", "ThirdPartyNotices.txt"):
        files["licenses/" + name] = (ROOT / "ocr" / name).read_bytes()
    with ZipFile(BUNDLE, "w") as archive:
        for name, data in files.items():
            archive.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
    print(BUNDLE.name, hashlib.sha256(BUNDLE.read_bytes()).hexdigest())


def sign(version, key_path):
    from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

    key = Ed25519PrivateKey.from_private_bytes(key_path.read_bytes())
    if key.public_key().public_bytes_raw() != base64.b64decode((ROOT / "update.pub").read_bytes()):
        raise SystemExit("Signing key does not match update.pub")
    package = hashlib.sha256(BUNDLE.read_bytes()).hexdigest()
    exe = hashlib.sha256(PROGRAM.read_bytes()).hexdigest()
    message = f"MidwayAssistant/windows-amd64\n{version}\n{package}\n{exe}\n".encode()
    manifest = dict(version=version, zipSHA256=package, exeSHA256=exe,
                    signature=base64.b64encode(key.sign(message)).decode())
    MANIFEST.write_bytes(json.dumps(manifest, indent=2).encode() + b"\n")
    run("go", "test", "-count=1", "./...", env=dict(os.environ, MIDWAY_RELEASE_DIR=str(DIST)))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--key", type=Path, help="path to the 32-byte Ed25519 signing key outside this repository")
    cli.add_argument("--publish", action="store_true", help="create a stable public GitHub release from main")
    options = cli.parse_args()
    version = (ROOT / "VERSION").read_text().strip()
    if not re.fullmatch(r"(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}", version):
        cli.error("VERSION must be a stable X.Y.Z")
    if options.publish and not options.key:
        cli.error("--publish requires --key")
    if options.key and ROOT in options.key.resolve().parents:
        cli.error("Keep the private key outside the repository")
    if options.publish:
        revision = git("rev-parse", "HEAD")
        if git("status", "--porcelain") or git("ls-remote", "origin", "refs/heads/main").split()[:1] != [revision]:
            cli.error("Commit and push the release revision to main before publishing")
    build(version)
    if options.key:
        sign(version, options.key)
    if options.publish:
        run("gh", "release", "create", "v" + version, BUNDLE, MANIFEST, "--repo", REPO,
            "--target", revision, "--title", "迷乱奇境助手 v" + version, "--notes-file", "RELEASE.md", "--latest")


if __name__ == "__main__":
    main()
