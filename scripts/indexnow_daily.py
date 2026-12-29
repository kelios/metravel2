#!/usr/bin/env python3
"""Compare one public urlset per invocation. Install outside the app checkout."""
import argparse
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import ssl
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, HTTPSHandler, Request, build_opener, urlopen
import xml.etree.ElementTree as ET

SITE = "https://metravel.by/"
ENDPOINT = "https://api.indexnow.org/indexnow"
LIMIT = 10
SITEMAP = SITE + "sitemap.xml"
NS = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
STATE = Path.home() / ".metravel-indexnow"
# Shared with #5506 and scripts/lib/sitemapReader.js. The legacy flat XML
# has a separate allowance matching the existing last-good cache.
MAX_FLAT_BYTES = 16 * 1024 * 1024
MAX_FLAT_ROWS = 50_000
MAX_PART_BYTES = 12 * 1024 * 1024
MAX_PART_ROWS = 40_000
MAX_PARTS = 8
MAX_TOTAL_BYTES = 48 * 1024 * 1024
MAX_TOTAL_ROWS = 100_000
SNAPSHOT_SECONDS = 30


def validate(snapshot):
    if not isinstance(snapshot, dict) or not snapshot:
        raise ValueError("Empty or invalid snapshot")
    for url, stamp in snapshot.items():
        if not url.startswith(SITE) or "#" in url or not isinstance(stamp, str):
            raise ValueError("Invalid sitemap entry")
        if stamp:
            datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    return snapshot


# Same narrow wire format as sitemapReader.js. Reject extensions before ET
# can discard comments, normalize entities or expand declarations.
OPEN_SET = '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
OPEN_LINKS = OPEN_SET[:-1] + ' xmlns:xhtml="http://www.w3.org/1999/xhtml">'
OPEN_INDEX = '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
ROW = re.compile(r'<url>\s*<loc>([^<]{1,2048})</loc>\s*'
                 r'(?:<lastmod>[0-9]{4}-[0-9]{2}-[0-9]{2}</lastmod>\s*)?'
                 r'(?:<changefreq>(?:always|hourly|daily|weekly|monthly|yearly|never)</changefreq>\s*)?'
                 r'(?:<priority>(?:0(?:\.[0-9]+)?|1(?:\.0+)?)</priority>\s*)?')
LINK = re.compile(r'<xhtml:link rel="alternate" hreflang="([A-Za-z0-9-]+)" href="([^"]{1,2048})"/>\s*')
END_ROW = re.compile(r'</url>\s*')
REFERENCE = re.compile(r'<sitemap>\s*<loc>\s*' + re.escape(SITEMAP) +
                       r'\?part=[1-9]&amp;v=[a-f0-9]{64}\s*</loc>\s*</sitemap>\s*')


def canonical_key(loc):
    def decode(match):
        char = chr(int(match[0][1:], 16))
        return char if re.fullmatch(r'[A-Za-z0-9._~-]', char) else match[0].upper()

    if not loc.startswith(SITE) or re.search(r'[\s#]|%(?![0-9a-fA-F]{2})', loc):
        raise ValueError("Invalid sitemap location")
    key = re.sub(r'%[0-9a-fA-F]{2}', decode, loc)
    if re.search(r'/\.{1,2}(?=/|\?|$)', key):
        raise ValueError("Invalid sitemap path")
    return key


