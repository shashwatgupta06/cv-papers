#!/usr/bin/env python3
"""Build the site's data shards from data/raw/*.jsonl.

Output (under site/data/):
  meta.json            counts, topic names, months, build time
  idx/<year>.json      compact rows for search: [id, title, authors, yyyymmdd, topic bits, venue, primary cat]
  abs/<yyyy-mm>.json   {id: [abstract, all authors, comments, journal-ref, doi, categories]} loaded on demand
"""
import argparse
import datetime as dt
import glob
import json
import os
import re
import shutil

CORE = {"cs.CV", "eess.IV"}

# Papers outside cs.CV / eess.IV are kept only when they are clearly about vision, vision-language or
# vision-language-action models: a vision word in the title, or a strong vision term in the abstract.
VISION_TITLE = re.compile(
    r"\b(?:images?|video|visual|(?<!a )vision|camera|pixels?|3d|point clouds?|scene|visuomotor|multimodal|multi-modal|"
    r"vlms?|vlas?|lvlms?|mllms?|vqa|lidar|ocr|photo\w*|object detection|image segmentation|semantic segmentation)\b",
    re.I,
)
VISION_STRONG = re.compile(
    r"vision[- ]language|visual[- ]language|\bvlms?\b|\bvlas?\b|\blvlms?\b|\bmllms?\b|multimodal large language|"
    r"multi-modal large language|large multimodal model|visual question answering|\bvqa\b|visuomotor|"
    r"text-to-image|text-to-video|image generation|video generation|object detection|semantic segmentation|"
    r"point clouds?|optical flow|\bnerf\b|gaussian splatting|visual (?:reasoning|grounding|perception|navigation|servoing|odometry)|"
    r"video understanding|image captioning|egocentric video|robot (?:vision|perception)",
    re.I,
)


# Topic tags: (name, pattern). A paper gets a tag if the pattern hits the title,
# or hits the abstract at least twice.
TOPICS = [
    ("VLM", r"vision[- ]language model|visual[- ]language model|\bvlms?\b|\blvlms?\b|\bmllms?\b|multimodal large language|multi-modal large language|large multimodal model|\blmms?\b|large vision[- ]language|visual instruction tuning"),
    ("VLA", r"vision[- ]language[- ]action|\bvlas?\b|robot(?:ic)? foundation model|generalist robot polic|embodied (?:agent|ai|foundation)"),
    ("Vision-language", r"vision[- ]language|image[- ]text|text[- ]image|\bclip\b|visual grounding|referring expression|open[- ]vocabulary|zero[- ]shot"),
    ("VQA & reasoning", r"visual question answering|\bvqa\b|visual reasoning|multimodal reasoning|chain[- ]of[- ]thought"),
    ("Captioning", r"caption"),
    ("Detection", r"object detection|detector|\bdetr\b|\byolo|bounding box"),
    ("Segmentation", r"segmentation|segment anything|\bsam\b|panoptic|instance mask"),
    ("Tracking", r"tracking|tracker"),
    ("Pose & body", r"pose estimation|human pose|keypoint|human mesh|\bsmpl"),
    ("Face", r"\bface|facial"),
    ("Video", r"\bvideos?\b|temporal action|action recognition|spatio-?temporal"),
    ("3D", r"\b3d\b|point cloud|depth estimation|stereo|multi-view|\bmesh|lidar|reconstruction"),
    ("NeRF & Gaussians", r"\bnerf|neural radiance|gaussian splatting|\b3dgs\b|novel view synthesis"),
    ("Generation", r"diffusion|\bgans?\b|generative adversarial|text-to-image|image generation|video generation|image synthesis|autoregressive image"),
    ("Editing", r"image editing|video editing|inpainting|style transfer"),
    ("Restoration", r"super-resolution|super resolution|denois|deblur|dehaz|deraining|restoration|low-light|compression artifact"),
    ("Self-supervised", r"self-supervised|contrastive learning|masked image modeling|representation learning|\bmae\b|\bdino"),
    ("Backbones", r"vision transformer|\bvit\b|convolutional neural network|backbone|architecture"),
    ("Efficient", r"quantiz|pruning|distillation|efficient|lightweight|token (?:pruning|merging|reduction)|on-device|real-time"),
    ("Robustness & safety", r"adversarial|robustness|out-of-distribution|\bood\b|hallucinat|jailbreak|backdoor|deepfake|forgery"),
    ("Domain adaptation", r"domain adaptation|domain generalization|test-time adaptation|continual learning|few-shot"),
    ("Retrieval", r"retrieval|re-identification|\breid\b|image search|hashing"),
    ("OCR & documents", r"\bocr\b|text recognition|scene text|document|chart understanding|handwrit"),
    ("Medical", r"medical|clinical|radiolog|patholog|\bmri\b|\bct\b|x-ray|ultrasound|lesion|tumou?r|retina|histolog"),
    ("Remote sensing", r"remote sensing|satellite|aerial|hyperspectral|\bsar\b|earth observation"),
    ("Driving", r"autonomous driving|self-driving|driving scene|bird'?s-eye|\bbev\b|trajectory prediction|motion forecasting"),
    ("Robotics", r"robot|manipulation|grasp|navigation|embodied|locomotion|policy learning"),
    ("Explainability", r"explainab|interpretab|saliency|attribution|probing|mechanistic"),
    ("Benchmarks & data", r"\bbenchmark\b|\bdataset\b"),
]
TOPIC_RE = [(n, re.compile(p, re.I)) for n, p in TOPICS]

