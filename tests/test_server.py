"""
Tests for the pieces that protect player data: the static-file allowlist,
the hourly backups + recovery, optional accounts, and ID-token verification.

Run from the repo root:   python -m unittest discover -s tests -v

Everything runs in-process against a throwaway temp folder -- the real
.server_state.dat and backups are never touched.
"""
import gzip
import http.server
import json
import os
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
sys.path.insert(0, str(Path(__file__).resolve().parent))

import auth  # noqa: E402
import jwt_fixtures as fx  # noqa: E402
import server  # noqa: E402

# Real hashing cost is asserted separately; everywhere else, make it cheap.
auth.hash_password.__defaults__ = (None, 1000)


def call(base, method, path, body=None, token=None, headers=None):
    req = urllib.request.Request(base + path, method=method, data=json.dumps(body).encode() if body is not None else None)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return r.status, (json.loads(raw) if r.headers.get("Content-Type", "").startswith("application/json") else raw)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, raw


class ServerCase(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        tmp = Path(self.tmp.name)
        server.STATE_FILE = tmp / ".server_state.dat"
        server.BACKUP_DIR = tmp / "backups"
        server.CAMPAIGNS, server.ACCOUNTS, server.SESSIONS, server.FILES, server.ARCHIVED = {}, {}, {}, {}, {}
        server.HUB_PINGS.clear()
        server.UPLOAD_DIR = tmp / "uploads"
        server.DOWNLOAD_DIR = tmp / "downloads"
        server.SAVED_PAGES_DIR = tmp / "savedpages"
        server.CHALLENGES.clear()
        server.HUB_CURSORS.clear()
        server.mailer.PROVIDER, server.mailer.OUTBOX = "", ""   # no email codes unless a test turns them on
        server.CAMPAIGNS_DIRTY = False
        server.GOOGLE_CLIENT_ID = server.APPLE_CLIENT_ID = None
        auth._JWKS_CACHE.clear()
        server._AUTH_FAILS.clear()
        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.base = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.tmp.cleanup()

    def make_campaign(self, owner_id, name="Test"):
        cid, entry = server.new_campaign_entry(name, owner_id)
        server.CAMPAIGNS[cid] = entry
        return cid, entry


class Portfolio(ServerCase):
    """fluxdev.org/portfolio: the letter box, the private visit counts and the clips."""
    LETTER = {"name": "Sam Reader", "email": "sam@example.com", "message": "Could you build a small game for us?"}

    def setUp(self):
        super().setUp()
        self.before = set(server.ADMIN_EMAILS)
        server.ADMIN_EMAILS.clear()
        server.ADMIN_EMAILS.add("owner@example.com")
        server._RATE_FAILS.clear()
        server._LETTERS.clear()
        server.mailer.SENT.clear()

    def tearDown(self):
        server.ADMIN_EMAILS.clear()
        server.ADMIN_EMAILS.update(self.before)
        super().tearDown()

    def post(self, what, body):
        return call(self.base, "POST", f"/api/portfolio/{what}", body)

    def mail_on(self):
        server.mailer.PROVIDER, server.mailer.OUTBOX = "outbox", str(Path(self.tmp.name) / "outbox")

    def test_a_letter_goes_to_the_owner_and_nowhere_else(self):
        self.mail_on()
        self.assertEqual(self.post("letter", {**self.LETTER, "to": "victim@example.com"}), (200, {"ok": True}))
        self.assertEqual(list(server.mailer.SENT), ["owner@example.com"])
        sent = server.mailer.SENT["owner@example.com"]
        self.assertIn(self.LETTER["message"], sent["text"])
        self.assertIn("sam@example.com", sent["text"])

    def test_a_letter_is_never_said_to_be_sent_when_it_was_not(self):
        self.assertEqual(self.post("letter", self.LETTER)[0], 503)   # no email set up
        self.mail_on()
        send, server.mailer.send = server.mailer.send, lambda *a: False
        try:
            self.assertEqual(self.post("letter", self.LETTER)[0], 502)
        finally:
            server.mailer.send = send

    def test_letters_are_checked_and_limited(self):
        self.mail_on()
        for bad in ({"name": ""}, {"email": "not an address"}, {"message": "hi"}, {"message": "x" * 5000}, {"name": ["a"]}):
            self.assertEqual(self.post("letter", {**self.LETTER, **bad})[0], 400, bad)
        self.assertEqual(self.post("letter", {**self.LETTER, "website": "spam.example"})[0], 200)   # a robot: told nothing, sends nothing
        self.assertEqual(server.mailer.SENT, {})
        self.post("letter", {**self.LETTER, "name": "Sam\r\nBcc: victim@example.com"})
        self.assertNotIn("\n", server.mailer.SENT["owner@example.com"]["subject"])
        self.post("letter", self.LETTER)
        self.assertEqual(self.post("letter", self.LETTER)[0], 429)
        server._RATE_FAILS.clear()
        server._LETTERS.extend([time.time()] * server.PORTFOLIO_LETTERS_A_DAY)
        self.assertEqual(self.post("letter", self.LETTER)[0], 503)

    def test_visits_are_counted_by_project_and_only_admins_see_them(self):
        for what in ("visit", "quire", "quire"):
            self.assertEqual(self.post("seen", {"id": what})[0], 200)
        for bad in ("nonsense", None, ["quire"], {"a": 1}):
            self.assertEqual(self.post("seen", {"id": bad})[0], 400)
        rows = {r["id"]: r for r in server.portfolio_counts()}
        self.assertEqual((rows["visit"]["today"], rows["quire"]["month"], rows["quire"]["all"], rows["hub"]["all"]), (1, 2, 2, 0))
        saved = (server.STATE_FILE.parent / "portfolio_seen.json").read_text(encoding="utf-8")
        self.assertNotIn("127.0.0.1", saved)
        self.assertEqual(call(self.base, "GET", "/portfolio_seen.json")[0], 404)
        self.assertNotIn("portfolio_seen", json.dumps(call(self.base, "GET", "/api/portfolio")[1]))
        self.assertEqual(call(self.base, "GET", "/api/admin/overview")[0], 404)   # to anyone else, the console doesn't exist

    def test_a_broken_counts_file_is_left_alone(self):
        path = server.STATE_FILE.parent / "portfolio_seen.json"
        path.write_text("{broken", encoding="utf-8")
        self.assertEqual(self.post("seen", {"id": "visit"})[0], 200)
        self.assertEqual(path.read_text(encoding="utf-8"), "{broken")
        self.assertEqual(server.portfolio_counts(), [])

    def test_a_clip_can_be_asked_for_in_parts(self):
        clip = "/assets/portfolio/clips/quire.mp4"
        whole = call(self.base, "GET", clip)[1]

        def part(rng):
            req = urllib.request.Request(self.base + clip, headers={"Range": rng})
            try:
                with urllib.request.urlopen(req) as r:
                    return r.status, r.headers["Content-Range"], r.read()
            except urllib.error.HTTPError as e:
                return e.code, e.headers["Content-Range"], b""
        n = len(whole)
        self.assertEqual(part("bytes=0-1"), (206, f"bytes 0-1/{n}", whole[:2]))
        self.assertEqual(part("bytes=100-"), (206, f"bytes 100-{n - 1}/{n}", whole[100:]))
        self.assertEqual(part("bytes=-5"), (206, f"bytes {n - 5}-{n - 1}/{n}", whole[-5:]))
        self.assertEqual(part(f"bytes={n}-")[0], 416)
        req = urllib.request.Request(self.base + "/server.py", headers={"Range": "bytes=0-9"})
        with self.assertRaises(urllib.error.HTTPError) as e:
            urllib.request.urlopen(req)
        self.assertEqual(e.exception.code, 404)

    def test_its_code_is_gzipped_only_for_browsers_that_take_it(self):
        folder = Path(server.__file__).parent / "assets" / "portfolio"
        name = next(folder.glob("index-*.js")).name

        def get(path, **headers):
            try:
                with urllib.request.urlopen(urllib.request.Request(self.base + path, headers=headers)) as r:
                    return r.status, r.headers, r.read()
            except urllib.error.HTTPError as e:
                return e.code, e.headers, b""
        url, plain = f"/assets/portfolio/{name}", (folder / name).read_bytes()
        status, head, body = get(url, **{"Accept-Encoding": "gzip, br"})
        self.assertEqual((status, head["Content-Encoding"], gzip.decompress(body)), (200, "gzip", plain))
        self.assertIn("javascript", head["Content-Type"])
        self.assertIn("default-src", head["Content-Security-Policy"])
        self.assertLess(len(body), len(plain) / 2)
        self.assertEqual(get(url, **{"Accept-Encoding": "gzip", "If-Modified-Since": head["Last-Modified"]})[0], 304)
        status, head, body = get(url)
        self.assertEqual((status, head["Content-Encoding"], body), (200, None, plain))
        self.assertIsNone(get("/js/app.js", **{"Accept-Encoding": "gzip"})[1]["Content-Encoding"])
        self.assertEqual(get("/assets/portfolio/../../server.py", **{"Accept-Encoding": "gzip"})[0], 404)


class AppDownloads(ServerCase):
    """fluxdev.org/download: a public page, a public listing, and builds handed out only by their exact name."""
    def put(self, name, data=b"MZ-installer-bytes"):
        server.DOWNLOAD_DIR.mkdir(parents=True, exist_ok=True)
        (server.DOWNLOAD_DIR / name).write_bytes(data)
        return name

    def test_the_page_and_an_empty_listing_need_no_login(self):
        status, body = call(self.base, "GET", "/download")
        self.assertEqual(status, 200)
        self.assertIn(b"<title>", body)
        self.assertEqual(call(self.base, "GET", "/download/")[0], 200)
        self.assertEqual(call(self.base, "GET", "/api/downloads"), (200, {"files": []}))

    def test_the_portfolio_page_is_public_and_its_source_folder_is_not_served(self):
        for path in ("/portfolio", "/portfolio/"):
            status, body = call(self.base, "GET", path)
            self.assertEqual(status, 200)
            self.assertIn(b"<title>", body)
        self.assertEqual(call(self.base, "GET", "/portfolio/package.json")[0], 404)   # portfolio/ is the source, not a static folder
        self.assertEqual(call(self.base, "GET", "/portfolio/src/main.tsx")[0], 404)

    def test_a_build_is_listed_and_downloads_as_an_attachment(self):
        name = self.put("DnD-Companion-Installer-0.1.0-windows.exe", b"x" * 5000)
        status, listing = call(self.base, "GET", "/api/downloads")
        self.assertEqual(status, 200)
        (f,) = listing["files"]
        self.assertEqual((f["platform"], f["version"], f["name"], f["size"]), ("windows", "0.1.0", name, 5000))
        with urllib.request.urlopen(self.base + f"/download/files/{name}") as r:
            self.assertEqual(r.status, 200)
            self.assertEqual(r.headers["Content-Type"], "application/octet-stream")
            self.assertEqual(r.headers["Content-Disposition"], 'attachment; filename="Cosmos D&D Installer.exe"')
            self.assertEqual(r.read(), b"x" * 5000)
        req = urllib.request.Request(self.base + f"/download/files/{name}", method="HEAD")
        with urllib.request.urlopen(req) as r:
            self.assertEqual((r.status, r.headers["Content-Length"], r.read()), (200, "5000", b""))

    def test_only_the_newest_build_of_a_platform_is_listed(self):
        old = self.put("DnD-Companion-Installer-0.1.0-windows.exe")
        os.utime(server.DOWNLOAD_DIR / old, (1000, 1000))
        new = self.put("DnD-Companion-Installer-0.2.0-windows.exe")
        self.put("DnD-Companion-Installer-0.1.0-macos.exe")
        files = {f["platform"]: f["name"] for f in call(self.base, "GET", "/api/downloads")[1]["files"]}
        self.assertEqual(files, {"windows": new, "macos": "DnD-Companion-Installer-0.1.0-macos.exe"})

    def test_the_two_mac_builds_are_separate_platforms(self):
        arm = self.put("DnD-Companion-Installer-0.1.1-macos.dmg")
        intel = self.put("DnD-Companion-Installer-0.1.1-macos-intel.dmg")
        files = {f["platform"]: f["name"] for f in call(self.base, "GET", "/api/downloads")[1]["files"]}
        self.assertEqual(files, {"macos": arm, "macos-intel": intel})
        self.assertEqual(call(self.base, "GET", f"/download/files/{intel}")[0], 200)

    def test_nothing_else_can_be_fetched_through_it(self):
        good = self.put("DnD-Companion-Installer-0.1.0-windows.exe")
        self.put("notes.txt", b"private")
        self.put("PokemonDnD-Companion-0.1.0-windows.zip", b"an old-style name")
        self.put("DnD-Companion-Installer-0.1.0-windows.zip", b"wrong extension")
        (server.DOWNLOAD_DIR / ".server_state.dat").write_bytes(b"secret")
        for bad in ["notes.txt", "PokemonDnD-Companion-0.1.0-windows.zip", "DnD-Companion-Installer-0.1.0-windows.zip", "..%2fserver.py",
                    "..%2f.server_state.dat", "%2e%2e/server.py", good + "%00.png", "DnD-Companion-Installer-../x-windows.exe",
                    "DnD-Companion-Installer-0.1.0-beos.exe", ".server_state.dat", ""]:
            self.assertEqual(call(self.base, "GET", f"/download/files/{bad}")[0], 404, bad)
            self.assertEqual(call(self.base, "HEAD", f"/download/files/{bad}")[0], 404, "HEAD " + bad)
        self.assertEqual([f["platform"] for f in call(self.base, "GET", "/api/downloads")[1]["files"]], ["windows"], "only exact names are listed")
        for path in ["/downloads/" + good, "/download/" + good]:
            self.assertEqual(call(self.base, "GET", path)[0], 404, path)


class AppSignIn(ServerCase):
    """Google won't sign anyone in inside the desktop app's embedded window, so the app opens the browser: the browser says which
    account a one-off code belongs to, and the app trades its secret for a session of its own."""
    def setUp(self):
        super().setUp()
        server.APP_LINKS.clear()

    def start(self):
        status, link = call(self.base, "POST", "/api/auth/app-link-start", {})
        self.assertEqual(status, 200)
        return link["code"], link["secret"]

    def browser_token(self):
        return call(self.base, "POST", "/api/auth/register", {"email": "ash@example.com", "password": "pikachu123", "networkId": "browser-id"})[1]["token"]

    def test_the_whole_hand_off(self):
        code, secret = self.start()
        poll = lambda sec=secret: call(self.base, "POST", "/api/auth/app-link-poll", {"code": code, "secret": sec, "networkId": "app-id", "deviceKey": "app-device"})
        self.assertEqual(poll(), (200, {"pending": True}))
        token = self.browser_token()
        self.assertEqual(call(self.base, "POST", "/api/auth/app-link-complete", {"code": code})[0], 401, "the browser must be signed in")
        self.assertEqual(call(self.base, "POST", "/api/auth/app-link-complete", {"code": code}, token)[0], 200)
        self.assertEqual(poll("not-the-secret")[0], 410, "only the app that started it can collect it")
        status, got = poll()
        self.assertEqual(status, 200)
        self.assertEqual(got["account"]["email"], "ash@example.com")
        self.assertNotEqual(got["token"], token, "the app gets a session of its own, not the browser's")
        self.assertEqual(call(self.base, "GET", "/api/auth/me", None, got["token"])[0], 200)
        self.assertEqual(poll()[0], 410, "a code works once")

    def test_a_wrong_or_expired_code_gets_nothing(self):
        token = self.browser_token()
        self.assertEqual(call(self.base, "POST", "/api/auth/app-link-complete", {"code": "nope"}, token)[0], 410)
        code, secret = self.start()
        server.APP_LINKS[code]["expires"] = 0
        self.assertEqual(call(self.base, "POST", "/api/auth/app-link-complete", {"code": code}, token)[0], 410)
        self.assertEqual(call(self.base, "POST", "/api/auth/app-link-poll", {"code": code, "secret": secret})[0], 410)
        self.assertEqual(call(self.base, "POST", "/api/auth/app-link-poll", {"code": 5, "secret": []})[0], 400)

    def test_the_browser_page_is_public(self):
        status, body = call(self.base, "GET", "/app-signin?code=abc")
        self.assertEqual(status, 200)
        self.assertIn(b"Sign in", body)


class StaticFileProtection(ServerCase):
    def test_save_file_and_source_are_not_downloadable(self):
        # The save file lives next to server.py by default; plant one.
        planted = server.ROOT / ".server_state.dat"
        existed = planted.exists()
        if not existed:
            planted.write_bytes(b"secret")
        try:
            for path in ["/.server_state.dat", "/server.py", "/auth.py", "/.gitignore", "/README.md",
                         "/tests/test_server.py", "/backups/backup-1.dat", "/.git/config",
                         "/js/../server.py", "/js/%2e%2e/server.py", "/%2e%2e/server.py", "/js/.hidden",
                         "/data/%2e%2e%2fserver.py", "/js\\..\\server.py"]:
                status, _ = call(self.base, "GET", path)
                self.assertEqual(status, 404, path)
                status, _ = call(self.base, "HEAD", path)
                self.assertEqual(status, 404, "HEAD " + path)
        finally:
            if not existed:
                planted.unlink()

    def test_the_app_itself_still_loads(self):
        for path in ["/", "/index.html", "/manifest.json", "/css/style.css", "/js/app.js", "/data/pokemon.json"]:
            status, _ = call(self.base, "GET", path)
            self.assertEqual(status, 200, path)

    def test_front_door_app_and_quire_pages(self):
        for path in ["/", "/dnd", "/quire", "/assets/home/home.js", "/assets/quire/quire.css", "/api/quire"]:
            status, _ = call(self.base, "GET", path)
            self.assertEqual(status, 200, path)
        status, _ = call(self.base, "GET", "/quire/files/anything.exe")
        self.assertEqual(status, 404)   # only the exact Quire file names are handed out
        status, _ = call(self.base, "GET", "/quire/files/..%2Fserver.py")
        self.assertEqual(status, 404)

    def test_static_path_allowed_rules(self):
        ok = ["/", "/index.html", "/css/style.css", "/css/lava.css", "/sprites/front/1.png", "/assets/logo.png",
              "/js/vendor/pdfjs/pdf.worker.min.js", "/data/dnd5e/2014/spells.json", "/data/pokemon-dnd/rulebook.json"]
        bad = ["/sfx/a.mp3", "/Rulebook/01.md", "/data/pokemon-dnd/notes.md", "/data/dnd5e/readme.txt", "/server.py", "/.x", "/js/.x", "/js/a.py", "/data/x.dat", "/backups/a", "/unknown/a.js", "/js/../a"]
        for p in ok:
            self.assertTrue(server.static_path_allowed(p), p)
        for p in bad:
            self.assertFalse(server.static_path_allowed(p), p)


class Backups(ServerCase):
    def populate(self, n=1):
        for i in range(n):
            self.make_campaign(f"owner-{i}", f"Campaign {i}")

    def test_writes_a_readable_snapshot_with_a_private_mode(self):
        self.populate()
        path = server.take_backup()
        self.assertIsNotNone(path)
        self.assertTrue(path.name.startswith("backup-") and path.suffix == ".dat")
        data = server._read_state_file(path)
        self.assertEqual(len(data["campaigns"]), 1)
        self.assertIn("accounts", data)

    def test_skips_when_nothing_changed(self):
        self.populate()
        self.assertIsNotNone(server.take_backup())
        self.assertIsNone(server.take_backup())
        self.assertEqual(len(server.list_backups()), 1)

    def test_keeps_only_the_newest_six(self):
        self.populate()
        names = []
        for i in range(9):
            self.make_campaign(f"x{i}")  # change state so each backup differs
            time.sleep(1.05)  # names are second-resolution timestamps
            names.append(server.take_backup().name)
        kept = [p.name for p in server.list_backups()]
        self.assertEqual(len(kept), 6)
        self.assertEqual(kept, sorted(names, reverse=True)[:6])

    def test_rotation_never_touches_manual_or_quarantined_files(self):
        self.populate()
        server.BACKUP_DIR.mkdir(parents=True)
        keep = [server.BACKUP_DIR / "manual-before-deploy.dat", server.BACKUP_DIR / "unreadable-20260101-000000.dat"]
        for p in keep:
            p.write_bytes(b"precious")
        for i in range(8):
            self.make_campaign(f"y{i}")
            time.sleep(1.05)
            server.take_backup()
        for p in keep:
            self.assertEqual(p.read_bytes(), b"precious")

    def test_an_empty_state_cannot_push_good_backups_out(self):
        self.populate()
        good = server.take_backup()
        server.CAMPAIGNS.clear()
        self.assertIsNone(server.take_backup())
        self.assertEqual(server.list_backups(), [good])


class LoadRecovery(ServerCase):
    def test_roundtrip_includes_accounts_and_sessions(self):
        self.make_campaign("owner")
        server.ACCOUNTS["a1"] = {"id": "a1", "email": "x@y.zz", "password": None, "providers": {}, "networkId": "n", "linkedIds": ["n"]}
        server.SESSIONS["h"] = {"accountId": "a1", "expires": time.time() + 99}
        server.save_state_to_disk()
        server.CAMPAIGNS, server.ACCOUNTS, server.SESSIONS = {}, {}, {}
        server.load_state_from_disk()
        self.assertEqual(len(server.CAMPAIGNS), 1)
        self.assertIn("a1", server.ACCOUNTS)
        self.assertIn("h", server.SESSIONS)

    def test_old_save_without_accounts_loads(self):
        self.make_campaign("owner")
        body = json.dumps({"campaigns": server.CAMPAIGNS}).encode()
        server.STATE_FILE.write_bytes(server._MAGIC + server._xor(body, server._FILE_KEY))
        server.CAMPAIGNS = {}
        server.load_state_from_disk()
        self.assertEqual(len(server.CAMPAIGNS), 1)
        self.assertEqual(server.ACCOUNTS, {})

    def test_corrupt_save_is_quarantined_and_recovered_from_newest_backup(self):
        self.make_campaign("owner", "Precious Campaign")
        server.save_state_to_disk()
        server.take_backup()
        server.STATE_FILE.write_bytes(b"PDNDv2:this is garbage")
        server.CAMPAIGNS = {}
        server.load_state_from_disk()
        self.assertEqual([e["meta"]["name"] for e in server.CAMPAIGNS.values()], ["Precious Campaign"])
        self.assertTrue(server.CAMPAIGNS_DIRTY, "recovered state should be rewritten to the save file")
        kept = list(server.BACKUP_DIR.glob("unreadable-*.dat"))
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0].read_bytes(), b"PDNDv2:this is garbage")

    def test_corrupt_save_with_no_backup_still_keeps_a_copy(self):
        server.STATE_FILE.write_bytes(b"\x00\x01 not a save")
        server.load_state_from_disk()
        self.assertEqual(server.CAMPAIGNS, {})
        kept = list(server.BACKUP_DIR.glob("unreadable-*.dat"))
        self.assertEqual(len(kept), 1)
        self.assertEqual(kept[0].read_bytes(), b"\x00\x01 not a save")

    def test_a_bad_newest_backup_falls_through_to_an_older_good_one(self):
        self.make_campaign("owner", "Good")
        server.save_state_to_disk()
        server.take_backup()
        server.BACKUP_DIR.mkdir(exist_ok=True)
        (server.BACKUP_DIR / "backup-99999999-999999.dat").write_bytes(b"PDNDv2:junk")  # sorts as newest
        server.STATE_FILE.write_bytes(b"junk")
        server.CAMPAIGNS = {}
        server.load_state_from_disk()
        self.assertEqual([e["meta"]["name"] for e in server.CAMPAIGNS.values()], ["Good"])