def parse_document(xml):
    if re.search(r'[\u0085\ufeff]|[^\S \t\n\r]', xml):
        raise ValueError("Invalid XML whitespace")
    text = xml.removeprefix('<?xml version="1.0" encoding="UTF-8"?>').strip()
    if re.search(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]', xml):
        raise ValueError("Invalid XML character")
    opening = next((tag for tag in (OPEN_INDEX, OPEN_SET, OPEN_LINKS) if text.startswith(tag)), None)
    closing = '</sitemapindex>' if opening == OPEN_INDEX else '</urlset>'
    if not opening or not text.endswith(closing):
        raise ValueError("Invalid sitemap root")
    entries = text[len(opening):-len(closing)].strip()
    position = 0
    while position < len(entries):
        if opening == OPEN_INDEX:
            ref = REFERENCE.match(entries, position)
            if not ref:
                raise ValueError("Invalid sitemap reference")
            position = ref.end()
            continue
        row = ROW.match(entries, position)
        if not row or re.search(r'[<>"\\]|&(?!(?:amp|apos|#x27);)', row[1]):
            raise ValueError("Invalid sitemap entry")
        position = row.end()
        languages = set()
        while opening == OPEN_LINKS and entries.startswith('<xhtml:', position):
            link = LINK.match(entries, position)
            if not link or link[1] in languages or re.search(r'[<>"\\]|&(?!(?:amp|apos|#x27);)', link[2]):
                raise ValueError("Invalid sitemap alternate")
            languages.add(link[1])
            position = link.end()
        end = END_ROW.match(entries, position)
        if not end:
            raise ValueError("Invalid sitemap fields")
        position = end.end()
    return ET.fromstring(text)


def parse_sitemap(xml):
    return page_dates(parse_document(xml), MAX_FLAT_ROWS, set())


def page_dates(root, limit, seen):
    if root.tag != NS + "urlset" or len(root) > limit:
        raise ValueError("Invalid sitemap urlset or row limit exceeded")
    result = {}
    for entry in root:
        if entry.tag != NS + "url" or len(entry.findall(NS + "loc")) != 1:
            raise ValueError("Invalid sitemap row")
        url = entry.findtext(NS + "loc", "").strip()
        key = canonical_key(url)
        if key in seen:
            raise ValueError("Duplicate URL")
        seen.add(key)
        for link in entry.findall("{http://www.w3.org/1999/xhtml}link"):
            canonical_key(link.attrib["href"])
        result[url] = entry.findtext(NS + "lastmod", "").strip()
    return validate(result)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def remaining(deadline):
    seconds = deadline - time.monotonic()
    if seconds <= 0:
        raise TimeoutError("Sitemap deadline exceeded")
    return seconds


def read_sitemap(limit, deadline):
    request = Request(SITEMAP, headers={"Accept-Encoding": "identity"})
    with build_opener(NoRedirect, HTTPSHandler(context=ssl.create_default_context())).open(request, timeout=remaining(deadline)) as response:
        if response.status != 200:
            raise ValueError("Bad sitemap status")
        if response.headers.get("Content-Encoding", "identity").strip().lower() != "identity":
            raise ValueError("Unexpected sitemap encoding")
        length = response.headers.get("Content-Length")
        if length is not None and int(length) > limit:
            raise ValueError("Sitemap byte limit exceeded")
        body = response.read(limit + 1)
        if len(body) > limit:
            raise ValueError("Sitemap byte limit exceeded")
        if length is not None and len(body) != int(length):
            raise ValueError("Incomplete sitemap response")
        return body


def snapshot_parts(root):
    if not 1 <= len(root) <= MAX_PARTS:
        raise ValueError("Invalid sitemap index size")
    version = root[0].findtext(NS + "loc", "").strip().partition("&v=")[2]
    if not re.fullmatch("[0-9a-f]{64}", version):
        raise ValueError("Invalid sitemap version")
    urls = []
    for number, item in enumerate(root, 1):
        expected = f"{SITEMAP}?part={number}&v={version}"
        if (item.tag != NS + "sitemap" or len(item) != 1
                or item.findtext(NS + "loc", "").strip() != expected):
            raise ValueError("Unexpected sitemap part")
        urls.append(expected)
    return version, urls