VENUES = r"CVPR|ICCV|ECCV|NeurIPS|NIPS|ICLR|ICML|AAAI|IJCAI|WACV|BMVC|ACCV|3DV|TPAMI|T-PAMI|IJCV|IEEE TIP|ACM MM|ACMMM|ACM Multimedia|MICCAI|ISBI|CoRL|RSS|ICRA|IROS|RA-L|ACL|EMNLP|NAACL|COLM|SIGGRAPH Asia|SIGGRAPH|TMLR|ICIP|ICASSP|KDD|ICME|ICPR|MIDL"
# Acronyms are matched case-sensitively so words like "tip" or "rss feed" do not count.
VENUE_RE = re.compile(rf"(?<![\w/.-])({VENUES})(?!\w)(?:[\s,\-]*((?:19|20)\d\d)(?!\d)|\s?['’](\d\d)(?!\d))?")
CANON = {"NIPS": "NeurIPS", "T-PAMI": "TPAMI", "ACMMM": "ACM MM", "ACM Multimedia": "ACM MM", "IEEE TIP": "TIP"}
NOT_ACCEPTED = ("submitted", "under review", "review at", "submission", "rejected", "preprint for")


def venue_of(comments, journal):
    for src in (journal, comments):
        if not src:
            continue
        for m in VENUE_RE.finditer(src):
            around = src[max(0, m.start() - 30):m.end() + 25].lower()
            if any(w in around for w in NOT_ACCEPTED):
                continue
            name = CANON.get(m.group(1), m.group(1))
            yr = m.group(2) or ("20" + m.group(3) if m.group(3) else "")
            tail = src[m.end():m.end() + 40].lower()
            ws = " Workshop" if "workshop" in tail or "workshop" in src[max(0, m.start() - 20):m.start()].lower() else ""
            return f"{name} {yr}".strip() + ws
    return ""


def month_of(pid, created):
    m = re.match(r"^(\d\d)(\d\d)\.\d+", pid)
    if m:
        return f"20{m.group(1)}-{m.group(2)}"
    m = re.match(r"^[a-z\-]+(?:\.[A-Z]{2})?/(\d\d)(\d\d)\d+", pid)
    if m:
        yy = int(m.group(1))
        return f"{1900 + yy if yy > 90 else 2000 + yy}-{m.group(2)}"
    return created[:7]


