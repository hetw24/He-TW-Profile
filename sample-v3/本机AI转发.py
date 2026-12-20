# -*- coding: utf-8 -*-
"""
本机 AI 转发（只在自己电脑上用）

博客后台的「本机接口」是让浏览器直接请求你电脑上的模型接口（默认 http://127.0.0.1:7863/v1）。
如果那个接口不允许网页跨域访问，浏览器会拦下来。这时运行本脚本：
它在 http://127.0.0.1:7864 收请求，原样转发给 7863，并加上浏览器需要的跨域许可。
然后把后台里的接口地址改成 http://127.0.0.1:7864/v1 即可。

用法：双击「本机AI转发.bat」，或  python 本机AI转发.py [目标端口] [监听端口]
只监听 127.0.0.1，只允许下面 ALLOW 里的网站调用。只用 Python 自带的库。
"""
import http.server
import sys
import urllib.error
import urllib.request

TARGET = "http://127.0.0.1:%s" % (sys.argv[1] if len(sys.argv) > 1 else "7863")
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 7864
# 允许调用的网页（你的网站 + 本地后台）；要加别的域名就往这里加
ALLOW = {"https://0d000721.loc.cc", "http://127.0.0.1:8001", "http://localhost:8001", "http://127.0.0.1:8787"}
NO_PROXY = urllib.request.build_opener(urllib.request.ProxyHandler({}))


class H(http.server.BaseHTTPRequestHandler):
    def _cors(self):
        o = self.headers.get("Origin", "")
        if o in ALLOW:
            self.send_header("Access-Control-Allow-Origin", o)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Private-Network", "true")
            self.send_header("Access-Control-Max-Age", "600")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def _forward(self, method):
        o = self.headers.get("Origin", "")
        if o and o not in ALLOW:
            self.send_response(403)
            self.end_headers()
            return
        body = self.rfile.read(int(self.headers.get("Content-Length", "0") or 0)) if method == "POST" else None
        h = {k: v for k, v in self.headers.items() if k.lower() in ("authorization", "content-type", "accept")}
        req = urllib.request.Request(TARGET + self.path, data=body, headers=h, method=method)
        try:
            r = NO_PROXY.open(req, timeout=180)
            code, data, ctype = r.status, r.read(), r.headers.get("Content-Type", "application/json")
        except urllib.error.HTTPError as e:
            code, data, ctype = e.code, e.read(), e.headers.get("Content-Type", "text/plain")
        except Exception as e:  # noqa
            code, data, ctype = 502, ("连不上 %s：%s" % (TARGET, e)).encode("utf-8"), "text/plain; charset=utf-8"
        self.send_response(code)
        self._cors()
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self._forward("GET")

    def do_POST(self):
        self._forward("POST")

    def log_message(self, fmt, *args):
        sys.stderr.write("[转发] " + (fmt % args) + "\n")


if __name__ == "__main__":
    print("本机 AI 转发：http://127.0.0.1:%d/v1  →  %s/v1" % (PORT, TARGET))
    print("博客后台里把接口地址改成 http://127.0.0.1:%d/v1 。关掉这个窗口就停止。" % PORT)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
