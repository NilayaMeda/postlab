import argparse
import json
import os
import struct
import subprocess
from threading import BoundedSemaphore

from analytics import extract_metrics
from linkedin_import import extract_posts

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
OCR_SLOTS = BoundedSemaphore(2)
IMPORT_SLOTS = BoundedSemaphore(2)
ROUTES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/styles.css": ("styles.css", "text/css; charset=utf-8"),
    "/app.js": ("app.js", "text/javascript; charset=utf-8"),
    "/media.mjs": ("media.mjs", "text/javascript; charset=utf-8"),
    "/model.mjs": ("model.mjs", "text/javascript; charset=utf-8"),
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.serve(send_body=True)

    def do_HEAD(self):
        self.serve(send_body=False)

    def do_POST(self):
        path = urlsplit(self.path)
        if path.path == "/api/linkedin-import":
            self.import_linkedin(path.query)
            return
        if self.path != "/api/analytics":
            self.send_error(404)
            return
        length_header = self.headers.get("Content-Length", "")
        length = int(length_header) if length_header.isascii() and length_header.isdecimal() and len(length_header) < 10 else 0
        if self.headers.get_content_type() != "image/png" or not 24 <= length <= 12 * 1024 ** 2:
            self.send_error(400, "Expected a PNG screenshot under 12 MB.")
            return
        self.connection.settimeout(15)
        try:
            data = self.rfile.read(length)
        except TimeoutError:
            self.send_error(408)
            return
        if len(data) != length or data[:16] != b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR":
            self.send_error(400, "Invalid PNG.")
            return
        width, height = struct.unpack(">II", data[16:24])
        if not (0 < width <= 2200 and 0 < height <= 2200):
            self.send_error(400, "Screenshot dimensions are too large.")
            return
        if not OCR_SLOTS.acquire(blocking=False):
            self.send_error(503, "Screenshot reader busy.")
            return
        try:
            result = subprocess.run(
                ["tesseract", "stdin", "stdout", "-l", "eng", "--psm", "6"],
                input=data, capture_output=True, timeout=20, check=True,
                env={**os.environ, "OMP_THREAD_LIMIT": "1"},
            )
        except (OSError, subprocess.SubprocessError):
            self.send_error(422, "Screenshot could not be read.")
            return
        finally:
            OCR_SLOTS.release()
        extracted = result.stdout.decode("utf-8", errors="replace")
        self.send_json(200, {"metrics": extract_metrics(extracted), "text": extracted})

    def import_linkedin(self, extension):
        if extension not in {"zip", "csv", "xlsx"}:
            self.send_error(400, "Choose a ZIP, CSV or XLSX export.")
            return
        raw_length = self.headers.get("Content-Length", "")
        length = int(raw_length) if raw_length.isascii() and raw_length.isdecimal() and len(raw_length) < 10 else 0
        if not 0 < length <= 30 * 1024**2:
            self.send_error(400, "Choose an export under 30 MB.")
            return
        if not IMPORT_SLOTS.acquire(blocking=False):
            self.send_error(503, "Import service busy.")
            return
        self.connection.settimeout(20)
        try:
            data = self.rfile.read(length)
            if len(data) != length:
                self.send_error(400, "Incomplete upload.")
                return
            posts = extract_posts(data, extension)
            # Enforce the output cap before serializing any user-supplied text.
            if len(posts) > 1000:
                raise ValueError("This file contains over 1,000 posts. Export a shorter date range.")
            self.send_json(200, {"posts": posts})
        except TimeoutError:
            self.send_error(408)
        except ValueError as error:
            self.send_json(422, {"error": str(error)})
        finally:
            IMPORT_SLOTS.release()

    def send_json(self, status, data):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def serve(self, send_body):
        asset = ROUTES.get(urlsplit(self.path).path)
        if asset is None:
            self.send_error(404)
            return
        filename, content_type = asset
        body = (ROOT / filename).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if send_body:
            self.wfile.write(body)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run the PostLab web server.")
    parser.add_argument("--host", default="0.0.0.0", help="Interface to bind (default: all interfaces).")
    parser.add_argument("--port", type=int, default=3000, help="Port to listen on (default: 3000).")
    args = parser.parse_args()
    with ThreadingHTTPServer((args.host, args.port), Handler) as server:
        print(f"PostLab is running at http://localhost:{server.server_port}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
