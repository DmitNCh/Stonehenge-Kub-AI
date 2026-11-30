#!/usr/bin/env python3
# © 2026 Чиркин Дмитрий Николаевич. Все права защищены.
import http.server
import socketserver
import webbrowser
import os

PORT = 8765
WEB_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "www")
os.chdir(WEB_DIR)

class CoopCoepHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("127.0.0.1", PORT), CoopCoepHandler) as httpd:
    url = f"http://127.0.0.1:{PORT}/index.html"
    print(f"СТОУНХЕНДЖ — КУБ-ИИ запущен на ПК: {url}")
    webbrowser.open(url)
    httpd.serve_forever()
