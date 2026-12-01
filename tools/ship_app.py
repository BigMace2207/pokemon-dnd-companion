"""
Builds the Windows app and puts it on fluxdev.org/download, in one go.

    python tools/ship_app.py                     build the installer for desktop/VERSION and publish it
    python tools/ship_app.py --bump              add one to the last number of the version first (0.1.1 -> 0.1.2)
    python tools/ship_app.py --bump minor        or the middle one (0.1.1 -> 0.2.0); --version 1.0.0 sets it outright
    python tools/ship_app.py --site -m "message" ship the website first (tools/ship.py), then build and publish the app
    python tools/ship_app.py --no-upload         build only; --skip-build publishes the installer already in dist-app/
    python tools/ship_app.py --dry-run           say what would happen, change nothing

The app is a window onto the live site, so the site's own changes reach it as soon as they're deployed (that's --site,
or tools/ship.py on its own). A new build is for changes to the app itself: its name, icon, window or installer.

Steps: (bump the version) -> desktop/build_app.py (PyInstaller + Inno Setup; see that file for the one-time setup) -> upload
to the server's downloads folder (PKDND_DOWNLOAD_DIR from the service, else <app>/downloads; deploys never touch it) under a
temporary name, then renamed into place so nobody downloads half a file -> keep the newest --keep builds (default 3) ->
check /api/downloads lists it and /download/files/<name> serves it at the right size. A version bump is committed
(desktop/VERSION) so the repo matches what people download; tools/ship.py pushes it with the next deploy.
SSH settings come from tools/deploycfg.py (tools/deploy.local.json), the same as tools/ship.py.
"""
import argparse
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
import deploycfg as dc  # noqa: E402

VERSION_FILE = ROOT / "desktop" / "VERSION"
OUT = ROOT / "dist-app"


def say(msg):
    print(f"\n== {msg}", flush=True)


def bumped(version, part):
    nums = [int(n) for n in re.findall(r"\d+", version)[:3]] + [0, 0, 0]
    major, minor, patch = nums[:3]
    return f"{major}.{minor + 1}.0" if part == "minor" else f"{major + 1}.0.0" if part == "major" else f"{major}.{minor}.{patch + 1}"


def installer_name(version):
    return f"DnD-Companion-Installer-{version}-windows.exe"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--bump", nargs="?", const="patch", choices=["patch", "minor", "major"], help="raise the version first")
    ap.add_argument("--version", help="set the version outright (digits and dots)")
    ap.add_argument("--site", action="store_true", help="ship the website first with tools/ship.py")
    ap.add_argument("-m", "--message", help="commit message for --site")
    ap.add_argument("--no-upload", action="store_true", help="build, don't publish")
    ap.add_argument("--skip-build", action="store_true", help="publish the installer already in dist-app/")
    ap.add_argument("--keep", type=int, default=3, help="how many Windows builds to keep on the server (default 3)")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--yes", action="store_true", help="don't ask before publishing")
    args = ap.parse_args()
    if sys.platform != "win32" and not args.skip_build:
        sys.exit("The Windows installer has to be built on Windows (--skip-build publishes one already built).")
    if args.version and not re.fullmatch(r"\d+(\.\d+){0,3}", args.version):
        sys.exit("--version should look like 1.2.3")

    old = VERSION_FILE.read_text(encoding="utf-8").strip()
    version = args.version or (bumped(old, args.bump) if args.bump else old)
    name = installer_name(version)
    cfg = dc.load()
    print(f"Windows app {old}{' -> ' + version if version != old else ''}   ({name})")
    if args.dry_run:
        steps = (["ship the website (tools/ship.py)"] if args.site else []) + ([f"write {version} to desktop/VERSION and commit it"] if version != old else []) + \
                ([] if args.skip_build else ["build with desktop/build_app.py"]) + ([] if args.no_upload else [f"upload to {cfg['host']}, keep the newest {args.keep}, verify {cfg['site']}/download"])
        print("Would: " + "; ".join(steps))
        return

    if args.site:
        if not args.message:
            sys.exit("--site needs -m \"message\" for the website's commit")
        say("Shipping the website first (tools/ship.py)")
        subprocess.run([sys.executable, str(HERE / "ship.py"), "--yes", "-m", args.message], check=True, cwd=ROOT)

    if version != old:
        VERSION_FILE.write_text(version, encoding="utf-8")
        dc.git("add", "desktop/VERSION")
        dc.git("commit", "-m", f"Windows app {version}\n\nBuilt and published with tools/ship_app.py.", check=False)
        print(f"desktop/VERSION is now {version} (committed; tools/ship.py pushes it with the next deploy)")

    final = OUT / name
    if not args.skip_build:
        say("Building (desktop/build_app.py: a minute or two)")
        subprocess.run([sys.executable, str(ROOT / "desktop" / "build_app.py")], check=True, cwd=ROOT)
    if not final.is_file():
        sys.exit(f"No installer at {final}")
    size = final.stat().st_size
    print(f"Installer: {final} ({size / 1e6:.1f} MB)")
    if args.no_upload:
        return

    if not args.yes and input(f"Publish {name} to {cfg['site']}/download? [y/N] ").strip().lower() != "y":
        sys.exit("Not published.")

    say("Uploading")
    folder = dc.remote(cfg, f"""
d=$(systemctl show {cfg['service']} -p Environment --value 2>/dev/null | tr ' ' '\\n' | sed -n 's/^PKDND_DOWNLOAD_DIR=//p' | head -1)
[ -n "$d" ] || d={cfg['app_dir']}/downloads
mkdir -p "$d" && cd "$d" && pwd
""").strip().splitlines()[-1]
    dc.scp_to(cfg, final, f"{folder}/.{name}.part")
    out = dc.remote(cfg, f"""
set -e
cd "{folder}"
[ "$(stat -c %s .{name}.part)" = "{size}" ] || {{ echo "SIZE_MISMATCH"; exit 1; }}
chmod 644 .{name}.part && mv -f .{name}.part {name} && touch {name}
# keep the newest {args.keep} Windows builds
ls -1t DnD-Companion-Installer-*-windows.exe | tail -n +{args.keep + 1} | while read f; do rm -f -- "$f"; echo "removed $f"; done
ls -1t DnD-Companion-Installer-*-windows.exe
""")
    print(out.strip())

    say("Checking")
    with urllib.request.urlopen(f"{cfg['site']}/api/downloads", timeout=20) as r:
        listed = json.loads(r.read().decode("utf-8")).get("files", [])
    win = next((f for f in listed if f.get("platform") == "windows"), None)
    if not win or win.get("name") != name:
        sys.exit(f"/api/downloads lists {win and win.get('name')}, not {name}")
    req = urllib.request.Request(f"{cfg['site']}/download/files/{name}", method="HEAD")
    with urllib.request.urlopen(req, timeout=20) as r:
        served = int(r.headers.get("Content-Length", "0"))
    if served != size:
        sys.exit(f"The site serves {served} bytes, the build is {size}")
    print(f"{cfg['site']}/download offers {name} ({size / 1e6:.1f} MB).")
    say(f"Published Windows app {version}")


if __name__ == "__main__":
    main()
