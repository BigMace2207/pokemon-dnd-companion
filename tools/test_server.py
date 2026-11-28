"""
Run a throwaway copy of the app for testing a branch, fork or future idea,
completely separate from real saves.

    python tools/test_server.py                    # this checkout, http://localhost:8860
    python tools/test_server.py ../some-fork       # another checkout (a fork, a branch worktree)
    python tools/test_server.py --lan              # also reachable from your phone on the same Wi-Fi
    python tools/test_server.py --port 8870 --reset
    python tools/test_server.py --admin you@example.com   # that account gets the admin console once its email is confirmed
    python tools/test_server.py --dev-login dm@aurora.example.com   # open http://localhost signed in as that account
    python tools/test_server.py --no-dev-login     # show the normal sign-in screen instead

The test copy keeps its accounts and campaigns in ~/.pkdnd-test/<folder name>
(never the real save file), listens only on this computer unless you pass
--lan, and shows an obvious "TEST" marker in the console. Emails (sign-in codes)
are never sent: each one is written as a .txt file into the test data's outbox
folder, and the code is printed in the console. Create a fresh
account and campaign inside it; --reset wipes just that test data.

By default http://localhost signs you straight in (no account needed) as a local
tester account, or the account named by --dev-login. Only this computer's own
browser at a localhost address gets that; --lan devices still sign in normally.
"""
import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("checkout", nargs="?", default=str(Path(__file__).resolve().parent.parent), help="folder containing server.py")
    ap.add_argument("--port", type=int, default=8860)
    ap.add_argument("--lan", action="store_true", help="let other devices on your network connect")
    ap.add_argument("--reset", action="store_true", help="delete this test copy's saved data first")
    ap.add_argument("--admin", default="", help="comma-separated emails that get the admin console")
    ap.add_argument("--dev-login", default="1", metavar="EMAIL", help="account http://localhost signs in as without a password (default: a local tester account)")
    ap.add_argument("--no-dev-login", action="store_true", help="always show the sign-in screen")
    args = ap.parse_args()

    checkout = Path(args.checkout).resolve()
    if not (checkout / "server.py").is_file():
        sys.exit(f"No server.py in {checkout}")
    data_dir = Path.home() / ".pkdnd-test" / checkout.name
    if args.reset and data_dir.exists():
        shutil.rmtree(data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)

    env = dict(os.environ, PKDND_DATA_DIR=str(data_dir), PKDND_BIND="0.0.0.0" if args.lan else "127.0.0.1")
    for var in ("PKDND_GOOGLE_CLIENT_ID", "PKDND_APPLE_CLIENT_ID", "PKDND_LEGACY_DM_PASSWORD", "PKDND_TRUST_PROXY", "PKDND_BACKUP_DIR",
                "PKDND_MAIL_API_KEY", "PKDND_MAIL_FROM", "PKDND_UPLOAD_DIR", "PKDND_ADMIN_EMAILS", "PKDND_DEV_LOGIN"):
        env.pop(var, None)  # a test copy never inherits real sign-in config, mail keys or backup folders
    env.update(PKDND_MAIL_PROVIDER="outbox", PKDND_MAIL_OUTBOX=str(data_dir / "outbox"), PKDND_ADMIN_EMAILS=args.admin)
    if not args.no_dev_login:
        env["PKDND_DEV_LOGIN"] = args.dev_login

    print("=" * 60)
    print(f" TEST SERVER for {checkout}")
    print(f" http://localhost:{args.port}   (data: {data_dir})")
    print(f" Sign-in code emails land in {data_dir / 'outbox'}")
    if not args.no_dev_login:
        print(f" http://localhost signs straight in as {args.dev_login if '@' in args.dev_login else 'a local tester'} (--no-dev-login to turn off)")
    print(" Not the live site. Ctrl+C to stop.")
    print("=" * 60)
    try:
        subprocess.run([sys.executable, "server.py", str(args.port)], cwd=checkout, env=env)
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
