# © 2026 Чиркин Дмитрий Николаевич | СТОУНХЕНДЖ КУБ-СЕТЬ СЕРВЕР ПК v1.7
import http.server, json, os, socket

PORT = 8080
WEB_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'main', 'assets'))
PHONE_STATE = {"connected": False, "last_sync": 0, "data": {}}

class KubHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=WEB_DIR, **kwargs)

    def end_headers(self):
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Embedder-Policy', 'require-corp')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(200)
        self.end_headers()

    def do_GET(self):
        if self.path == '/kub_sync':
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.end_headers()
            self.wfile.write(json.dumps(PHONE_STATE, ensure_ascii=False).encode('utf-8'))
        else:
            super().do_GET()

    def do_POST(self):
        if self.path == '/kub_sync':
            length = int(self.headers.get('Content-Length', 0))
            raw = self.rfile.read(length).decode('utf-8')
            try:
                PHONE_STATE["data"] = json.loads(raw)
                PHONE_STATE["connected"] = True
                PHONE_STATE["last_sync"] += 1
            except Exception:
                pass
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.end_headers()
            self.wfile.write(json.dumps({"ok": True, "sync": PHONE_STATE["last_sync"]}).encode('utf-8'))

if __name__ == '__main__':
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(('8.8.8.8', 80))
        ip = s.getsockname()[0]
    except Exception:
        ip = '127.0.0.1'
    finally:
        s.close()
    print("==========================================================")
    print(" © 2026 Чиркин Дмитрий Николаевич | КУБ-СЕТЬ СЕРВЕР ПК")
    print(f" 1. Откройте в браузере на ПК: http://localhost:{PORT}")
    print(f" 2. Введите в консоли телефона: СЕТЬ {ip}:{PORT}")
    print("==========================================================")
    http.server.ThreadingHTTPServer(('0.0.0.0', PORT), KubHandler).serve_forever()
