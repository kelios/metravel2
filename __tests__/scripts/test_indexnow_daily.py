"""Run from repository root with python3 -B -m unittest discover -s __tests__/scripts -p test_indexnow_daily.py."""
import hashlib
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.parse import parse_qs, urlsplit

from scripts import indexnow_daily as job

A, B, C = [job.SITE + name for name in "abc"]
DAY = "2026-12-20"
TODAY = "2026-12-21"


class IndexNowTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name) / "snapshot.json"
        self.send = Mock(return_value=200)
        self.pause = Mock()
        self.initial = {A: DAY, B: ""}
        self.sync(self.initial, "init")

    def sync(self, data, mode="run"):
        job.sync(self.path, data, mode, self.send, self.pause)

    def test_baseline_preview_and_unchanged_do_not_send(self):
        self.sync(self.initial)
        self.sync({C: DAY}, "check")
        with self.assertRaises(FileExistsError):
            self.sync({C: DAY}, "init")
        self.send.assert_not_called()
        self.assertEqual(json.loads(self.path.read_text()), self.initial)

    def test_paced_updates_additions_and_deletions_only_once(self):
        changed = {A: TODAY, C: ""}
        self.sync(changed)
        self.sync(changed)
        self.assertEqual([call.args[0] for call in self.send.call_args_list], [A, C, B])
        self.assertEqual(self.pause.call_count, 2)
        self.assertEqual(json.loads(self.path.read_text()), changed)

    def test_limit_preserves_overflow(self):
        with patch.object(job, "LIMIT", 1):
            self.sync({A: TODAY, B: DAY})
            self.sync({A: TODAY, B: DAY})
        self.assertEqual([call.args[0] for call in self.send.call_args_list], [A, B])

    def test_only_retry_pending_after_throttle_or_disconnect(self):
        self.send.side_effect = [202, 429, TimeoutError(), 200]
        changed = {A: TODAY, B: TODAY}
        with self.assertRaises(ValueError):
            self.sync(changed)
        with self.assertRaises(TimeoutError):
            self.sync(changed)
        self.sync(changed)
        self.assertEqual([call.args[0] for call in self.send.call_args_list], [A, B, B, B])

    def test_invalid_input_never_commits(self):
        for data in [{}, {"https://example.org/": DAY}, {A: "invalid"}]:
            with self.assertRaises(ValueError):
                self.sync(data)
        self.assertEqual(json.loads(self.path.read_text()), self.initial)
        self.path.write_text("{}")
        with self.assertRaises(ValueError):
            self.sync(self.initial)
        self.send.assert_not_called()

    def test_partial_sitemap_cannot_trigger_mass_removals(self):
        job.save(self.path, {job.SITE + str(n): DAY for n in range(50)})
        with self.assertRaises(ValueError):
            self.sync(self.initial)
        self.send.assert_not_called()

    def test_single_url_transport(self):
        xml = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>' + A + '?x=1&amp;y=2</loc></url></urlset>'
        url = A + "?x=1&y=2"
        self.assertEqual(job.parse_sitemap(xml), {url: ""})
        with patch.object(job, "urlopen") as request:
            request.return_value.__enter__.return_value.status = 202
            self.assertEqual(job.notify(url, "test-key"), 202)
            request.assert_called_once()
            target = urlsplit(request.call_args.args[0])
            self.assertEqual(target.hostname, "api.indexnow.org")
            self.assertEqual(parse_qs(target.query), {"url": [url], "key": ["test-key"]})


