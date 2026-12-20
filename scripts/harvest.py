#!/usr/bin/env python3
"""Harvest arXiv metadata over OAI-PMH into data/raw/<set>.jsonl.

Full harvest on first run; afterwards only records changed since the last
harvest date (stored in data/raw/state.json). Resumable: the resumption token is
saved after every page, so an interrupted harvest continues where it stopped.

Usage: python scripts/harvest.py [--sets cs:cs:CV ...] [--data data/raw]
"""
import argparse
import datetime as dt
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

ENDPOINT = "https://oaipmh.arxiv.org/oai"
UA = "cv-papers-index/1.0 (+https://github.com/shashwatgupta06/cv-papers)"
NS = {
    "oai": "http://www.openarchives.org/OAI/2.0/",
    "ax": "http://arxiv.org/OAI/arXiv/",
}

# Sets harvested. Core vision sets are kept whole; the others keep only records
# that look visual / multimodal / embodied (final topic filtering is in build.py).
CORE_SETS = ["cs:cs:CV", "eess:eess:IV"]
FILTERED_SETS = ["cs:cs:RO", "cs:cs:CL", "cs:cs:AI", "cs:cs:LG", "cs:cs:MM", "cs:cs:GR"]

LOOSE = re.compile(
    r"vision|visual|image|video|multimodal|multi-modal|pixel|camera|3d|point cloud|"
    r"scene|\bvla\b|\bvlm|embodied|manipulat|percept|depth|segment|detect|ocr|diffusion",
    re.I,
)


def fetch(params, tries=8):
    url = ENDPOINT + "?" + urllib.parse.urlencode(params)
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            wait = int(e.headers.get("Retry-After") or 30) if e.code == 503 else 20 * (attempt + 1)
            print(f"  HTTP {e.code}, waiting {wait}s", file=sys.stderr, flush=True)
            time.sleep(wait)
        except Exception as e:  # network hiccup
            print(f"  {type(e).__name__}: {e}, retrying", file=sys.stderr, flush=True)
            time.sleep(20 * (attempt + 1))
    raise SystemExit(f"giving up on {url}")


def text(el, tag):
    t = el.find(f"ax:{tag}", NS)
    return " ".join(t.text.split()) if t is not None and t.text else ""


def parse(xml_bytes):
    root = ET.fromstring(xml_bytes)
    err = root.find("oai:error", NS)
    if err is not None:
        if err.get("code") == "noRecordsMatch":
            return [], None
        raise SystemExit(f"OAI error: {err.get('code')} {err.text}")
    recs = []
    lr = root.find("oai:ListRecords", NS)
    for rec in lr.findall("oai:record", NS):
        hdr = rec.find("oai:header", NS)
        if hdr.get("status") == "deleted":
            continue
        md = rec.find("oai:metadata/ax:arXiv", NS)
        if md is None:
            continue
        authors = []
        for a in md.findall("ax:authors/ax:author", NS):
            kn, fn = text(a, "keyname"), text(a, "forenames")
            authors.append(f"{fn} {kn}".strip())
        recs.append({
            "id": text(md, "id"),
            "title": text(md, "title"),
            "authors": authors,
            "cats": text(md, "categories").split(),
            "created": text(md, "created"),
            "updated": text(md, "updated"),
            "comments": text(md, "comments"),
            "journal": text(md, "journal-ref"),
            "doi": text(md, "doi"),
            "abstract": text(md, "abstract"),
        })
    tok = lr.find("oai:resumptionToken", NS)
    token = tok.text.strip() if tok is not None and tok.text and tok.text.strip() else None
    return recs, token


def harvest_set(spec, data_dir, state):
    s = state.setdefault(spec, {})
    out_path = os.path.join(data_dir, spec.replace(":", "_") + ".jsonl")
    start_day = dt.date.today().isoformat()
    if s.get("token"):
        params = {"verb": "ListRecords", "resumptionToken": s["token"]}
        print(f"[{spec}] resuming", flush=True)
    else:
        params = {"verb": "ListRecords", "metadataPrefix": "arXiv", "set": spec}
        if s.get("last"):
            params["from"] = s["last"]
        s["started"] = start_day
        print(f"[{spec}] from {s.get('last', 'the beginning')}", flush=True)
    keep_all = spec in CORE_SETS
    n_seen = n_kept = 0
    with open(out_path, "a", encoding="utf-8") as out:
        while True:
            recs, token = parse(fetch(params))
            for r in recs:
                n_seen += 1
                if keep_all or LOOSE.search(r["title"] + " " + r["abstract"]):
                    out.write(json.dumps(r, ensure_ascii=False) + "\n")
                    n_kept += 1
            out.flush()
            s["token"] = token
            save_state(data_dir, state)
            print(f"[{spec}] seen {n_seen} kept {n_kept}", flush=True)
            if not token:
                break
            params = {"verb": "ListRecords", "resumptionToken": token}
            time.sleep(3)  # be polite
    # Overlap by a day so nothing between runs is missed; duplicates are merged in build.py.
    s["last"] = (dt.date.fromisoformat(s.get("started", start_day)) - dt.timedelta(days=1)).isoformat()
    s.pop("token", None)
    save_state(data_dir, state)


def save_state(data_dir, state):
    p = os.path.join(data_dir, "state.json")
    with open(p + ".tmp", "w") as f:
        json.dump(state, f, indent=1)
    os.replace(p + ".tmp", p)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sets", nargs="*", default=CORE_SETS + FILTERED_SETS)
    ap.add_argument("--data", default="data/raw")
    a = ap.parse_args()
    os.makedirs(a.data, exist_ok=True)
    sp = os.path.join(a.data, "state.json")
    state = json.load(open(sp)) if os.path.exists(sp) else {}
    for spec in a.sets:
        harvest_set(spec, a.data, state)


if __name__ == "__main__":
    main()