class PasswordHelpers(unittest.TestCase):
    def test_real_hashing_cost_is_high(self):
        self.assertGreaterEqual(auth.PBKDF2_ITERATIONS, 600_000)

    def test_hash_and_verify(self):
        rec = auth.hash_password("correct horse")
        self.assertTrue(auth.verify_password("correct horse", rec))
        self.assertFalse(auth.verify_password("correct horsf", rec))
        self.assertNotIn("correct horse", json.dumps(rec))
        self.assertNotEqual(auth.hash_password("correct horse")["salt"], rec["salt"])

    def test_malformed_record_is_just_a_failure(self):
        self.assertFalse(auth.verify_password("x", {}))
        self.assertFalse(auth.verify_password("x", {"salt": "zz", "hash": "00", "iterations": 5}))

    def test_email_and_password_rules(self):
        self.assertEqual(auth.normalize_email("  Ash@Example.COM "), "ash@example.com")
        for bad in ["", "nope", "a@b", "a b@c.de", "@c.de", None, 5, "a@b.c"]:
            self.assertIsNone(auth.normalize_email(bad), bad)
        self.assertIsNotNone(auth.password_problem("short"))
        self.assertIsNone(auth.password_problem("long enough pw"))
        self.assertIsNotNone(auth.password_problem("x" * 201))


