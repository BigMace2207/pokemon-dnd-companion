"""
Every check the project has, in one command, with a one-line answer at the end. Run it before committing.

    python tools/check.py           everything (about a minute and a half: the server suite is the slow part)
    python tools/check.py --quick   skip the server suite (JS tests, syntax, imports: a few seconds)

  - the JS tests (node --test tests/js/*.test.mjs)
  - every js/ file parses (node --check)
  - every relative import in js/ and tests/ points at a file that exists (catches a moved or renamed file)
  - server.py, auth.py, mailer.py compile
  - the server test suite (python -m unittest discover -s tests), unless --quick
"""
import argparse
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SPEC = re.compile(r"""(?:from\s*|import\s*\(\s*|import\s+)(["'])(\.{1,2}/[^"']+?\.js)\1""")


def run(cmd, **kw):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", **kw)


def js_files():
    return [p for p in (ROOT / "js").rglob("*.js") if "vendor" not in p.parts]


def check_imports():
    missing = []
    for f in js_files() + list((ROOT / "tests" / "js").glob("*.mjs")):
        for m in SPEC.finditer(f.read_text(encoding="utf-8")):
            if not os.path.exists(os.path.normpath(f.parent / m.group(2))):
                missing.append(f"{f.relative_to(ROOT).as_posix()} -> {m.group(2)}")
    return missing


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--quick", action="store_true", help="skip the server test suite")
    args = ap.parse_args()
    results = []

    def report(name, ok, detail=""):
        results.append((name, ok))
        print(f"{'PASS' if ok else 'FAIL'}  {name}{('  ' + detail) if detail else ''}", flush=True)

    node = shutil.which("node")
    if node:
        t = time.time()
        tests = sorted(str(p.relative_to(ROOT)) for p in (ROOT / "tests" / "js").glob("*.test.mjs"))
        r = run([node, "--test", *tests])
        summary = {k: v for k, v in re.findall(r"^\S+ (tests|pass|fail) (\d+)", r.stdout, re.M)}
        ok = r.returncode == 0
        report("JS tests", ok, f"{summary.get('pass', '?')}/{summary.get('tests', '?')} passed ({time.time() - t:.1f}s)")
        if not ok:
            print("\n".join(l for l in r.stdout.splitlines() if "✖" in l or "not ok" in l or "Error" in l)[:4000])
        bad = []
        for f in js_files():
            r = subprocess.run([node, "--input-type=module", "--check"], stdin=open(f, "rb"), capture_output=True)
            if r.returncode != 0:
                bad.append(f.relative_to(ROOT).as_posix())
        report("JS syntax", not bad, f"{len(js_files())} files" + (": " + ", ".join(bad) if bad else ""))
    else:
        report("JS tests and syntax", False, "node isn't installed or isn't on PATH")

    missing = check_imports()
    report("JS imports resolve", not missing, "; ".join(missing[:10]))

    r = run([sys.executable, "-m", "py_compile", "server.py", "auth.py", "mailer.py"])
    report("Python compiles", r.returncode == 0, r.stderr.strip()[:500])

    if not args.quick:
        t = time.time()
        r = run([sys.executable, "-m", "unittest", "discover", "-s", "tests"])
        tail = (r.stderr or r.stdout).strip().splitlines()
        ran = next((l for l in tail if l.startswith("Ran ")), "")
        ok = r.returncode == 0
        report("Server tests", ok, f"{ran} ({time.time() - t:.0f}s)")
        if not ok:
            print("\n".join(l for l in tail if l.startswith(("FAIL:", "ERROR:", "AssertionError", "Traceback")))[:4000])

    failed = [n for n, ok in results if not ok]
    print("\n" + ("ALL CHECKS PASSED" if not failed else f"FAILED: {', '.join(failed)}"))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
