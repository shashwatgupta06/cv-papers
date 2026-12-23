import argparse
import logging
from pathlib import Path

import uvicorn

from .app import create_app

ap = argparse.ArgumentParser(prog="papers_ai")
ap.add_argument("--config", default="config.json")
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--port", type=int, default=8790)
a = ap.parse_args()
logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
uvicorn.run(create_app(Path(a.config).resolve()), host=a.host, port=a.port, log_level="info", proxy_headers=True)