class TokenVerification(unittest.TestCase):
    def fetcher(self, url, force=False):
        return {fx.JWK["kid"]: fx.JWK}

    def verify(self, token, provider=auth.GOOGLE, audience="test-google-client"):
        return auth.verify_id_token(token, provider, audience, jwks_fetcher=self.fetcher)

    def test_valid_token(self):
        claims = self.verify(fx.GOOD)
        self.assertEqual(claims["sub"], "google-sub-111")

    def test_rejects_everything_that_should_be_rejected(self):
        cases = {
            "expired": fx.EXPIRED, "wrong audience": fx.WRONG_AUD, "wrong issuer": fx.WRONG_ISS,
            "tampered payload": fx.TAMPERED, "alg none": fx.ALG_NONE, "HS256 confusion": fx.HS256,
            "garbage": "not.a.jwt", "empty": "",
        }
        for label, token in cases.items():
            with self.assertRaises(ValueError, msg=label):
                self.verify(token)

    def test_apple_issuer_and_unconfigured_provider(self):
        self.assertEqual(self.verify(fx.APPLE, auth.APPLE, "test-apple-client")["sub"], "apple-sub-222")
        with self.assertRaises(ValueError):
            self.verify(fx.GOOD, auth.GOOGLE, None)
        with self.assertRaises(ValueError):
            self.verify(fx.GOOD, auth.APPLE, "test-google-client")  # google token, apple issuer

    def test_unknown_key_id(self):
        with self.assertRaises(ValueError):
            auth.verify_id_token(fx.GOOD, auth.GOOGLE, "test-google-client", jwks_fetcher=lambda u, force=False: {})


class Accounts(ServerCase):
    def register(self, email="ash@example.com", password="pikachu123", nid="trainer-A"):
        return call(self.base, "POST", "/api/auth/register", {"email": email, "password": password, "networkId": nid})

    def login(self, email="ash@example.com", password="pikachu123", nid="trainer-B"):
        return call(self.base, "POST", "/api/auth/login", {"email": email, "password": password, "networkId": nid})

    def test_register_login_me_logout(self):
        status, out = self.register()
        self.assertEqual(status, 200)
        self.assertEqual(out["account"]["networkId"], "trainer-A")
        self.assertTrue(out["account"]["hasPassword"])
        self.assertNotIn("password", json.dumps(out["account"]).lower().replace("haspassword", ""))
        status, out = call(self.base, "GET", "/api/auth/me", token=out["token"])
        self.assertEqual((status, out["account"]["email"]), (200, "ash@example.com"))
        status, login = self.login()
        self.assertEqual(status, 200)
        self.assertEqual(login["account"]["networkId"], "trainer-A", "a new device adopts the account's primary id")
        self.assertEqual(call(self.base, "POST", "/api/auth/logout", {}, token=login["token"])[0], 200)
        self.assertEqual(call(self.base, "GET", "/api/auth/me", token=login["token"])[0], 401)

    def test_wrong_password_unknown_email_and_duplicates(self):
        self.register()
        status, out = self.login(password="wrong-password")
        self.assertEqual((status, out["error"]), (401, "Wrong email or password."))
        status, out2 = self.login(email="nobody@example.com")
        self.assertEqual((status, out2["error"]), (401, out["error"]), "unknown email must look identical")
        self.assertEqual(self.register(nid="trainer-Z")[0], 409)            # same email
        self.assertEqual(self.register(email="b@example.com")[0], 200)      # id already linked elsewhere: the new account gets its own
        self.assertEqual(self.register(email="not-an-email", nid="q")[0], 400)
        self.assertEqual(self.register(email="c@example.com", password="short", nid="q")[0], 400)
        self.assertEqual(call(self.base, "GET", "/api/auth/me")[0], 401)
        self.assertEqual(call(self.base, "GET", "/api/auth/me", token="forged")[0], 401)

    def test_login_is_throttled_per_email_and_a_good_login_is_not_counted_against_you(self):
        self.register()
        for _ in range(server.AUTH_LIMIT_EMAIL):
            self.assertEqual(self.login(password="nope-nope")[0], 401)
        self.assertEqual(self.login(password="nope-nope")[0], 429)
        self.assertEqual(self.login()[0], 429, "even the right password waits out the lockout")

    def test_forwarded_for_is_only_trusted_from_the_local_proxy(self):
        # Test requests come from 127.0.0.1 (the proxy case): distinct
        # X-Forwarded-For addresses are tracked separately, so one noisy
        # client can't lock everyone else out behind the proxy.
        self.register()
        for _ in range(server.AUTH_LIMIT_IP):
            call(self.base, "POST", "/api/auth/login", {"email": "x@y.zz", "password": "whatever1"}, headers={"X-Forwarded-For": "9.9.9.9"})
        self.assertEqual(call(self.base, "POST", "/api/auth/login", {"email": "x@y.zz", "password": "whatever1"}, headers={"X-Forwarded-For": "9.9.9.9"})[0], 429)
        self.assertEqual(self.login(nid="trainer-Q")[0], 200)

    def test_sessions_and_accounts_survive_a_restart_but_tokens_are_not_stored(self):
        _, out = self.register()
        server.save_state_to_disk()
        raw = server._xor(server.STATE_FILE.read_bytes()[len(server._MAGIC):], server._FILE_KEY).decode()
        self.assertNotIn(out["token"], raw)
        self.assertNotIn("pikachu123", raw)
        server.CAMPAIGNS, server.ACCOUNTS, server.SESSIONS = {}, {}, {}
        server.load_state_from_disk()
        self.assertEqual(call(self.base, "GET", "/api/auth/me", token=out["token"])[0], 200)

    def test_expired_session_is_rejected(self):
        _, out = self.register()
        for s in server.SESSIONS.values():
            s["expires"] = time.time() - 1
        self.assertEqual(call(self.base, "GET", "/api/auth/me", token=out["token"])[0], 401)

    def test_provider_signin_is_off_until_configured(self):
        status, out = call(self.base, "POST", "/api/auth/google", {"credential": fx.GOOD, "networkId": "n"})
        self.assertEqual(status, 503)
        status, cfg = call(self.base, "GET", "/api/auth/config")
        self.assertEqual(cfg, {"google": None, "apple": None, "emailCodes": False, "devLogin": False})

    def test_google_signin_creates_then_reuses_an_account_and_rejects_forgeries(self):
        server.GOOGLE_CLIENT_ID = "test-google-client"
        auth._JWKS_CACHE[auth.GOOGLE["jwks_url"]] = (time.time(), {fx.JWK["kid"]: fx.JWK})
        for bad in (fx.TAMPERED, fx.EXPIRED, fx.WRONG_AUD, fx.ALG_NONE):
            self.assertEqual(call(self.base, "POST", "/api/auth/google", {"credential": bad, "networkId": "n1"})[0], 401)
        self.assertEqual(len(server.ACCOUNTS), 0)
        status, first = call(self.base, "POST", "/api/auth/google", {"credential": fx.GOOD, "networkId": "device-1"})
        self.assertEqual((status, first["account"]["networkId"]), (200, "device-1"))
        status, again = call(self.base, "POST", "/api/auth/google", {"credential": fx.GOOD, "networkId": "device-2"})
        self.assertEqual(again["account"]["networkId"], "device-1", "same Google user -> same account")
        self.assertEqual(len(server.ACCOUNTS), 1)

    def test_google_never_merges_into_an_unverified_email_account(self):
        server.GOOGLE_CLIENT_ID = "test-google-client"
        auth._JWKS_CACHE[auth.GOOGLE["jwks_url"]] = (time.time(), {fx.JWK["kid"]: fx.JWK})
        # Someone pre-registers the victim's email (never verified)...
        self.register(email="player@example.com", password="attacker-pw-1", nid="attacker-id")
        # ...the real owner then signs in with Google (same email in the token).
        status, out = call(self.base, "POST", "/api/auth/google", {"credential": fx.GOOD, "networkId": "victim-id"})
        self.assertEqual(status, 200)
        self.assertEqual(out["account"]["networkId"], "victim-id")
        self.assertFalse(out["account"]["hasPassword"], "must be a separate account, not the attacker's")
        self.assertEqual(len(server.ACCOUNTS), 2)

    def test_apple_signin_and_linking_a_provider_to_a_signed_in_account(self):
        server.APPLE_CLIENT_ID = "test-apple-client"
        auth._JWKS_CACHE[auth.APPLE["jwks_url"]] = (time.time(), {fx.JWK["kid"]: fx.JWK})
        _, reg = self.register()
        status, out = call(self.base, "POST", "/api/auth/apple", {"id_token": fx.APPLE, "networkId": "trainer-A"}, token=reg["token"])
        self.assertEqual(status, 200)
        self.assertEqual(sorted(out["account"]["providers"]), ["apple"])
        self.assertTrue(out["account"]["hasPassword"])
        self.assertEqual(len(server.ACCOUNTS), 1)
        # Signing in with Apple alone (signed out) now reaches that same account.
        status, out = call(self.base, "POST", "/api/auth/apple", {"id_token": fx.APPLE, "networkId": "other-device"})
        self.assertEqual(out["account"]["email"], "ash@example.com")


