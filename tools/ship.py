"""
Commit, push and deploy in one go: the routine that has worked every time, without needing Claude to run it.

    python tools/ship.py -m "What changed and why"     commit everything, push, fast-forward master, deploy
    python tools/ship.py                               nothing to commit: push and deploy what's committed
    python tools/ship.py --no-deploy -m "..."          commit and push only (GitHub, not the server)
    python tools/ship.py --dry-run                     show what would happen; changes nothing anywhere
    python tools/ship.py --yes                         don't stop to ask before deploying
    python tools/ship.py --rehearse                    back up, upload and test on the server, but don't install

What a deploy does, in order (it stops at the first problem, before anything live is touched):
  1. Checks the server is running exactly what was deployed last (the commit in <app>/.deployed_commit), so files changed
     on the server by hand are never overwritten without you knowing (--force to go ahead anyway).
  2. Backs up the save file, saved pages and the code to <backup_dir>/pre-deploy-<time>/ (and to local_backups if set).
  3. Uploads a clean copy of the commit, compiles it and runs the whole Python test suite ON THE SERVER (its Python 3.10).
  4. Copies in only the files that changed (Windows line endings stripped), removes files that were deleted or moved,
     and restarts the service only if server.py, auth.py or mailer.py changed.
  5. Checks every installed file matches the commit, the save still loads with the same counts, and the site answers.

Settings (server address, SSH key): tools/deploycfg.py and tools/deploy.local.json.
"""
import argparse
import datetime
import json
import subprocess
import sys
import tempfile
from pathlib import Path, PurePosixPath

sys.path.insert(0, str(Path(__file__).resolve().parent))
import deploycfg as dc  # noqa: E402

# (a read-only count of what's in a save file: loads it with the staged server code in a throwaway data folder)
COUNT_SNIPPET = r'''
import json, os, shutil, sys, tempfile
stage, state = sys.argv[1], sys.argv[2]
d = tempfile.mkdtemp(); shutil.copy(state, os.path.join(d, ".server_state.dat")); os.environ["PKDND_DATA_DIR"] = d
sys.path.insert(0, stage)
import io, contextlib
with contextlib.redirect_stdout(io.StringIO()):
    import server
    server.load_state_from_disk()
print(json.dumps({"campaigns": len(server.CAMPAIGNS), "accounts": len(server.ACCOUNTS), "files": len(server.FILES),
                  "saves": sum(len(e["state"].get("playerSaves", {})) for e in server.CAMPAIGNS.values()),
                  "hubItems": sum(len(e["state"].get("hub", {}).get("items", [])) for e in server.CAMPAIGNS.values())}))
shutil.rmtree(d, ignore_errors=True)
'''


def say(msg):
    print(f"\n== {msg}", flush=True)


def ask(question):
    try:
        return input(f"{question} [y/N] ").strip().lower() in ("y", "yes")
    except EOFError:
        return False


def commit_and_push(args, branch):
    dirty = dc.git("status", "--porcelain")
    if dirty:
        say("Uncommitted changes")
        print(dirty)
        message = args.message
        if not message:
            if args.dry_run:
                print("(dry run: would ask for a commit message)")
                message = "(message)"
            else:
                message = input("Commit message (empty to stop): ").strip()
                if not message:
                    sys.exit("Stopped: nothing committed.")
        if args.dry_run:
            print(f"(dry run: would commit everything as: {message})")
        else:
            dc.git("add", "-A")
            dc.git("commit", "-q", "-m", message)
            print(f"Committed {dc.git('rev-parse', '--short', 'HEAD')}: {message}")
    elif args.message:
        print("Nothing to commit; pushing what's already committed.")

    say(f"Pushing {branch} to GitHub")
    if args.dry_run:
        print(f"(dry run: git push -u origin {branch})")
    else:
        out = subprocess.run(["git", "-c", "safe.directory=*", "-C", str(dc.ROOT), "push", "-u", "origin", branch], capture_output=True, text=True)
        if out.returncode != 0:
            sys.exit(f"Push failed:\n{out.stderr}")
        print(out.stderr.strip().splitlines()[-1] if out.stderr.strip() else "pushed")

    # master is what's live: it moves up to this branch (fast-forward only, never a rewrite)
    if branch != "master" and not args.no_master:
        dc.git("fetch", "-q", "origin", "master")
        if subprocess.run(["git", "-c", "safe.directory=*", "-C", str(dc.ROOT), "merge-base", "--is-ancestor", "origin/master", "HEAD"]).returncode != 0:
            sys.exit("origin/master has commits this branch doesn't. Merge or rebase onto master first (nothing was deployed).")
        say("Fast-forwarding master to this commit")
        if args.dry_run:
            print("(dry run: git push origin HEAD:master)")
        else:
            out = subprocess.run(["git", "-c", "safe.directory=*", "-C", str(dc.ROOT), "push", "origin", "HEAD:master"], capture_output=True, text=True)
            if out.returncode != 0:
                sys.exit(f"Couldn't move master:\n{out.stderr}")
            # the local master too, unless it's checked out somewhere (then git refuses, which is fine)
            subprocess.run(["git", "-c", "safe.directory=*", "-C", str(dc.ROOT), "branch", "-f", "master", "HEAD"], capture_output=True)
            print(f"master is now {dc.git('rev-parse', '--short', 'HEAD')}")


