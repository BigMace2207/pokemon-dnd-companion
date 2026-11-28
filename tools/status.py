"""
Where things stand, in one screen: this branch, what's not committed, what's not on GitHub, what's live on the server.

    python tools/status.py            local + GitHub + the server (one quick SSH call)
    python tools/status.py --local    skip the server
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import deploycfg as dc  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--local", action="store_true", help="don't ask the server")
    args = ap.parse_args()

    branch = dc.git("rev-parse", "--abbrev-ref", "HEAD")
    head = dc.git("rev-parse", "--short", "HEAD")
    print(f"Branch   {branch} at {head}  {dc.git('log', '-1', '--format=%s')}")
    dirty = dc.git("status", "--porcelain")
    print(f"Changes  {len(dirty.splitlines())} uncommitted file(s)" if dirty else "Changes  none uncommitted")
    for line in dirty.splitlines()[:15]:
        print(f"         {line}")

    dc.git("fetch", "-q", "origin", check=False)
    upstream = dc.git("rev-parse", "--abbrev-ref", "@{u}", check=False)
    if upstream and not upstream.startswith("fatal"):
        ahead = dc.git("rev-list", "--count", f"{upstream}..HEAD", check=False) or "?"
        behind = dc.git("rev-list", "--count", f"HEAD..{upstream}", check=False) or "?"
        print(f"GitHub   {upstream}: {ahead} commit(s) to push, {behind} to pull")
    else:
        print("GitHub   this branch isn't on GitHub yet (tools/ship.py pushes it)")
    master = dc.git("rev-parse", "--short", "origin/master", check=False)
    print(f"master   origin/master at {master}")

    if args.local:
        return
    cfg = dc.load()
    live = dc.remote(cfg, f"cat {cfg['app_dir']}/.deployed_commit 2>/dev/null; systemctl is-active {cfg['service']} 2>/dev/null", check=False).split()
    if not live:
        print("Server   couldn't reach it, or it has no .deployed_commit yet")
        return
    commit = live[0] if len(live) > 1 else ""
    state = live[-1]
    if commit:
        known = dc.git("cat-file", "-t", commit, check=False) == "commit"
        behind = dc.git("rev-list", "--count", f"{commit}..HEAD", check=False) if known else "?"
        subject = dc.git("log", "-1", "--format=%s", commit, check=False) if known else "(not in this checkout: git fetch)"
        print(f"Server   live {commit[:7]} ({state}), {behind} commit(s) behind this branch  {subject}")
        if known and behind not in ("0", "?"):
            for line in dc.git("log", "--oneline", f"{commit}..HEAD").splitlines()[:10]:
                print(f"         not live: {line}")
    else:
        print(f"Server   service is {state}; no .deployed_commit recorded yet")


if __name__ == "__main__":
    main()
