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

- **Search** titles, authors and arXiv ids across the whole index, with topic chips, year range, venue filter,
  "hide papers I have opened" and sorting. Every list shows whether you have opened a paper (grey), are reading it
  (blue, with progress) or have read it (green).
- **Read inside the app.** Papers open from arXiv's HTML version (MathML equations, figures) or, when there is none,
  from the PDF via pdf.js with a selectable text layer.
- **Highlights** in five colours (Key idea, Got it, Definition, Confusing, Asked Claude), anchored to the text so
  they survive reloads and new paper versions; **notes** on each highlight (Markdown and LaTeX math) and a note per paper.
- **Ask Claude** about a passage, a figure (the model looks at the image) or the whole paper, with follow-ups; answers
  are saved on the passage. Runs on a small self-hosted service (`server/`) using the owner's Claude subscription.
- **Notebook**: every highlight, note and answer, searchable and exportable as Markdown; per-paper progress.
- **Resume**: the app reopens at the exact paragraph you were reading.
- **Library**: categories (`Parent / Child` names for sub-categories), coloured flags, a dashboard home page.
- Your data stays yours: everything lives in the browser, optionally synced to a **private gist** on your own GitHub
  account. Export / import JSON, BibTeX and Markdown.

- **Desk pets** walk along the header line: they sit, lie down, walk, run, swipe when poked, chase a thrown ball and
  sit with it. Pick pets in Settings. Sprites and behaviour sequences come from
  [vscode-pets](https://github.com/tonybaloney/vscode-pets) (MIT; artwork credits in that project's README).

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
  hundreds of thousands of rows smoothly; `site/reader.js` is the reader.
- `server/papers_ai` is a small FastAPI service: the reader posts a question with its context, the service
  runs `claude -p` and streams the answer into SQLite, and the reader polls for it. Sign-in is one password.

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