def topics_of(title, abstract):
    bits = 0
    for i, (_, rx) in enumerate(TOPIC_RE):
        if rx.search(title) or len(rx.findall(abstract)) >= 2:
            bits |= 1 << i
    return bits


def short_authors(a):
    return ", ".join(a[:5]) + (f" +{len(a) - 5}" if len(a) > 5 else "")


def load(raw_dir):
    papers = {}
    for path in sorted(glob.glob(os.path.join(raw_dir, "*.jsonl"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                try:
                    r = json.loads(line)
                except json.JSONDecodeError:
                    continue  # partially written last line of an interrupted harvest
                old = papers.get(r["id"])
                if old is None or (r.get("updated") or r["created"]) >= (old.get("updated") or old["created"]):
                    papers[r["id"]] = r
    return papers


def keep(r):
    if CORE & set(r["cats"]):
        return True
    return bool(VISION_TITLE.search(r["title"]) or VISION_STRONG.search(r["abstract"]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", default="data/raw")
    ap.add_argument("--out", default="site/data")
    ap.add_argument("--compact", action="store_true",
                    help="rewrite data/raw as one de-duplicated papers.jsonl holding only kept papers")
    a = ap.parse_args()

    papers = load(a.raw)
    kept = [r for r in papers.values() if keep(r)]
    print(f"{len(papers)} raw, {len(kept)} kept")
    if a.compact:
        tmp_path = os.path.join(a.raw, "papers.jsonl.tmp")
        with open(tmp_path, "w", encoding="utf-8") as f:
            for r in sorted(kept, key=lambda r: r["id"]):
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        for p in glob.glob(os.path.join(a.raw, "*.jsonl")):
            os.remove(p)
        os.replace(tmp_path, os.path.join(a.raw, "papers.jsonl"))

    by_year, by_month = {}, {}
    topic_counts = [0] * len(TOPICS)
    for r in kept:
        month = month_of(r["id"], r.get("created", ""))
        day = (r.get("created") or month + "-01")
        if day[:7] != month:  # 'created' is sometimes a later version's date
            day = month + "-01"
        ymd = int(day.replace("-", "")[:8])
        bits = topics_of(r["title"], r["abstract"])
        for i in range(len(TOPICS)):
            if bits >> i & 1:
                topic_counts[i] += 1
        venue = venue_of(r.get("comments", ""), r.get("journal", ""))
        by_year.setdefault(month[:4], []).append(
            [r["id"], r["title"], short_authors(r["authors"]), ymd, bits, venue, r["cats"][0] if r["cats"] else ""])
        by_month.setdefault(month, {})[r["id"]] = [
            r["abstract"], r["authors"], r.get("comments", ""), r.get("journal", ""), r.get("doi", ""), r["cats"]]

    tmp = a.out + ".tmp"
    shutil.rmtree(tmp, ignore_errors=True)
    os.makedirs(os.path.join(tmp, "idx"))
    os.makedirs(os.path.join(tmp, "abs"))
    years = {}
    for y, rows in by_year.items():
        rows.sort(key=lambda x: (x[3], x[0]), reverse=True)
        with open(os.path.join(tmp, "idx", f"{y}.json"), "w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False, separators=(",", ":"))
        years[y] = len(rows)
    for m, d in by_month.items():
        with open(os.path.join(tmp, "abs", f"{m}.json"), "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    meta = {
        "built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),
        "total": len(kept),
        "years": dict(sorted(years.items(), reverse=True)),
        "topics": [{"name": n, "count": c} for (n, _), c in zip(TOPICS, topic_counts)],
    }
    with open(os.path.join(tmp, "meta.json"), "w") as f:
        json.dump(meta, f, indent=1)
    shutil.rmtree(a.out, ignore_errors=True)
    os.replace(tmp, a.out)
    print(json.dumps({k: meta[k] for k in ("total", "years")}))


if __name__ == "__main__":
    main()