class SitemapReaderTest(unittest.TestCase):
    def setUp(self):
        self.ns = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'
        self.part = f'<urlset {self.ns}><url><loc>{A}</loc><lastmod>{DAY}</lastmod></url></urlset>\n'
        self.other = self.part.replace(A, B)
        self.version = hashlib.sha256((self.part + self.other).encode()).hexdigest()
        self.one = f"{job.SITEMAP}?part=1&v={self.version}"
        self.two = f"{job.SITEMAP}?part=2&v={self.version}"
        self.index = self.make_index(self.one, self.two)

    def make_index(self, *urls):
        links = "".join(f"<sitemap><loc>{url}</loc></sitemap>" for url in urls)
        return f'<sitemapindex {self.ns}>{links.replace("&", "&amp;")}</sitemapindex>'

    def reject(self, *bodies, error=ValueError):
        send, read = Mock(), Mock(side_effect=bodies)
        with patch.object(job, "save") as save, self.assertRaises(error):
            job.sync(None, job.load_snapshot(read), "run", send)
        send.assert_not_called()
        save.assert_not_called()
        return read.call_count

    def test_shared_producer_grammar_and_global_locations(self):
        cases = json.loads((Path(__file__).parent / "fixtures" / "sitemap-wire.json").read_text())
        self.assertEqual(job.load_snapshot(lambda _: cases["valid"]), {cases["url"]: "2024-02-29"})
        long_url = cases["valid"].replace("/a?", "/" + "🌆" * 1016 + "?")
        self.assertEqual(len(job.load_snapshot(lambda _: long_url)), 1)
        self.reject(long_url.replace("🌆", "🌆" * 2048, 1))
        for xml in cases["bad"]:
            with self.subTest(xml=xml):
                self.reject(xml)
        for loc in (A, job.SITE + "%61"):
            other = self.other.replace(B, loc)
            version = hashlib.sha256((self.part + other).encode()).hexdigest()
            index = self.index.replace(self.version, version)
            self.reject(index, self.part, other)

    def test_flat_and_numbered_sitemaps(self):
        self.assertEqual(job.load_snapshot(lambda _: self.part), {A: DAY})
        responses = {job.SITEMAP: self.index, self.one: self.part, self.two: self.other}
        self.assertEqual(job.load_snapshot(responses.__getitem__), {A: DAY, B: DAY})

    def test_all_references_checked_before_fetch(self):
        for bad in [self.one, self.two + '#fragment', self.two.replace('metravel.by', 'other.test'),
                    self.two.replace(self.version, 'a' * 64), self.two.replace("part=2", "part=3")]:
            self.assertEqual(self.reject(self.make_index(self.one, bad)), 1)
        self.assertEqual(self.reject(self.make_index(job.SITEMAP + "?part=1")), 1)
        self.assertEqual(self.reject(self.make_index(*[
            f"{job.SITEMAP}?part={n}&v={self.version}" for n in range(1, 10)
        ])), 1)

    def test_bad_second_part_never_reaches_sync(self):
        for bad in [self.index, self.part, self.other[:-5], '<urlset/>', TimeoutError(),
                    self.other.replace(B, C), self.other.strip(), self.other.replace(DAY, TODAY)]:
            self.assertEqual(self.reject(self.index, self.part, bad,
                                         error=(ValueError, job.ET.ParseError, TimeoutError)), 3)
        # A syntactically valid shortened index still has the full snapshot digest.
        self.assertEqual(self.reject(self.make_index(self.one), self.part), 2)

    def test_inclusive_byte_and_row_limits(self):
        bodies = [self.index, self.part, self.other]
        limits = dict(MAX_TOTAL_BYTES=sum(map(len, bodies)), MAX_TOTAL_ROWS=2,
                      MAX_PART_BYTES=max(map(len, bodies)), MAX_PART_ROWS=1, MAX_PARTS=2)
        with patch.multiple(job, **limits):
            self.assertEqual(job.load_snapshot(Mock(side_effect=bodies)), {A: DAY, B: DAY})
            for name, value in limits.items():
                with self.subTest(name=name), patch.object(job, name, value - 1):
                    self.reject(*bodies)
        with patch.object(job, "MAX_FLAT_BYTES", len(self.part) - 1):
            self.reject(self.part)
        with patch.object(job, "MAX_FLAT_ROWS", 0):
            self.reject(self.part)

    def test_scheduled_modes_sync_only_after_complete_version(self):
        for mode in ("init", "check", "run"):
            for last in (self.other, self.other.replace(DAY, TODAY), TimeoutError()):
                with self.subTest(mode=mode, last=last), tempfile.TemporaryDirectory() as tmp, \
                        patch.object(job, "STATE", Path(tmp)), patch.object(job.sys, "argv", ["job", mode]), \
                        patch.object(job, "build_opener") as opener, patch.object(job, "sync") as sync:
                    (Path(tmp) / "key").write_text("fixture-key")
                    response = opener.return_value.open.return_value.__enter__.return_value
                    response.status, response.headers = 200, {}
                    response.read.side_effect = [self.index.encode(), self.part.encode(),
                                                 last.encode() if isinstance(last, str) else last]
                    if last == self.other:
                        job.main()
                        sync.assert_called_once()
                        self.assertEqual(sync.call_args.args[:3],
                                         (Path(tmp) / "snapshot.json", {A: DAY, B: DAY}, mode))
                    else:
                        with self.assertRaises((ValueError, TimeoutError)):
                            job.main()
                        sync.assert_not_called()
                    requests = opener.return_value.open.call_args_list
                    self.assertEqual([r.args[0].full_url for r in requests], [job.SITEMAP, self.one, self.two])
                    self.assertTrue(all(r.args[0].get_header("Accept-encoding") == "identity" for r in requests))
                    self.assertFalse((Path(tmp) / "snapshot.json").exists())

    def test_scheduled_parts_use_remaining_wire_budget_and_deadline(self):
        clock = [0]

        def fetch(_limit):
            clock[0] += 10
            return [self.index, self.part, self.other][clock[0] // 10 - 1].encode()

        total = len((self.index + self.part + self.other).encode())
        with patch.object(job, "build_opener") as opener, patch.object(job, "MAX_TOTAL_BYTES", total), \
                patch.object(job.time, "monotonic", lambda: clock[0]):
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status, response.headers = 200, {}
            response.read.side_effect = fetch
            with self.assertRaises(TimeoutError):
                job.load_scheduled_snapshot()
            self.assertEqual([r.kwargs["timeout"] for r in opener.return_value.open.call_args_list], [30, 20, 10])
            self.assertEqual([r.args[0] for r in response.read.call_args_list],
                             [total + 1, total - len(self.index) + 1, len(self.other) + 1])

    def test_scheduled_rejects_bad_part_before_request(self):
        with patch.object(job, "build_opener") as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status, response.headers = 200, {}
            response.read.return_value = self.make_index(self.one, self.two.replace("part=2", "part=3")).encode()
            with self.assertRaisesRegex(ValueError, "Unexpected sitemap part"):
                job.load_scheduled_snapshot()
            opener.return_value.open.assert_called_once()

    def test_scheduled_transport_bounds_the_flat_response_and_rejects_non_identity(self):
        with patch.object(job, "build_opener") as opener:
            response = opener.return_value.open.return_value.__enter__.return_value
            response.status, response.headers = 200, {}
            response.read.return_value = self.part.encode()
            self.assertEqual(job.load_scheduled_snapshot(), {A: DAY})
            self.assertEqual(response.read.call_args.args, (job.MAX_FLAT_BYTES + 1,))
            self.assertIs(opener.call_args.args[0], job.NoRedirect)
            self.assertEqual(opener.return_value.open.call_args.args[0].get_header("Accept-encoding"), "identity")
            with patch.object(job, "MAX_FLAT_BYTES", len(self.part.encode()) - 1):
                with self.assertRaisesRegex(ValueError, "byte limit"):
                    job.load_scheduled_snapshot()
            for status, headers in [(302, {}), (200, {"Content-Encoding": "gzip"}),
                                    (200, {"Content-Length": str(job.MAX_FLAT_BYTES + 1)})]:
                response.status, response.headers = status, headers
                with self.assertRaises(ValueError):
                    job.load_scheduled_snapshot()
            self.assertEqual(response.read.call_count, 2)

    def test_deadline_is_shared_by_all_parts(self):
        # Time passes while reading the first part. No new request for part two.
        clock = [0]
        def delayed(url):
            clock[0] += 16
            return self.index if url == job.SITEMAP else self.part
        read = Mock(side_effect=delayed)
        with patch.object(job.time, "monotonic", lambda: clock[0]):
            with self.assertRaises(TimeoutError):
                job.load_snapshot(read)
        self.assertEqual(read.call_count, 2)

    def test_alarm_interrupts_a_stalled_read_and_is_cleared_before_sync(self):
        before = job.signal.getsignal(job.signal.SIGALRM)
        stalled = Mock(side_effect=lambda _: job.time.sleep(2))
        with patch.object(job, "SNAPSHOT_SECONDS", 0.05), patch.object(job, "sync") as sync:
            with self.assertRaises(TimeoutError):
                job.sync(None, job.load_snapshot(stalled), "run", Mock())
            sync.assert_not_called()
        stalled.assert_called_once()
        self.assertEqual(job.signal.getsignal(job.signal.SIGALRM), before)
        self.assertEqual(job.signal.getitimer(job.signal.ITIMER_REAL), (0, 0))

    def test_50001_urls_match_all_languages_and_dates(self):
        locales = ["ru", "be", "uk", "pl", "en"]
        expected = {f"{job.SITE}{locales[i % 5]}/{i}": DAY if i % 2 else TODAY for i in range(50_001)}
        rows = [f'<url><loc>{url}</loc><lastmod>{stamp}</lastmod></url>' for url, stamp in expected.items()]
        parts = [f'<urlset {self.ns}>{"".join(group)}</urlset>'.encode() for group in [rows[:40_000], rows[40_000:]]]
        version = hashlib.sha256(b"".join(parts)).hexdigest()
        index = self.make_index(*(f"{job.SITEMAP}?part={n}&v={version}" for n in (1, 2)))
        self.assertEqual(job.load_snapshot(Mock(side_effect=[index, *parts])), expected)
        self.reject(f'<urlset {self.ns}>{"".join(rows)}</urlset>')