def changes(base, head):
    """(install, remove) lists of repo paths between two commits, only what the live site uses."""
    install, remove = [], []
    for line in dc.git("diff", "--name-status", "-M", f"{base}..{head}").splitlines():
        parts = line.split("\t")
        kind = parts[0][0]
        if kind == "R":
            old, new = parts[1], parts[2]
            if dc.deployable(old):
                remove.append(old)
            if dc.deployable(new):
                install.append(new)
        elif kind == "D":
            if dc.deployable(parts[1]):
                remove.append(parts[1])
        else:
            if dc.deployable(parts[1]):
                install.append(parts[1])
    return install, remove


def exists_at(commit, path):
    return subprocess.run(["git", "-c", "safe.directory=*", "-C", str(dc.ROOT), "cat-file", "-e", f"{commit}:{path}"], capture_output=True).returncode == 0


def blob_hash(commit, path):
    """sha256 (first 16) of a file's content at a commit, CRs removed (the server's copy has none)."""
    import hashlib
    data = subprocess.run(["git", "-c", "safe.directory=*", "-C", str(dc.ROOT), "show", f"{commit}:{path}"], capture_output=True).stdout
    if PurePosixPath(path).suffix.lower() not in dc.BINARY_EXT:
        data = data.replace(b"\r", b"")
    return hashlib.sha256(data).hexdigest()[:16]


def remote_hashes(cfg, paths):
    if not paths:
        return {}
    script = f"cd {cfg['app_dir']}\n" + "while IFS= read -r f; do\n  if [ -f \"$f\" ]; then\n    case \"$f\" in " + \
        "|".join(f"*{e}" for e in sorted(dc.BINARY_EXT)) + ") h=$(sha256sum < \"$f\" | cut -c1-16);;\n" + \
        "      *) h=$(tr -d '\\r' < \"$f\" | sha256sum | cut -c1-16);;\n    esac\n    echo \"$h $f\"\n  else echo \"MISSING $f\"; fi\ndone <<'LIST'\n" + \
        "\n".join(paths) + "\nLIST\n"
    out = {}
    for line in dc.remote(cfg, script).splitlines():
        h, _, f = line.partition(" ")
        out[f] = h
    return out