def read_snapshot(read, deadline):
    available = MAX_TOTAL_BYTES

    def document(url, cap):
        nonlocal available
        limit = min(cap, available)
        if limit <= 0:
            raise ValueError("Sitemap byte limit exceeded")
        remaining(deadline)
        raw = read(url)
        remaining(deadline)
        if isinstance(raw, str):
            raw = raw.encode()
        if len(raw) > limit:
            raise ValueError("Sitemap byte limit exceeded")
        available -= len(raw)
        if b"<!DOCTYPE" in raw:
            raise ValueError("Unexpected sitemap doctype")
        return raw, parse_document(raw.decode("utf-8"))

    index, root = document(SITEMAP, MAX_FLAT_BYTES)
    if root.tag != NS + "sitemapindex":
        return page_dates(root, MAX_FLAT_ROWS, set())
    if len(index) > MAX_PART_BYTES:
        raise ValueError("Sitemap index byte limit exceeded")
    version, parts = snapshot_parts(root)
    digest = hashlib.sha256()
    snapshot = {}
    seen = set()
    for url in parts:
        raw, part = document(url, MAX_PART_BYTES)
        digest.update(raw)
        batch = page_dates(part, min(MAX_PART_ROWS, MAX_TOTAL_ROWS - len(snapshot)), seen)
        del raw, part
        snapshot.update(batch)
    if digest.hexdigest() != version:
        raise ValueError("Sitemap snapshot version mismatch")
    return snapshot


def load_snapshot(read):
    """Validate a supplied snapshot. Never fall back to the scheduled transport."""
    return with_deadline(lambda deadline: read_snapshot(read, deadline))


def load_scheduled_snapshot():
    # Until the installed job and its budget are verified, init/check/run
    # may fetch the root only. parse_sitemap rejects indexes before sync.
    def load(deadline):
        data = read_sitemap(MAX_FLAT_BYTES, deadline)
        remaining(deadline)
        return parse_sitemap(data.decode("utf-8"))

    return with_deadline(load)


def with_deadline(load):
    # A socket timeout resets on every successful read. Bound the whole
    # standalone POSIX job's fetch phase even if data keeps trickling in.
    def expired(*_):
        raise TimeoutError("Sitemap deadline exceeded")

    deadline = time.monotonic() + SNAPSHOT_SECONDS
    previous = signal.signal(signal.SIGALRM, expired)
    try:
        signal.setitimer(signal.ITIMER_REAL, remaining(deadline))
        snapshot = load(deadline)
        remaining(deadline)
        return snapshot
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)


def save(path, snapshot):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as tmp:
        json.dump(snapshot, tmp, ensure_ascii=False)
    os.replace(tmp.name, path)


def notify(url, key):
    query = urlencode({"url": url, "key": key})
    with urlopen(f"{ENDPOINT}?{query}", timeout=20) as response:
        return response.status


def sync(path, current, mode, send, pause=time.sleep):
    validate(current)
    if mode == "init":
        if path.exists():
            raise FileExistsError("Already initialized")
        save(path, current)
        print(f"baseline={len(current)} sent=0")
        return

    saved = validate(json.loads(path.read_text()))
    removed = saved.keys() - current.keys()
    if len(removed) > max(10, len(saved) // 10):
        raise ValueError("Unexpected sitemap loss")
    pending = [url for url, stamp in current.items() if saved.get(url) != stamp]
    pending.extend(sorted(removed))
    print(f"urls={len(current)} pending={len(pending)}")
    if mode == "check":
        return
    if mode != "run":
        raise ValueError("Unknown mode")

    for index, url in enumerate(pending[:LIMIT]):
        if index:
            pause(2)
        status = send(url)
        print(f"HTTP {status} {url}")
        if status not in (200, 202):
            raise ValueError("Submission failed")
        if url in current:
            saved[url] = current[url]
        else:
            del saved[url]
        save(path, saved)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mode", choices=["init", "check", "run"])
    args = parser.parse_args()
    print(datetime.datetime.now(datetime.timezone.utc).isoformat(), args.mode)
    with (STATE / "lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        key = (STATE / "key").read_text().strip()
        if not re.fullmatch(r"[a-zA-Z0-9-]{8,128}", key):
            raise ValueError("Invalid key")
        current = load_scheduled_snapshot()
        sync(STATE / "snapshot.json", current, args.mode, lambda url: notify(url, key))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # HTTP exceptions may include the verification key in the request URL.
        print("IndexNow error:", type(exc).__name__, exc.code if isinstance(exc, HTTPError) else "",
              file=sys.stderr)
        sys.exit(1)
