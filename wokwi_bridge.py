from http.server import BaseHTTPRequestHandler, HTTPServer
import urllib.request


class RelayHandler(BaseHTTPRequestHandler):

  def do_GET(self):
    target = "https://fallguard-ai-wip7.onrender.com" + self.path
    req = urllib.request.urlopen(target, timeout=15)
    self.send_response(200)
    self.end_headers()
    self.wfile.write(req.read())


print("Bridge running on port 8080...")
HTTPServer(("0.0.0.0", 8080), RelayHandler).serve_forever()