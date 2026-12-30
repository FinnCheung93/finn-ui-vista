"""Serve registered UI builds on loopback. The build already includes Vista."""
import argparse
import mimetypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

from prepare import ID, check_page, plain_file, registration

MIME = {'.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
        '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json'}
WEB_FILES = set(MIME) | {
    '.htm', '.png', '.jpeg', '.jpg', '.gif', '.webp', '.avif', '.ico',
    '.woff', '.woff2', '.ttf', '.otf', '.mp4', '.webm', '.mp3', '.wav', '.wasm'
}


def entry(root, key):
    if not ID.fullmatch(key):
        raise ValueError('无效的交付 ID。')
    folder = root / key
    _, record = registration(folder)
    check_page(folder, record['generator'])
    return f'/{key}/ui/'


def server_for(root, start, port=0):
    root = Path(root).resolve()
    first = entry(root, start)

    class Handler(BaseHTTPRequestHandler):
        error_message_format = '<!doctype html><meta name="vista-missing"><title>%(code)s</title>%(code)s'

        def do_GET(self):
            if self.headers.get('Host') != f'127.0.0.1:{self.server.server_port}':
                return self.send_error(403)
            try:
                url = urlsplit(self.path)
                if url.path == '/':
                    return self.redirect(first, url.query)
                key, _, name = unquote(url.path[1:], errors='strict').partition('/')
                if not ID.fullmatch(key):
                    return self.send_error(404)
                if name in ('', 'ui'):
                    return self.redirect(entry(root, key), url.query)
                folder = root / key
                raw, record = registration(folder)
                check_page(folder, record['generator'])
                if name == 'vista.json':
                    path = plain_file(folder, name)
                elif name.startswith('ui/'):
                    if name.endswith('/'):
                        name += 'index.html'
                    path = plain_file(folder, name)
                else:
                    return self.send_error(404)
                if not path or path.suffix.lower() not in WEB_FILES:
                    return self.send_error(404)
                body = raw if name == 'vista.json' else path.read_bytes()
            except (OSError, ValueError, RuntimeError):
                return self.send_error(404)

            self.send_response(200)
            mime = MIME.get(path.suffix.lower()) or mimetypes.guess_type(path.name)[0]
            self.send_header('Content-Type', mime or 'application/octet-stream')
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            self.send_header('X-Content-Type-Options', 'nosniff')
            self.send_header('Referrer-Policy', 'no-referrer')
            if name == 'ui/index.html':
                self.send_header('Content-Security-Policy',
                                 "frame-src https://prd.airdroid.com; object-src 'none'; base-uri 'none'")
            self.end_headers()
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionAbortedError, ConnectionResetError):
                pass

        def redirect(self, path, query):
            self.send_response(302)
            self.send_header('Location', path + ('?' + query if query else ''))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()

        def log_message(self, fmt, *args):
            pass

    return ThreadingHTTPServer(('127.0.0.1', port), Handler)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='只读预览已登记的 Vista 交付')
    parser.add_argument('root', type=Path, help='交付目录的上级目录')
    parser.add_argument('--open', required=True, help='默认打开的交付 ID')
    parser.add_argument('--port', type=int, default=4184)
    args = parser.parse_args()
    try:
        with server_for(args.root, args.open, args.port) as httpd:
            print(f'http://127.0.0.1:{httpd.server_port}/{args.open}/ui/', flush=True)
            httpd.serve_forever()
    except (ValueError, OSError, RuntimeError) as exc:
        parser.error(str(exc))
    except KeyboardInterrupt:
        pass
