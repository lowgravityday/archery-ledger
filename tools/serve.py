"""Local dev server that tells the browser not to cache, so edits show up on reload.

    python3 tools/serve.py [port]
"""
import functools
import http.server
import os
import sys


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8419
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    handler = functools.partial(NoCache, directory=root)
    http.server.ThreadingHTTPServer(('127.0.0.1', port), handler).serve_forever()
