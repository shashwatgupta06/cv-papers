# CV Papers

**Live app: https://shashwatgupta06.github.io/cv-papers/**

A searchable index of every computer vision, vision-language model (VLM) and vision-language-action (VLA)
paper on arXiv, with a personal reading library on top: save papers, file them into your own categories,
flag them (To read, Important, Implement, …) and keep notes. It is a static site on GitHub Pages, rebuilt
every day by GitHub Actions.

## What is in the index

- Every arXiv paper listed in **Computer Vision (cs.CV)** or **Image and Video Processing (eess.IV)**,
  primary or cross-listed, from 1992 to today.
- Vision, VLM and VLA papers that live only in **Robotics, Computation and Language, AI, Machine Learning,
  Multimedia or Graphics** — kept when the title, or at least two distinct terms in the abstract, are about
  images, video, vision-language or vision-language-action models.
- **Topics** (VLM, VLA, Detection, Segmentation, 3D, NeRF & Gaussians, Generation, Medical, Driving, …) are
  assigned by keyword rules on title and abstract (`scripts/build.py`). A paper can have several.
- **Venues** (CVPR 2025, NeurIPS 2024, …) are read from the authors' arXiv comments and journal reference;
  "submitted to" mentions are ignored.

## Features

- Instant search over titles, authors and arXiv ids across the whole index, with topic chips, year range,
  venue filter and sorting (newest, oldest, best match).
- Paper sheet with the abstract, links to the PDF, arXiv, HTML, alphaXiv, Hugging Face, Semantic Scholar and
  Google Scholar, and one-tap BibTeX.
- Library: categories (use `Parent / Child` names for sub-categories), coloured flags, free-text notes;
  search inside your notes; sort by saved, edited, paper date or title.
- Your data stays yours: the library is stored in the browser; optional sync to a **private gist** on your
  own GitHub account (token with `gist` scope only) keeps every device in step. Export / import JSON and
  export BibTeX.
- Installable as a home-screen web app; light and dark mode; works on phone and desktop.

## How it works

```
arXiv OAI-PMH ──► scripts/harvest.py ──► data/raw/*.jsonl ──► scripts/build.py ──► site/data/
 (daily, incremental)                    (kept as a release asset)              meta.json
                                                                                 idx/<year>.json   search rows
                                                                                 abs/<yyyy-mm>.json abstracts, on demand
```

- `harvest.py` pulls arXiv's metadata feed set by set; the first run is a full harvest, later runs fetch
  only records changed since the last one. It is resumable.
- `build.py` de-duplicates (cross-listed papers appear in several sets), filters, tags topics and venues,
  and writes compact per-year search shards plus per-month abstract shards, so the browser loads the
  newest year first and fetches an abstract only when a paper is opened.
- `.github/workflows/update.yml` runs both daily, keeps the raw metadata as the `data` release asset, and
  deploys `site/` to GitHub Pages.
- The front end is plain HTML, CSS and JavaScript (no framework): a virtualised list renders the
  hundreds of thousands of rows smoothly.

## Run locally

```bash
python3 scripts/harvest.py            # first run: full harvest, about an hour
python3 scripts/build.py
python3 -m http.server 8000 -d site   # open http://localhost:8000
```

Python 3.10+ with the standard library only. `scripts/render_icons.py` (Playwright + Pillow) regenerates
the app icons from `scripts/icon.svg`.

## Credits

Thank you to arXiv for use of its open access interoperability. Paper metadata is © the authors and
served under arXiv's metadata licence (CC0 for metadata).

## License

MIT