class CampaignAuthorization(ServerCase):
    """Who may read or change what once a campaign exists. The key threat:
    every member can see every other member's id (the online list), so
    nothing may be decided by an id the client merely claims."""

    def setUp(self):
        super().setUp()
        reg = lambda email, nid: call(self.base, "POST", "/api/auth/register", {"email": email, "password": "password-123", "networkId": nid})[1]["token"]
        self.owner_tok, self.member_tok, self.outsider_tok = reg("o@example.com", "id-owner"), reg("m@example.com", "id-member"), reg("x@example.com", "id-outsider")
        self.cid, self.entry = self.make_campaign("id-owner", "Table")
        self.entry["meta"]["memberIds"].append("id-member")
        self.state = self.entry["state"]
        self.state["playerSaves"]["id-owner"] = {"current": {"networkId": "id-owner", "trainer": {"name": "Owner"}, "party": []}, "named": {}}
        self.state["playerSaves"]["id-member"] = {"current": {"networkId": "id-member", "trainer": {"name": "Member"}, "party": []}, "named": {}}

    def get(self, path, tok):
        return call(self.base, "GET", f"{path}{'&' if '?' in path else '?'}campaignId={self.cid}", token=tok)

    def post(self, path, body, tok):
        return call(self.base, "POST", path, {"campaignId": self.cid, **body}, token=tok)

    def test_campaign_data_needs_a_signed_in_member(self):
        for path in ["/api/trainers", "/api/fullturn", "/api/battlelog", "/api/music", "/api/npcs", "/api/wild", "/api/trainer/id-owner"]:
            self.assertEqual(self.get(path, None)[0], 401, path)
            self.assertEqual(self.get(path, self.outsider_tok)[0], 403, path)
            self.assertEqual(self.get(path, self.member_tok)[0], 200 if path != "/api/trainer/id-owner" else 404, path)
        self.assertEqual(call(self.base, "GET", f"/api/campaign/{self.cid}?networkId=id-outsider", token=self.outsider_tok)[0], 404, "can't even confirm the campaign exists")

    def test_a_member_cannot_read_or_change_another_players_save_inbox_or_directives(self):
        m = self.member_tok
        self.assertEqual(self.get("/api/playersave?id=id-member", m)[0], 200)
        for path in ["/api/playersave?id=id-owner", "/api/inbox/id-owner", "/api/directives/id-owner"]:
            self.assertEqual(self.get(path, m)[0], 403, path)
        before = json.dumps(self.state["playerSaves"]["id-owner"], sort_keys=True)
        for path, body in [("/api/playersave", {"id": "id-owner", "save": {"party": [], "evil": True}}),
                           ("/api/playersave/named", {"id": "id-owner", "name": "x", "save": {}}),
                           ("/api/playersave/named/delete", {"id": "id-owner", "name": "x"}),
                           ("/api/trainer", {"id": "id-owner", "name": "Imposter"}),
                           ("/api/inbox/id-owner/ack", {"ids": ["a"]}),
                           ("/api/directives/id-owner/ack", {"ids": ["a"]})]:
            self.assertEqual(self.post(path, body, m)[0], 403, path)
        self.assertEqual(json.dumps(self.state["playerSaves"]["id-owner"], sort_keys=True), before)
        self.assertNotIn("id-owner", self.state["trainers"])
        self.assertEqual(self.post("/api/playersave", {"id": "id-member", "save": {"party": [], "ok": 1}}, m)[0], 200)

    def test_sound_effects_are_private_to_their_campaign(self):
        sfx = Path(self.tmp.name) / "sfx"
        (sfx / self.cid).mkdir(parents=True)
        (sfx / self.cid / "Hit.mp3").write_bytes(b"ID3audio")
        (sfx / "other-campaign").mkdir()
        (sfx / "other-campaign" / "Secret.mp3").write_bytes(b"x")
        (sfx / "outside.mp3").write_bytes(b"x")
        old, server.SFX_DIR = server.SFX_DIR, sfx
        try:
            self.assertEqual(self.get("/api/sfx", None)[0], 401)
            self.assertEqual(self.get("/api/sfx", self.outsider_tok)[0], 403)
            self.assertEqual(self.get("/api/sfx/Hit.mp3", self.outsider_tok)[0], 403)
            self.assertEqual(self.get("/api/sfx", self.member_tok)[1], {"files": ["Hit.mp3"]})
            status, body = self.get("/api/sfx/Hit.mp3", self.member_tok)
            self.assertEqual((status, body), (200, b"ID3audio"))
            for name in ["Secret.mp3", "..%2Foutside.mp3", "..%5Coutside.mp3", "Hit.txt"]:
                self.assertEqual(self.get(f"/api/sfx/{name}", self.member_tok)[0], 404, name)
            # a campaign with no folder just has no sounds, and the static route is gone
            self.assertEqual(call(self.base, "GET", "/sfx/Hit.mp3")[0], 404)
        finally:
            server.SFX_DIR = old

    def test_knowing_the_owners_id_does_not_make_you_the_owner(self):
        m = self.member_tok
        # The owner's id is public to members (it's in the online list); a claimed id must prove nothing.
        status, out = call(self.base, "GET", f"/api/campaign/{self.cid}?networkId=id-owner", token=m)
        self.assertEqual(status, 200)
        self.assertFalse(out["isOwner"])
        for secret in ("dmPassword", "inviteCode", "memberIds", "ownerId", "dmIds"):
            self.assertNotIn(secret, out)
        status, listing = call(self.base, "GET", "/api/campaigns?networkId=id-member", token=m)
        self.assertFalse(listing["campaigns"][0]["isOwner"])
        for action, body in [("rename", {"name": "Hijacked"}), ("regenerate-code", {}), ("set-dm", {"memberId": "id-member", "dm": True}),
                             ("remove-member", {"memberId": "id-owner"}), ("transfer-owner", {"newOwnerId": "id-member"}), ("delete", {})]:
            status, _ = call(self.base, "POST", f"/api/campaigns/{self.cid}/{action}", {"networkId": "id-owner", **body}, token=m)
            self.assertEqual(status, 403, action)
        self.assertIn(self.cid, server.CAMPAIGNS)
        self.assertEqual(self.entry["meta"]["name"], "Table")
        # An outsider can't tell the campaign exists, let alone manage it.
        status, _ = call(self.base, "POST", f"/api/campaigns/{self.cid}/delete", {"networkId": "id-owner"}, token=self.outsider_tok)
        self.assertEqual(status, 404)
        # The real owner (via their session) still can.
        status, out = call(self.base, "GET", f"/api/campaign/{self.cid}?networkId=id-owner", token=self.owner_tok)
        self.assertTrue(out["isOwner"] and out["inviteCode"])
        self.assertNotIn("dmPassword", out, "there is no DM password any more")
        self.assertEqual(out["dmIds"], ["id-owner"], "the owner is the DM to start with")
        status, out = call(self.base, "POST", f"/api/campaigns/{self.cid}/rename", {"name": "Renamed"}, token=self.owner_tok)
        self.assertEqual((status, out["name"]), (200, "Renamed"))

    def test_only_the_owner_sets_the_rules_edition(self):
        base = f"/api/campaigns/{self.cid}/set-edition"
        status, _ = call(self.base, "POST", base, {"networkId": "id-member", "edition": "2024"}, token=self.member_tok)
        self.assertEqual(status, 403)
        self.entry["meta"].pop("edition", None)   # a campaign from before this existed has none: players keep their own choice
        status, out = call(self.base, "GET", f"/api/campaign/{self.cid}?networkId=id-member", token=self.member_tok)
        self.assertIsNone(out["edition"])
        status, out = call(self.base, "POST", base, {"networkId": "id-owner", "edition": "2024"}, token=self.owner_tok)
        self.assertEqual((status, out["edition"]), (200, "2024"))
        status, _ = call(self.base, "POST", base, {"networkId": "id-owner", "edition": "3.5"}, token=self.owner_tok)
        self.assertEqual(status, 400)
        # members see it (it's not a secret), and so does a brand-new campaign
        status, out = call(self.base, "GET", f"/api/campaign/{self.cid}?networkId=id-member", token=self.member_tok)
        self.assertEqual(out["edition"], "2024")
        status, made = call(self.base, "POST", "/api/campaigns", {"name": "New", "networkId": "id-owner", "system": "dnd5e", "edition": "2024"}, token=self.owner_tok)
        self.assertEqual((status, made["edition"]), (200, "2024"))
        status, made = call(self.base, "POST", "/api/campaigns", {"name": "Bad", "networkId": "id-owner", "system": "dnd5e", "edition": "nope"}, token=self.owner_tok)
        self.assertEqual(made["edition"], "2014")

    def test_messages_cannot_be_forged_or_flooded(self):
        m = self.member_tok
        good = {"fromId": "id-member", "toId": "id-owner", "type": "note", "payload": {"text": "hi"}}
        self.assertEqual(self.post("/api/send", {**good, "fromId": "id-owner"}, m)[0], 403, "can't send as someone else")
        self.assertEqual(self.post("/api/send", {**good, "toId": "id-stranger"}, m)[0], 404, "recipient must be a member")
        self.assertEqual(self.post("/api/send", {**good, "type": "exploit"}, m)[0], 400)
        self.assertEqual(self.post("/api/send", {**good, "payload": "string"}, m)[0], 400)
        self.assertEqual(self.post("/api/send", {**good, "payload": {"text": "y" * 5000}}, m)[0], 200)
        self.assertEqual(len(self.state["inbox"]["id-owner"][0]["payload"]["text"]), server.MAX_TEXT)
        for _ in range(server.MAX_INBOX + 20):
            self.post("/api/send", good, m)
        self.assertEqual(len(self.state["inbox"]["id-owner"]), server.MAX_INBOX)
        self.assertEqual(self.get("/api/inbox/id-owner", self.owner_tok)[0], 200)

    def test_player_moves_only_as_yourself_unless_you_hold_the_dm_token(self):
        self.state["fullTurn"] = {"combatants": [], "currentIndex": 0, "round": 1, "background": "", "spreadHitsAllies": False, "phase": "live"}
        status, out = self.post("/api/fullturn/playermove", {"networkId": "id-owner", "combatants": []}, self.member_tok)
        self.assertEqual(status, 403)
        status, out = self.post("/api/fullturn/playermove", {"networkId": "id-member", "combatants": []}, self.member_tok)
        self.assertEqual((status, out.get("error")), (200, "not a combatant"), "allowed through to the game rules")
        server.DM_TOKENS["dmtok"] = {"cid": self.cid, "exp": time.time() + 60, "acc": server.account_owning_network_id("id-owner")["id"]}
        status, out = self.post("/api/fullturn/playermove", {"networkId": "id-owner", "combatants": [], "token": "dmtok"}, self.member_tok)
        self.assertEqual(status, 200)

    def test_pinging_the_dm_keeps_the_order_and_only_the_dm_reads_it(self):
        dm = server.account_owning_network_id("id-owner")["id"]
        server.DM_TOKENS["dmtok"] = {"cid": self.cid, "exp": time.time() + 60, "acc": dm}
        self.assertEqual(self.post("/api/dmping", {"id": "id-owner", "name": "Not me"}, self.member_tok)[0], 403, "can't ping as someone else")
        self.assertEqual(self.post("/api/dmping", {"id": "id-member", "name": "Ash"}, self.member_tok)[0], 200)
        self.assertEqual(self.post("/api/dmping", {"id": "id-owner", "name": "Misty"}, self.owner_tok)[0], 200)
        self.assertEqual(self.post("/api/dmping", {"id": "id-member", "name": "Ash again"}, self.member_tok)[0], 200, "pressing again keeps your place")
        self.assertEqual(self.get("/api/dmpings?token=nope", self.member_tok)[0], 403, "players can't read the list")
        status, out = self.get("/api/dmpings?token=dmtok", self.owner_tok)
        self.assertEqual((status, [(p["id"], p["name"]) for p in out["pings"]]), (200, [("id-member", "Ash"), ("id-owner", "Misty")]), "first to press is first")
        self.assertEqual(self.post("/api/dmping/clear", {"token": "nope", "id": "id-member"}, self.member_tok)[0], 403)
        self.post("/api/dmping/clear", {"token": "dmtok", "id": "id-member"}, self.owner_tok)
        self.assertEqual([p["id"] for p in self.get("/api/dmpings?token=dmtok", self.owner_tok)[1]["pings"]], ["id-owner"])
        self.post("/api/dmping/clear", {"token": "dmtok"}, self.owner_tok)
        self.assertEqual(self.get("/api/dmpings?token=dmtok", self.owner_tok)[1]["pings"], [])

    def test_oversized_and_malformed_requests(self):
        status, _ = call(self.base, "POST", "/api/auth/login", None, headers={"Content-Length": str(server.MAX_BODY + 1)})
        self.assertEqual(status, 413)
        req = urllib.request.Request(self.base + "/api/campaigns/join", method="POST", data=b"[1, 2]", headers={"Content-Type": "application/json", "Authorization": "Bearer " + self.member_tok})
        try:
            urllib.request.urlopen(req)
        except urllib.error.HTTPError as e:
            self.assertEqual(e.code, 400)
        status, _ = call(self.base, "POST", "/api/campaigns/join", {"code": "çodé-ünicode", "networkId": "id-member"}, token=self.member_tok)
        self.assertEqual(status, 404, "a non-ASCII invite code is just a wrong code, not a crash")


