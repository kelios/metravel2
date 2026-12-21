"""Run from repository root with python3 -B -m unittest discover -s __tests__/scripts -p test_indexnow_daily.py."""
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