def deploy(args, cfg):
    head = dc.git("rev-parse", "HEAD")
    short = head[:7]
    say("Asking the server what it's running")
    marker = dc.remote(cfg, f"cat {cfg['app_dir']}/.deployed_commit 2>/dev/null || true").strip()
    base = args.base or marker
    if not base:
        sys.exit("The server has no record of what's deployed (.deployed_commit). Run once with --base <commit that is live>.")
    if dc.git("cat-file", "-t", base, check=False) != "commit":
        sys.exit(f"The live commit {base[:7]} isn't in this checkout. Run git fetch first.")
    print(f"Live: {base[:7]}   This: {short}")
    if base == head:
        print("The server already runs this commit. Nothing to deploy.")
        return

    install, remove = changes(base, head)
    restart = any(p in dc.SERVER_FILES for p in install + remove)
    say(f"{len(install)} file(s) to install, {len(remove)} to remove, {'restart needed' if restart else 'no restart needed'}")
    for p in install[:40]:
        print(f"  + {p}")
    if len(install) > 40:
        print(f"  ... and {len(install) - 40} more")
    for p in remove[:20]:
        print(f"  - {p}")
    if not install and not remove:
        print("No live files change (only tools, tests or docs). Recording the new commit on the server.")
        if not args.dry_run:
            dc.remote(cfg, f"echo {head} > {cfg['app_dir']}/.deployed_commit")
        return

    # 1. the server must be running exactly the live commit for every file we touch
    say("Checking the server's copy hasn't been changed by hand")
    touched = [p for p in install if exists_at(base, p)] + remove   # (brand-new files have nothing to compare)
    live = remote_hashes(cfg, touched)
    drift = [p for p in touched if live.get(p) != blob_hash(base, p)]
    if drift:
        print("These files on the server differ from the live commit:")
        for p in drift:
            print(f"  ! {p} ({'missing' if live.get(p) == 'MISSING' else 'changed'})")
        if not args.force:
            sys.exit("Stopped before touching anything. Copy those changes into git, or run with --force to overwrite them.")
    else:
        print(f"All {len(touched)} match {base[:7]}.")

    if args.dry_run:
        say("Dry run: stopping here (nothing was backed up, uploaded or changed)")
        return
    if not args.yes and not ask(f"Deploy {short} to {cfg['site']}?"):
        sys.exit("Stopped: nothing was changed on the server.")

    # 2. backups
    ts = datetime.datetime.now().strftime("%Y%m%d-%H%M%S")
    bdir = f"{cfg['backup_dir']}/pre-deploy-{ts}"
    say(f"Backing up to {bdir}")
    app = cfg["app_dir"]
    dc.remote(cfg, f"""set -e
mkdir -p {bdir}
cp -p {app}/.server_state.dat {bdir}/
[ -d {app}/savedpages ] && cp -rp {app}/savedpages {bdir}/ || true
cd {app} && tar czf {bdir}/code.tgz --exclude=uploads --exclude=sfx --exclude=downloads --exclude=__pycache__ --exclude=_deploy_stage \
  --exclude='*.log' --exclude=.server_state.dat --exclude=sprites --exclude=data --exclude=assets/portfolio --exclude=savedpages .
ls {bdir}""")
    if cfg.get("local_backups"):
        dest = Path(cfg["local_backups"]) / f"state-pre-deploy-{ts}.dat"
        dest.parent.mkdir(parents=True, exist_ok=True)
        dc.scp_from(cfg, f"{bdir}/.server_state.dat", dest)
        print(f"Local copy: {dest}")

    # 3. a clean copy of the commit, tested on the server
    stage = f"{app}/_deploy_stage/{short}"
    say("Uploading a clean copy and running the tests on the server (about 1-2 minutes)")
    with tempfile.TemporaryDirectory() as tmp:
        tarball = Path(tmp) / f"{short}.tgz"
        subprocess.run(["git", "-c", "safe.directory=*", "-C", str(dc.ROOT), "archive", "--format=tar.gz", "-o", str(tarball), head, "--",
                        *[p for p in dc.STAGE_PATHS if (dc.ROOT / p).exists()]], check=True)
        dc.scp_to(cfg, tarball, f"{app}/_deploy_stage/{short}.tgz")
    binary_case = "|".join(f"*{e}" for e in sorted(dc.BINARY_EXT))
    out = dc.remote(cfg, f"""set -e
rm -rf {stage}; mkdir -p {stage}; tar xzf {stage}.tgz -C {stage}; rm -f {stage}.tgz
cd {stage}
find . -type f ! \\( {' -o '.join(f"-name '*{e}'" for e in sorted(dc.BINARY_EXT))} \\) -exec sed -i 's/\\r$//' {{}} +
python3 -m py_compile server.py auth.py mailer.py
ln -sfn {app}/sprites sprites
set +e
timeout 900 python3 -m unittest discover -s tests > ../{short}-tests.log 2>&1
code=$?
grep -E '^(Ran |OK|FAILED|FAIL:|ERROR:)' ../{short}-tests.log | tail -12
echo "TESTS_EXIT=$code"
""", check=False)
    print(out.strip())
    # judged by unittest's exit code (the tests print log lines of their own, so the last line isn't always "OK")
    if "TESTS_EXIT=0" not in out:
        sys.exit("The tests failed on the server. Nothing live was changed (the backup is there anyway).")
    if args.rehearse:
        say("Rehearsal: backed up, uploaded and tested; stopping before anything live changes")
        dc.remote(cfg, f"rm -rf {stage}", check=False)
        return

    # 4. install
    say("Installing")
    script = [f"set -e", f"S={stage}", f"A={app}", "n=0; r=0",
              "while IFS= read -r f; do mkdir -p \"$A/$(dirname \"$f\")\"; cp \"$S/$f\" \"$A/$f\"; n=$((n+1)); done <<'INSTALL'", *install, "INSTALL",
              "while IFS= read -r f; do [ -n \"$f\" ] && rm -f \"$A/$f\" && r=$((r+1)); done <<'REMOVE'", *remove, "REMOVE",
              "echo \"installed $n, removed $r\""]
    if restart:
        script += [f"cd $A && python3 -m py_compile server.py auth.py mailer.py", f"sudo systemctl restart {cfg['service']}", "sleep 3", f"systemctl is-active {cfg['service']}"]
    script += [f"echo {head} > $A/.deployed_commit"]
    print(dc.remote(cfg, "\n".join(script) + "\n").strip())

    # 5. checks
    say("Checking")
    live = remote_hashes(cfg, install)
    wrong = [p for p in install if live.get(p) != blob_hash(head, p)]
    print("Every installed file matches the commit." if not wrong else "MISMATCH: " + ", ".join(wrong))
    counts = dc.remote(cfg, f"""set -e
sleep 4
cat > /tmp/pkdnd_count.py <<'PY'
{COUNT_SNIPPET}
PY
echo "before $(python3 /tmp/pkdnd_count.py {stage} {bdir}/.server_state.dat)"
echo "after  $(python3 /tmp/pkdnd_count.py {stage} {app}/.server_state.dat)"
rm -f /tmp/pkdnd_count.py""", check=False)
    print(counts.strip())
    lines = {l.split(" ", 1)[0]: l.split(" ", 1)[1].strip() for l in counts.strip().splitlines() if " " in l}
    try:
        same = json.loads(lines.get("before", "{}")) == json.loads(lines.get("after", "{}"))
    except ValueError:
        same = False
    print("Save data: same counts before and after." if same else "Save data: COUNTS DIFFER, look before carrying on (backup: " + bdir + ")")
    try:
        import urllib.request
        code = urllib.request.urlopen(cfg["site"], timeout=20).status
    except Exception as e:  # noqa: BLE001
        code = f"error: {e}"
    print(f"{cfg['site']} answers: {code}")
    say(f"Deployed {short}" + ("" if same and not wrong else " (with warnings above)"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("-m", "--message", help="commit message for uncommitted changes")
    ap.add_argument("--no-deploy", action="store_true", help="commit and push only")
    ap.add_argument("--no-master", action="store_true", help="don't move master (implies --no-deploy)")
    ap.add_argument("--dry-run", action="store_true", help="show what would happen and change nothing")
    ap.add_argument("--yes", "-y", action="store_true", help="don't ask before deploying")
    ap.add_argument("--force", action="store_true", help="deploy even if the server's files were changed by hand")
    ap.add_argument("--base", help="the commit that is live, if the server has no .deployed_commit yet")
    ap.add_argument("--rehearse", action="store_true", help="back up, upload and run the tests on the server, then stop before installing")
    args = ap.parse_args()
    cfg = dc.load()
    branch = dc.git("rev-parse", "--abbrev-ref", "HEAD")
    if branch == "HEAD":
        sys.exit("Not on a branch (detached HEAD). Check out a branch first.")
    commit_and_push(args, branch)
    if args.no_deploy or args.no_master:
        say("Done (not deployed)")
        return
    deploy(args, cfg)


if __name__ == "__main__":
    main()