class SavedHubPages(ServerCase):
    """Pages put away from the hub live with the account (per campaign), never in the save file, and only you see yours."""

    def setUp(self):
        super().setUp()
        reg = lambda email, nid: call(self.base, "POST", "/api/auth/register", {"email": email, "password": "password-123", "networkId": nid})[1]["token"]
        self.owner_tok, self.member_tok, self.outsider_tok = reg("o@example.com", "id-owner"), reg("m@example.com", "id-member"), reg("x@example.com", "id-outsider")
        self.cid, self.entry = self.make_campaign("id-owner", "Table")
        self.entry["meta"]["memberIds"].append("id-member")
        self.other_cid, other = self.make_campaign("id-owner", "Other table")

    def get(self, tok, cid=None):
        return call(self.base, "GET", f"/api/savedpages?campaignId={cid or self.cid}", token=tok)

    def post(self, pages, tok, cid=None):
        return call(self.base, "POST", "/api/savedpages", {"campaignId": cid or self.cid, "pages": pages}, token=tok)

    def page(self, pid="p1", n=2):
        return {"id": pid, "title": "Ambush", "pageKind": "blank", "savedAt": 1, "items": [{"type": "note", "x": 10 * i, "y": 0, "text": "hi"} for i in range(n)]}

    def test_members_only_and_each_account_sees_its_own(self):
        self.assertEqual(self.get(None)[0], 401)
        self.assertEqual(self.get(self.outsider_tok)[0], 403)
        self.assertEqual(self.post([self.page()], self.outsider_tok)[0], 403)
        self.assertEqual(self.post([self.page()], self.member_tok)[0], 200)
        status, body = self.get(self.member_tok)
        self.assertEqual(status, 200)
        self.assertEqual([p["id"] for p in body["pages"]], ["p1"])
        self.assertEqual(self.get(self.owner_tok)[1]["pages"], [], "another member doesn't see them")
        self.assertEqual(self.get(self.owner_tok, self.other_cid)[1]["pages"], [])

    def test_per_campaign_and_kept_out_of_the_save_file(self):
        self.post([self.page("a")], self.owner_tok)
        self.post([self.page("b")], self.owner_tok, self.other_cid)
        self.assertEqual([p["id"] for p in self.get(self.owner_tok)[1]["pages"]], ["a"])
        self.assertEqual([p["id"] for p in self.get(self.owner_tok, self.other_cid)[1]["pages"]], ["b"])
        self.assertNotIn("Ambush", json.dumps(self.entry["state"]))
        self.post([], self.owner_tok)
        self.assertEqual(self.get(self.owner_tok)[1]["pages"], [])
        self.assertEqual(len(self.get(self.owner_tok, self.other_cid)[1]["pages"]), 1, "clearing one campaign leaves the other")

    def test_limits(self):
        self.assertEqual(self.post([self.page(f"p{i}") for i in range(21)], self.owner_tok)[0], 400)
        self.assertEqual(self.post([self.page(n=81)], self.owner_tok)[0], 400)
        self.assertEqual(self.post("nope", self.owner_tok)[0], 400)
        self.assertEqual(self.post([{"title": "no id", "items": []}], self.owner_tok)[0], 400)
        self.assertEqual(self.post([self.page(f"p{i}") for i in range(20)], self.owner_tok)[0], 200)


