"""Serve PDF Utils locally with explicit, single-story downloads."""
from functools import partial
from http.server import HTTPServer, SimpleHTTPRequestHandler
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from pdf_tools import download

WEB = Path(__file__).resolve().parents[1] / "Web-App"


class Workshop(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, ".mjs": "text/javascript"}

    def do_POST(self):
        origin = f"http://127.0.0.1:{self.server.server_port}"
        if (self.path != "/story" or self.headers.get("Origin") != origin
                or self.headers.get("Host") != origin[7:]
                or self.headers.get("Content-Type") != "application/json"):
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 4096:
                return self.send_error(400)
            query = json.loads(self.rfile.read(size))
            fmt = query["format"]
            if fmt not in ("epub", "pdf"):
                return self.send_error(400)
            with TemporaryDirectory() as folder:
                path = Path(folder) / ("story." + fmt)
                download(query["url"], fmt, path)
                data = path.read_bytes()
        except Exception:
            return self.send_error(502, "Story unavailable. Try the provider link.")
        self.send_response(200)
        self.send_header("Content-Type", "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)


if __name__ == "__main__":
    if not WEB.is_dir():
        raise SystemExit("Use the complete repository to serve the web app.")
    with HTTPServer(("127.0.0.1", 8765), partial(Workshop, directory=str(WEB))) as server:
        print("Open http://127.0.0.1:8765/   (Ctrl+C to stop)")
        server.serve_forever()
