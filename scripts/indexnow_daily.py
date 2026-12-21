#!/usr/bin/env python3
"""Compare the public sitemap every ten minutes. Install outside the app checkout."""
import argparse
import datetime
import fcntl
import json
import os
from pathlib import Path
import re
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import urlopen
import xml.etree.ElementTree as ET

SITE = "https://metravel.by/"
ENDPOINT = "https://api.indexnow.org/indexnow"
LIMIT = 10
STATE = Path.home() / ".metravel-indexnow"


def validate(snapshot):
    if not isinstance(snapshot, dict) or not snapshot:
        raise ValueError("Empty or invalid snapshot")
    for url, stamp in snapshot.items():
        if not url.startswith(SITE) or "#" in url or not isinstance(stamp, str):
            raise ValueError("Invalid sitemap entry")
        if stamp:
            datetime.datetime.fromisoformat(stamp.replace("Z", "+00:00"))
    return snapshot


def parse_sitemap(xml):
    root = ET.fromstring(xml)
    ns = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    if root.tag != ns + "urlset":
        raise ValueError("Expected sitemap urlset")
    result = {}
    for entry in root.findall(ns + "url"):
        url = entry.findtext(ns + "loc", "").strip()
        if url in result:
            raise ValueError("Duplicate URL")
        result[url] = entry.findtext(ns + "lastmod", "").strip()
    return validate(result)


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
        with urlopen(SITE + "sitemap.xml", timeout=30) as response:
            if response.status != 200:
                raise ValueError("Bad sitemap status")
            current = parse_sitemap(response.read())
        sync(STATE / "snapshot.json", current, args.mode, lambda url: notify(url, key))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        # HTTP exceptions may include the verification key in the request URL.
        print("IndexNow error:", type(exc).__name__, exc.code if isinstance(exc, HTTPError) else "",
              file=sys.stderr)
        sys.exit(1)