class DmViewAsPlayer(ServerCase):
    """The DM's preview of a player's map (/api/partymap?as=): needs the DM token, only for campaign members, and gives
    exactly the player's view (their fog and revealed places), nothing more."""

    def setUp(self):
        super().setUp()
        reg = lambda email, nid: call(self.base, "POST", "/api/auth/register", {"email": email, "password": "password-123", "networkId": nid})[1]["token"]
        self.owner_tok, self.member_tok = reg("o@example.com", "id-owner"), reg("m@example.com", "id-member")
        self.cid, self.entry = self.make_campaign("id-owner", "Table")
        self.entry["meta"]["memberIds"].append("id-member")
        self.entry["state"]["partyMap"] = {"name": "World", "w": 100, "h": 100, "pins": [{"id": "a", "x": .2, "y": .2, "revealed": True}, {"id": "secret", "x": .8, "y": .8}],
                                           "tokens": [{"id": "id-member", "x": .2, "y": .2}], "fog": {"enabled": False}}
        self.dm = call(self.base, "POST", "/api/dm/login", {"campaignId": self.cid}, token=self.owner_tok)[1].get("token") or ""

    def get(self, q, tok):
        return call(self.base, "GET", f"/api/partymap?campaignId={self.cid}&{q}", token=tok)

    def test_only_the_dm_and_only_as_a_member(self):
        self.assertTrue(self.dm, "the owner gets a DM token")
        self.assertEqual(self.get("as=id-member", self.member_tok)[0], 403, "a player can't look through someone else's eyes")
        self.assertEqual(self.get(f"token={self.dm}&as=id-stranger", self.owner_tok)[0], 403)
        status, body = self.get(f"token={self.dm}&as=id-member", self.owner_tok)
        self.assertEqual(status, 200)
        self.assertEqual([p["id"] for p in body["map"]["pins"]], ["a"], "the unrevealed place stays hidden, as for the player")
        full = self.get(f"token={self.dm}", self.owner_tok)[1]
        self.assertEqual(len(full["map"]["pins"]), 2, "without as= the DM still gets everything")


class PlannerPlans(ServerCase):
    """The campaign planner: each player shares their own notes and checklists, and only the DM can read everyone's."""

    def setUp(self):
        super().setUp()
        reg = lambda email, nid: call(self.base, "POST", "/api/auth/register", {"email": email, "password": "password-123", "networkId": nid})[1]["token"]
        self.owner_tok, self.p1_tok, self.p2_tok, self.outsider_tok = reg("o@example.com", "id-owner"), reg("a@example.com", "id-a"), reg("b@example.com", "id-b"), reg("x@example.com", "id-x")
        self.cid, self.entry = self.make_campaign("id-owner", "Table")
        self.entry["meta"]["memberIds"] += ["id-a", "id-b"]
        self.state = self.entry["state"]

    def share(self, tok, nid, plan, name="Ash"):
        return call(self.base, "POST", "/api/plan", {"campaignId": self.cid, "id": nid, "name": name, "plan": plan}, token=tok)

    def dm_token(self):
        status, out = call(self.base, "POST", "/api/dm/login", {"campaignId": self.cid, "password": self.entry["meta"]["dmPassword"]}, token=self.owner_tok)
        self.assertEqual(status, 200)
        return out["token"]

    def read(self, session, dm=None):
        return call(self.base, "GET", f"/api/plans?campaignId={self.cid}" + (f"&token={dm}" if dm else ""), token=session)

    def test_a_player_can_share_only_their_own_plan(self):
        plan = {"notes": [{"id": "n1", "title": "Ideas", "body": "Rob the bank"}], "lists": []}
        self.assertEqual(self.share(self.p1_tok, "id-a", plan)[0], 200)
        self.assertEqual(self.share(self.p1_tok, "id-b", plan)[0], 403, "can't write as another player")
        self.assertEqual(self.share(self.outsider_tok, "id-x", plan)[0], 403, "not a member of the campaign")
        self.assertEqual(self.share(self.p1_tok, "id-x", plan)[0], 403)
        self.assertEqual(self.share(None, "id-a", plan)[0], 401)
        self.assertEqual(self.share(self.p1_tok, "id-a", ["not", "a", "dict"])[0], 400)
        self.assertEqual(set(self.state["plans"]), {"id-a"})

    def test_only_the_dm_can_read_everyones_plans(self):
        self.share(self.p1_tok, "id-a", {"notes": [{"id": "n", "title": "A", "body": "secret plan"}]}, "Ash")
        self.share(self.p2_tok, "id-b", {"lists": [{"id": "l", "title": "Buy", "items": []}]}, "Misty")
        # a player (even the owner) without the DM token gets nothing, and the token can't be faked
        for tok in (self.p1_tok, self.owner_tok):
            self.assertEqual(self.read(tok)[0], 403)
            self.assertEqual(self.read(tok, "made-up-token")[0], 403)
        self.assertEqual(self.read(self.outsider_tok, "x")[0], 403)
        self.assertEqual(self.read(None)[0], 401)
        dm = self.dm_token()
        status, out = self.read(self.owner_tok, dm)
        self.assertEqual(status, 200)
        self.assertEqual(sorted(p["name"] for p in out["plans"]), ["Ash", "Misty"])
        self.assertEqual(next(p for p in out["plans"] if p["id"] == "id-a")["plan"]["notes"][0]["body"], "secret plan")
        # a DM token from one campaign opens nothing in another
        other_cid, other = self.make_campaign("id-owner", "Other")
        status, _ = call(self.base, "GET", f"/api/plans?campaignId={other_cid}&token={dm}", token=self.owner_tok)
        self.assertEqual(status, 403)

    def test_plans_are_size_capped_and_leave_with_the_member(self):
        big = {"notes": [{"id": "n", "title": "x", "body": "y" * (server.MAX_PLAN + 10)}]}
        self.assertEqual(self.share(self.p1_tok, "id-a", big)[0], 413)
        self.assertNotIn("id-a", self.state["plans"])
        self.share(self.p1_tok, "id-a", {"notes": []})
        self.share(self.p2_tok, "id-b", {"notes": []})
        status, _ = call(self.base, "POST", f"/api/campaigns/{self.cid}/remove-member", {"networkId": "id-owner", "memberId": "id-a"}, token=self.owner_tok)
        self.assertEqual(status, 200)
        self.assertEqual(set(self.state["plans"]), {"id-b"})
        status, out = self.read(self.owner_tok, self.dm_token())
        self.assertEqual([p["id"] for p in out["plans"]], ["id-b"])


class PartyMap(ServerCase):
    """The DM's shared map: only the DM publishes or moves things, players only ever see the places the DM has revealed."""

    IMG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="

    def setUp(self):
        super().setUp()
        reg = lambda email, nid: call(self.base, "POST", "/api/auth/register", {"email": email, "password": "password-123", "networkId": nid})[1]["token"]
        self.owner, self.member, self.outsider = reg("o@example.com", "id-owner"), reg("m@example.com", "id-member"), reg("x@example.com", "id-out")
        self.cid, self.entry = self.make_campaign("id-owner", "Table")
        self.entry["meta"]["memberIds"].append("id-member")
        status, out = call(self.base, "POST", "/api/dm/login", {"campaignId": self.cid, "password": self.entry["meta"]["dmPassword"]}, token=self.owner)
        self.dm = out.get("token") if status == 200 else None

    def post(self, path, body, tok):
        return call(self.base, "POST", path, {"campaignId": self.cid, **body}, token=tok)

    def get(self, path, tok):
        return call(self.base, "GET", f"{path}{'&' if '?' in path else '?'}campaignId={self.cid}", token=tok)

    def publish(self, **extra):
        pins = [{"id": "a", "x": .2, "y": .3, "label": "Town", "revealed": True}, {"id": "b", "x": .8, "y": .9, "label": "Secret lair", "note": "dragon", "revealed": False}]
        return self.post("/api/partymap", {"token": self.dm, "map": {"name": "World", "image": self.IMG, "w": 100, "h": 80, "pins": pins, "tokens": [{"id": "id-member", "name": "Mia", "x": .5, "y": .5}], **extra}}, self.owner)

    def test_only_the_dm_publishes_and_players_see_only_revealed_places(self):
        self.assertIsNotNone(self.dm, "dm login failed in the test setup")
        self.assertEqual(self.post("/api/partymap", {"map": {"image": self.IMG}}, self.member)[0], 403)
        self.assertEqual(self.post("/api/partymap", {"token": "nope", "map": {"image": self.IMG}}, self.owner)[0], 403)
        self.assertEqual(self.publish()[0], 200)
        status, out = self.get("/api/partymap", self.member)
        self.assertEqual(status, 200)
        self.assertEqual([p["label"] for p in out["map"]["pins"]], ["Town"])
        self.assertNotIn("dragon", json.dumps(out), "a hidden place's note must never reach a player")
        self.assertEqual(out["map"]["tokens"][0]["name"], "Mia")
        status, out = self.get(f"/api/partymap?token={self.dm}", self.owner)
        self.assertEqual(len(out["map"]["pins"]), 2)
        # a player can't pass the DM token off as theirs without having it, and an outsider can't read at all
        self.assertIn(self.get("/api/partymap", self.outsider)[0], (403, 404))

    def test_revealing_and_moving_use_the_live_update_and_keep_the_image(self):
        self.publish()
        pins = [{"id": "a", "x": .2, "y": .3, "label": "Town", "revealed": True}, {"id": "b", "x": .8, "y": .9, "label": "Secret lair", "revealed": True}]
        self.assertEqual(self.post("/api/partymap/live", {"pins": pins, "tokens": []}, self.member)[0], 403)
        self.assertEqual(self.post("/api/partymap/live", {"token": self.dm, "pins": pins, "tokens": [{"id": "x", "name": "Bo", "x": 5, "y": -2}]}, self.owner)[0], 200)
        out = self.get("/api/partymap", self.member)[1]["map"]
        self.assertEqual(len(out["pins"]), 2)
        self.assertEqual((out["tokens"][0]["x"], out["tokens"][0]["y"]), (1.0, 0.0), "positions are clamped to the map")
        self.assertEqual(out["image"], self.IMG)

    def test_bad_images_and_oversize_maps_are_refused_and_it_can_be_cleared(self):
        self.assertEqual(self.post("/api/partymap", {"token": self.dm, "map": {"image": "javascript:alert(1)"}}, self.owner)[0], 400)
        self.assertEqual(self.post("/api/partymap", {"token": self.dm, "map": {"image": "data:image/svg+xml;base64,AAAA"}}, self.owner)[0], 400)
        big = "data:image/png;base64," + "A" * (server.MAX_PARTYMAP + 10)
        self.assertEqual(self.post("/api/partymap", {"token": self.dm, "map": {"image": big}}, self.owner)[0], 413)
        self.publish()
        self.assertEqual(self.post("/api/partymap/clear", {"token": self.dm}, self.owner)[0], 200)
        self.assertIsNone(self.get("/api/partymap", self.member)[1]["map"])


