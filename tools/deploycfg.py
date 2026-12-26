"""
Settings shared by tools/ship.py and tools/status.py: where the live server is and how to reach it.

Nothing secret is stored in the repo. The SSH key's location is this computer's business, so it comes from (first found):
  1. the environment variable PKDND_SSH_KEY
  2. tools/deploy.local.json  (not committed; see .gitignore), e.g. {"ssh_key": "D:/path/to/key"}
Other settings can be overridden in the same file: host, app_dir, backup_dir, site, local_backups.
"""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LOCAL = Path(__file__).resolve().parent / "deploy.local.json"

DEFAULTS = {
    "host": "ubuntu@pokemon-dnd.duckdns.org",   # the VM (fluxdev.org's SSH name)
    "app_dir": "~/pokemon-dnd",                # the app on the VM (its data folder too)
    "backup_dir": "~/pokemon-dnd-backups",     # pre-deploy copies go in here
    "service": "pokemon-dnd",                  # systemd unit
    "site": "https://fluxdev.org",
    "local_backups": "",                       # optional: a folder on this PC that gets a copy of the save before each deploy
    "ssh_key": "",
}
# what the live site never needs: deploys skip these paths
SKIP_PREFIXES = ("desktop/", "tests/", "tools/", "docs/", "portfolio/", ".claude/", ".github/", "second-brain/")
SKIP_FILES = {"CLAUDE.md", "README.md", "LICENSE", ".gitignore", ".gitattributes"}
# the code the server runs: a change to one of these needs the service restarted
SERVER_FILES = {"server.py", "auth.py", "mailer.py"}
BINARY_EXT = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico", ".icns", ".mp3", ".mp4", ".ogg", ".wav", ".pdf", ".zip", ".woff", ".woff2", ".ttf", ".otf", ".bmp", ".exe", ".dmg", ".glb", ".gz"}
# what goes into the staging copy that the tests run against
STAGE_PATHS = ["server.py", "auth.py", "mailer.py", "index.html", "manifest.json", "css", "js", "data", "assets", "tests", "tools"]


def load():
    cfg = dict(DEFAULTS)
    if LOCAL.exists():
        try:
            cfg.update({k: v for k, v in json.loads(LOCAL.read_text(encoding="utf-8")).items() if v})
        except ValueError as e:
            sys.exit(f"{LOCAL.name} isn't valid JSON: {e}")
    if os.environ.get("PKDND_SSH_KEY"):
        cfg["ssh_key"] = os.environ["PKDND_SSH_KEY"]
    return cfg


def deployable(path):
    return not path.startswith(SKIP_PREFIXES) and path not in SKIP_FILES


def ssh_base(cfg):
    args = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=20"]
    if cfg["ssh_key"]:
        args += ["-i", cfg["ssh_key"]]
    return args + [cfg["host"]]


def remote(cfg, script, check=True, capture=True):
    """Runs a bash script on the VM (sent on stdin, so nothing needs quoting). Returns its stdout."""
    # bytes, not text: on Windows a text pipe turns every \n into \r\n, and bash on the server chokes on the \r
    r = subprocess.run(ssh_base(cfg) + ["bash -s"], input=script.replace("\r\n", "\n").encode("utf-8"), capture_output=capture)
    out = (r.stdout or b"").decode("utf-8", "replace")
    if check and r.returncode != 0:
        sys.stderr.write(out + (r.stderr or b"").decode("utf-8", "replace"))
        sys.exit(f"The command on the server failed (exit {r.returncode}).")
    return out


def scp_to(cfg, local, remote_path):
    args = ["scp", "-q", "-o", "BatchMode=yes"] + (["-i", cfg["ssh_key"]] if cfg["ssh_key"] else []) + [str(local), f"{cfg['host']}:{remote_path}"]
    subprocess.run(args, check=True)


def scp_from(cfg, remote_path, local):
    args = ["scp", "-q", "-o", "BatchMode=yes"] + (["-i", cfg["ssh_key"]] if cfg["ssh_key"] else []) + [f"{cfg['host']}:{remote_path}", str(local)]
    subprocess.run(args, check=True)


def git(*args, check=True):
    r = subprocess.run(["git", "-c", "safe.directory=*", "-C", str(ROOT), *args], capture_output=True, text=True, encoding="utf-8", errors="replace")
    if check and r.returncode != 0:
        sys.exit(f"git {' '.join(args)} failed:\n{r.stderr.strip()}")
    return r.stdout.strip()