class ResponseHardening(ServerCase):
    def headers_of(self, path):
        req = urllib.request.Request(self.base + path)
        with urllib.request.urlopen(req) as r:
            return r.headers

    def test_security_headers_and_no_version_leak(self):
        h = self.headers_of("/")
        self.assertEqual(h["X-Content-Type-Options"], "nosniff")
        self.assertEqual(h["X-Frame-Options"], "DENY")
        csp = h["Content-Security-Policy"]
        self.assertIn("frame-ancestors 'none'", csp)
        self.assertIn("object-src 'none'", csp)
        self.assertNotIn("unsafe-inline", csp.split("script-src")[1].split(";")[0], "no inline scripts allowed")
        self.assertNotIn("Python", h["Server"])
        self.assertNotIn("BaseHTTP", h["Server"])

    def test_the_page_has_no_inline_script_for_the_csp_to_block(self):
        import re
        html = (server.ROOT / "index.html").read_text(encoding="utf-8")
        self.assertEqual(re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", html), [])

    def test_folders_are_never_listed(self):
        for path in ["/js/", "/sprites/", "/css/", "/data/"]:
            status, _ = call(self.base, "GET", path)
            self.assertEqual(status, 404, path)


class AddPassword(ServerCase):
    def google_account(self, nid="browser-id"):
        server.GOOGLE_CLIENT_ID = "test-google-client"
        auth._JWKS_CACHE[auth.GOOGLE["jwks_url"]] = (time.time(), {fx.JWK["kid"]: fx.JWK})
        status, out = call(self.base, "POST", "/api/auth/google", {"credential": fx.GOOD, "networkId": nid})
        self.assertEqual(status, 200)
        return out["token"], out["account"]

    def test_google_account_can_add_a_password_then_sign_in_with_it_from_another_device(self):
        # The owner's real identity (a different device -- e.g. the desktop app) owns a campaign.
        cid, entry = self.make_campaign("desktop-id", "My Campaign")
        entry["state"]["playerSaves"]["desktop-id"] = {"current": {"networkId": "desktop-id", "trainer": {"name": "Ash"}, "party": []}, "named": {}}
        token, account = self.google_account("browser-id")
        self.assertEqual((account["email"], account["hasPassword"]), ("player@example.com", False))
        status, out = call(self.base, "POST", "/api/auth/set-password", {"password": "a-good-password"}, token=token)
        self.assertEqual((status, out["account"]["hasPassword"]), (200, True))
        # The desktop app can't use Google; it signs in with the new password instead.
        status, login = call(self.base, "POST", "/api/auth/login", {"email": "player@example.com", "password": "a-good-password", "networkId": "desktop-id"})
        self.assertEqual((status, login["account"]["networkId"]), (200, "browser-id"))
        meta = entry["meta"]
        self.assertEqual(meta["ownerId"], "browser-id", "ownership follows the account")
        self.assertIn("desktop-id", meta["memberIds"])
        self.assertEqual(entry["state"]["playerSaves"]["browser-id"]["current"]["trainer"]["name"], "Ash")
        self.assertEqual(entry["state"]["playerSaves"]["desktop-id"]["current"]["trainer"]["name"], "Ash", "original untouched")

    def test_rules(self):
        token, _ = self.google_account()
        self.assertEqual(call(self.base, "POST", "/api/auth/set-password", {"password": "a-good-password"})[0], 401)
        self.assertEqual(call(self.base, "POST", "/api/auth/set-password", {"password": "a-good-password"}, token="forged")[0], 401)
        self.assertEqual(call(self.base, "POST", "/api/auth/set-password", {"password": "short"}, token=token)[0], 400)
        self.assertEqual(call(self.base, "POST", "/api/auth/set-password", {"password": "a-good-password"}, token=token)[0], 200)
        status, out = call(self.base, "POST", "/api/auth/set-password", {"password": "another-password"}, token=token)
        self.assertEqual(status, 409, "can't overwrite an existing password this way")
        self.assertEqual(call(self.base, "POST", "/api/auth/login", {"email": "player@example.com", "password": "a-good-password"})[0], 200)

    def test_cannot_take_an_email_already_used_by_a_password_account(self):
        call(self.base, "POST", "/api/auth/register", {"email": "player@example.com", "password": "someone-elses-1", "networkId": "other"})
        token, _ = self.google_account("browser-id")
        status, out = call(self.base, "POST", "/api/auth/set-password", {"password": "a-good-password"}, token=token)
        self.assertEqual(status, 409)

    def test_account_without_an_email_cannot_add_a_password(self):
        acc = {"id": "x1", "email": None, "password": None, "providers": {"apple": "s"}, "networkId": "n", "linkedIds": ["n"], "createdAt": time.time()}
        server.ACCOUNTS["x1"] = acc
        with server.CAMPAIGNS_LOCK:
            token = server.issue_session("x1")
        self.assertEqual(call(self.base, "POST", "/api/auth/set-password", {"password": "a-good-password"}, token=token)[0], 400)


class HubShops(ServerCase):
    """The DM's shop widget: players haggle and buy as themselves; the DM's saves only answer offers, never lose them."""
    def setUp(self):
        super().setUp()
        self.cid, self.entry = self.make_campaign("trainer-dm")
        server.ACCOUNTS["p"] = {"id": "p", "email": "p@test.example.com", "password": "x", "providers": {}, "networkId": "trainer-p", "linkedIds": ["trainer-p"]}
        with server.CAMPAIGNS_LOCK:
            self.tok = server.issue_session("p")
        self.entry["meta"]["memberIds"].append("trainer-p")
        self.entry["state"]["hub"]["items"].append({"id": "s1", "type": "widget", "widget": "shop", "owner": "trainer-dm", "x": 0, "y": 0,
            "data": server.clean_shop({"name": "Mart", "items": [{"id": "pot", "name": "Potion", "price": 200, "stock": 1}]})})

    def shop(self, body, network_id="trainer-p"):
        return call(self.base, "POST", "/api/shop", {"campaignId": self.cid, "id": network_id, "shopId": "s1", "itemId": "pot", **body}, token=self.tok)

    def data(self):
        return self.entry["state"]["hub"]["items"][-1]["data"]

    def test_only_as_yourself(self):
        self.assertEqual(self.shop({"op": "offer", "price": 150}, network_id="trainer-dm")[0], 403)

    def test_an_offer_then_the_deal_price(self):
        self.assertEqual(self.shop({"op": "offer", "price": 150})[0], 200)
        offer = self.data()["offers"][-1]
        self.assertEqual((offer["price"], offer["status"], offer["by"]), (150, "pending", "trainer-p"))
        offer["status"] = "accepted"
        code, body = self.shop({"op": "buy"})
        self.assertEqual((code, body["price"], body["haggled"]), (200, 150, True))
        self.assertEqual(self.data()["items"][0]["stock"], 0)
        self.assertEqual(self.data()["offers"][-1]["status"], "used")
        self.assertEqual(self.shop({"op": "buy"})[0], 409)   # sold out

    def test_full_price_without_a_deal(self):
        self.assertEqual(self.shop({"op": "buy"})[1]["price"], 200)

    def test_the_dms_save_keeps_new_offers(self):
        self.shop({"op": "offer", "price": 120})
        handler_item = {"id": "s1", "type": "widget", "widget": "shop", "x": 0, "y": 0, "data": {"name": "Mart", "items": [{"id": "pot", "name": "Potion", "price": 200, "stock": 1}], "offers": []}}
        cleaned = server.clean_hub_item(handler_item, "trainer-dm", True)
        self.assertEqual(cleaned["data"]["offers"], [])
        self.assertIsNone(server.clean_hub_item(handler_item, "trainer-p", False))   # players can't place or edit a shop


class HubItemIcons(unittest.TestCase):
    """A bag item's card can carry the picture its owner picked, but only a plain icon file name."""
    def clean(self, icon):
        return server.clean_hub_item({"type": "item", "id": "i1", "x": 0, "y": 0, "name": "Potion", "icon": icon}, "trainer-a", False)

    def test_a_picked_icon_is_kept(self):
        self.assertEqual(self.clean({"category": "medicine", "filename": "super-potion.png"})["icon"], {"category": "medicine", "filename": "super-potion.png"})

    def test_anything_else_is_dropped(self):
        for bad in ({"category": "../x", "filename": "a.png"}, {"category": "medicine", "filename": "../../server.py"}, {"category": "medicine", "filename": "a.svg"}, "medicine/a.png"):
            self.assertNotIn("icon", self.clean(bad) or {})


class BattleFlee(ServerCase):
    """A player whose Pokémon fainted asks to flee; only the DM's answer takes them out of the battle."""
    def setUp(self):
        super().setUp()
        self.cid, self.entry = self.make_campaign("trainer-dm")
        server.ACCOUNTS["p"] = {"id": "p", "email": "p@test.example.com", "password": "x", "providers": {}, "networkId": "trainer-p", "linkedIds": ["trainer-p"]}
        with server.CAMPAIGNS_LOCK:
            self.tok = server.issue_session("p")
        self.entry["meta"]["memberIds"].append("trainer-p")
        self.entry["state"]["fullTurn"] = {"phase": "live", "combatants": [
            {"id": "c1", "sourceKind": "player", "sourceId": "trainer-p", "sourceLabel": "Pat", "side": "A", "mon": {"id": "m1", "name": "Pikachu", "currentHp": 0}},
            {"id": "c2", "sourceKind": "wild", "sourceId": "w1", "sourceLabel": "Wild", "side": "B", "mon": {"id": "w1", "name": "Rattata", "currentHp": 10}},
        ]}

    def act(self, network_id):
        return call(self.base, "POST", "/api/fullturn/playeraction", {"campaignId": self.cid, "networkId": network_id, "kind": "flee"}, token=self.tok)

    def test_only_for_your_own_trainer(self):
        self.assertEqual(self.act("trainer-someone-else")[0], 403)
        self.assertNotIn("fleeRequest", self.entry["state"]["fullTurn"])

    def test_asking_only_asks(self):
        code, body = self.act("trainer-p")
        self.assertEqual((code, body.get("ok")), (200, True))
        ft = self.entry["state"]["fullTurn"]
        self.assertEqual(ft["fleeRequest"]["networkId"], "trainer-p")
        self.assertEqual(len(ft["combatants"]), 2)   # still in the battle until the DM says so

    def test_the_dm_lets_them_go(self):
        self.act("trainer-p")
        handler = server.Handler.__new__(server.Handler)
        self.assertEqual(handler._handle_dm_action(self.entry["state"], "fleeAnswer", None, {"allow": True}), {"ok": True})
        ft = self.entry["state"]["fullTurn"]
        self.assertEqual([c["id"] for c in ft["combatants"]], ["c2"])
        self.assertIsNone(ft["fleeRequest"])
        self.assertTrue(ft["fleeAnswer"]["allowed"])

    def test_the_dm_says_no(self):
        self.act("trainer-p")
        handler = server.Handler.__new__(server.Handler)
        handler._handle_dm_action(self.entry["state"], "fleeAnswer", None, {"allow": False})
        ft = self.entry["state"]["fullTurn"]
        self.assertEqual(len(ft["combatants"]), 2)
        self.assertFalse(ft["fleeAnswer"]["allowed"])


class DevLogin(ServerCase):
    """The no-password local sign-in (PKDND_DEV_LOGIN): only on this machine, at a localhost address, never behind a proxy."""
    def tearDown(self):
        server.DEV_LOGIN, server.TRUST_PROXY = "", False
        super().tearDown()

    def dev(self, headers=None):
        return call(self.base, "POST", "/api/auth/dev", {"networkId": "trainer-dev"}, headers=headers)

    def test_off_unless_the_server_turns_it_on(self):
        server.DEV_LOGIN = ""
        self.assertEqual(self.dev({"Host": "localhost"})[0], 404)
        self.assertEqual(server.ACCOUNTS, {})

    def test_signs_in_a_local_tester_at_localhost(self):
        server.DEV_LOGIN = "1"
        code, body = self.dev({"Host": "localhost:8870"})
        self.assertEqual(code, 200)
        self.assertEqual(body["account"]["email"], server.DEV_LOGIN_EMAIL)
        self.assertEqual(call(self.base, "GET", "/api/auth/me", token=body["token"])[0], 200)
        # the same account every time, not a new one per sign-in
        self.assertEqual(self.dev({"Host": "127.0.0.1"})[1]["account"]["networkId"], body["account"]["networkId"])
        self.assertEqual(len(server.ACCOUNTS), 1)

    def test_can_name_an_existing_account(self):
        server.ACCOUNTS["a1"] = {"id": "a1", "email": "dm@test.example.com", "password": "x", "providers": {}, "networkId": "trainer-dm", "linkedIds": ["trainer-dm"]}
        server.DEV_LOGIN = "dm@test.example.com"
        code, body = self.dev({"Host": "localhost"})
        self.assertEqual((code, body["account"]["networkId"]), (200, "trainer-dm"))

    def test_refused_for_another_host_name_or_through_a_proxy(self):
        server.DEV_LOGIN = "1"
        self.assertEqual(self.dev({"Host": "fluxdev.org"})[0], 404)
        self.assertEqual(self.dev({"Host": "localhost", "X-Forwarded-For": "203.0.113.9"})[0], 404)
        server.TRUST_PROXY = True
        self.assertEqual(self.dev({"Host": "localhost"})[0], 404)
        self.assertEqual(server.ACCOUNTS, {})


class CampaignsRequireLogin(ServerCase):
    def signed_in(self, nid="trainer-A", email="ash@example.com"):
        _, out = call(self.base, "POST", "/api/auth/register", {"email": email, "password": "pikachu123", "networkId": nid})
        return out["token"]

    def test_list_create_and_join_are_refused_without_a_session(self):
        cid, entry = self.make_campaign("trainer-A", "Mine")
        code = entry["meta"]["inviteCode"]
        self.assertEqual(call(self.base, "GET", "/api/campaigns?networkId=trainer-A")[0], 401)
        self.assertEqual(call(self.base, "POST", "/api/campaigns", {"name": "x", "networkId": "trainer-A"})[0], 401)
        self.assertEqual(call(self.base, "POST", "/api/campaigns/join", {"code": code, "networkId": "newcomer"})[0], 401)
        self.assertEqual(call(self.base, "GET", "/api/campaigns?networkId=trainer-A", token="forged")[0], 401)
        self.assertEqual(len(server.CAMPAIGNS), 1, "nothing was created")
        self.assertNotIn("newcomer", entry["meta"]["memberIds"], "nothing was joined")

    def test_a_session_only_works_for_its_own_accounts_ids(self):
        self.make_campaign("trainer-B", "Someone else's")
        token = self.signed_in("trainer-A")
        status, out = call(self.base, "GET", "/api/campaigns?networkId=trainer-B", token=token)
        self.assertEqual(status, 401, "can't list another identity's campaigns")
        self.assertEqual(call(self.base, "POST", "/api/campaigns", {"name": "x", "networkId": "trainer-B"}, token=token)[0], 401)

    def test_signed_in_user_can_list_create_and_join(self):
        cid, entry = self.make_campaign("trainer-B", "Friend's")
        code = entry["meta"]["inviteCode"]
        token = self.signed_in("trainer-A")
        self.assertEqual(call(self.base, "GET", "/api/campaigns?networkId=trainer-A", token=token), (200, {"campaigns": []}))
        status, made = call(self.base, "POST", "/api/campaigns", {"name": "Mine", "networkId": "trainer-A"}, token=token)
        self.assertEqual((status, made["isOwner"]), (200, True))
        status, joined = call(self.base, "POST", "/api/campaigns/join", {"code": code, "networkId": "trainer-A"}, token=token)
        self.assertEqual(status, 200)
        names = sorted(c["name"] for c in call(self.base, "GET", "/api/campaigns?networkId=trainer-A", token=token)[1]["campaigns"])
        self.assertEqual(names, ["Friend's", "Mine"])

    def test_signing_out_hides_campaigns_again(self):
        self.make_campaign("trainer-A", "Mine")
        token = self.signed_in("trainer-A")
        self.assertEqual(call(self.base, "GET", "/api/campaigns?networkId=trainer-A", token=token)[0], 200)
        call(self.base, "POST", "/api/auth/logout", {}, token=token)
        self.assertEqual(call(self.base, "GET", "/api/campaigns?networkId=trainer-A", token=token)[0], 401)


class IdentityMerge(ServerCase):
    def seed_player(self, cid, entry, nid, name):
        entry["state"]["playerSaves"][nid] = {
            "current": {"networkId": nid, "trainer": {"name": name}, "party": [{"name": "Pikachu"}]},
            "named": {"before": {"networkId": nid, "trainer": {"name": name + " (old)"}}},
        }

    def test_signing_in_on_a_new_device_carries_membership_ownership_and_saves_without_deleting_anything(self):
        cid, entry = self.make_campaign("old-device", "Mine")
        entry["meta"]["memberIds"].append("friend")
        self.seed_player(cid, entry, "old-device", "Ash")
        # Account was created on a different device (primary = "new-device")...
        status, reg = call(self.base, "POST", "/api/auth/register", {"email": "ash@example.com", "password": "pikachu123", "networkId": "new-device"})
        self.assertEqual(status, 200)
        # ...then the person signs in from the old device, which owns the campaign.
        status, out = call(self.base, "POST", "/api/auth/login", {"email": "ash@example.com", "password": "pikachu123", "networkId": "old-device"})
        self.assertEqual(out["account"]["networkId"], "new-device")
        meta = entry["meta"]
        self.assertIn("new-device", meta["memberIds"])
        self.assertIn("old-device", meta["memberIds"], "old id stays a member")
        self.assertIn("friend", meta["memberIds"])
        self.assertEqual(meta["ownerId"], "new-device", "ownership follows the person")
        saves = entry["state"]["playerSaves"]
        self.assertEqual(saves["old-device"]["current"]["trainer"]["name"], "Ash", "the original save is untouched")
        self.assertIn("before", saves["old-device"]["named"])
        copied = saves["new-device"]
        self.assertEqual(copied["current"]["trainer"]["name"], "Ash")
        self.assertEqual(copied["current"]["networkId"], "new-device", "embedded id must be retargeted or the device flips back")
        self.assertEqual(copied["named"]["before"]["networkId"], "new-device")
        self.assertEqual(copied["current"]["party"], [{"name": "Pikachu"}])

    def test_an_existing_primary_save_is_never_overwritten_by_a_linked_one(self):
        cid, entry = self.make_campaign("old-device")
        self.seed_player(cid, entry, "old-device", "Old Ash")
        self.seed_player(cid, entry, "new-device", "Real Ash")
        call(self.base, "POST", "/api/auth/register", {"email": "ash@example.com", "password": "pikachu123", "networkId": "new-device"})
        call(self.base, "POST", "/api/auth/login", {"email": "ash@example.com", "password": "pikachu123", "networkId": "old-device"})
        saves = entry["state"]["playerSaves"]
        self.assertEqual(saves["new-device"]["current"]["trainer"]["name"], "Real Ash")
        self.assertEqual(saves["old-device"]["current"]["trainer"]["name"], "Old Ash")

    def test_an_id_belonging_to_another_account_is_never_taken(self):
        call(self.base, "POST", "/api/auth/register", {"email": "a@example.com", "password": "password-1", "networkId": "id-1"})
        call(self.base, "POST", "/api/auth/register", {"email": "b@example.com", "password": "password-2", "networkId": "id-2"})
        call(self.base, "POST", "/api/auth/login", {"email": "b@example.com", "password": "password-2", "networkId": "id-1"})
        owners = {a["email"]: a["linkedIds"] for a in server.ACCOUNTS.values()}
        self.assertEqual(owners["a@example.com"], ["id-1"])
        self.assertEqual(owners["b@example.com"], ["id-2"])


if __name__ == "__main__":
    unittest.main()
