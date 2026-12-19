# -*- coding: utf-8 -*-
"""
作品页本地后台（只在自己电脑上用，不要部署到线上）

用法：双击「本地后台.bat」，或命令行运行  python 本地后台.py
然后打开 http://127.0.0.1:8001/admin/

做的事：
  GET  /api/works   读取 assets/works-data.json
  GET/POST /api/nav 导航页链接（/admin/nav/），写 assets/nav-data.json + nav-data.js
  GET  /api/contact 读取 assets/contact-data.json（联系页设置：/admin/contact/）
  POST /api/contact 保存联系页内容；上传的图标存 assets/icons/，经历配图存 assets/contact/，
                    同时生成 assets/contact-data.js（只带用到的图标，联系页直接读它）
  POST /api/works   保存作品列表（最多 12 个），新上传的图片存到 assets/works/，
                    同时生成 assets/works-data.js（作品页直接读这个文件，双击打开也能用）
  其余路径          当作普通静态网站提供，所以 http://127.0.0.1:8001/works/ 就能看到效果

以后上 Cloudflare：把这两个接口换成 Worker + KV 实现，前台和后台页面不用改。
只用 Python 自带的库，不需要安装任何东西。
"""
import base64
import http.server
import json
import os
import re
import sys
import time
import webbrowser
from functools import partial

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_JSON = os.path.join(ROOT, "assets", "works-data.json")
DATA_JS = os.path.join(ROOT, "assets", "works-data.js")
IMG_DIR = os.path.join(ROOT, "assets", "works")
HOST, PORT = "127.0.0.1", 8001

# ---- 联系页 ----
C_JSON = os.path.join(ROOT, "assets", "contact-data.json")
C_JS = os.path.join(ROOT, "assets", "contact-data.js")
ICON_LIB = os.path.join(ROOT, "assets", "icons-lib.json")
ICON_DIR = os.path.join(ROOT, "assets", "icons")
CIMG_DIR = os.path.join(ROOT, "assets", "contact")
MAX_ICON_BYTES = 300 * 1024
MAX_ITEMS = 12
MAX_IMAGE_BYTES = 3 * 1024 * 1024          # 单张图片上限 3 MB（后台已先压成 webp，一般几百 KB）
LIMITS = {"title": 40, "sub": 80, "desc": 300, "link": 500, "kanji": 2, "year": 10}


def read_data():
    try:
        with open(DATA_JSON, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {"version": 1, "items": []}


def write_data(data):
    text = json.dumps(data, ensure_ascii=False, indent=2)
    tmp = DATA_JSON + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, DATA_JSON)
    tmp = DATA_JS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("/* 由本地后台自动生成，请在 /admin/ 里修改，不要手动编辑 */\nwindow.WORKS_DATA = " + text + ";\n")
    os.replace(tmp, DATA_JS)
    bump_version()


def bump_version():
    """改 works/index.html 里 works-data.js 的 ?v=，避免浏览器（包括 8000 端口的本地预览）用旧缓存"""
    page = os.path.join(ROOT, "works", "index.html")
    try:
        with open(page, encoding="utf-8") as f:
            html = f.read()
        new = re.sub(r"works-data\.js\?v=[^\"']*", "works-data.js?v=" + format(int(time.time()), "x"), html)
        if new != html:
            with open(page, "w", encoding="utf-8", newline="") as f:
                f.write(new)
    except OSError:
        pass


def clean_items(raw):
    if not isinstance(raw, list):
        raise ValueError("items 必须是列表")
    if len(raw) > MAX_ITEMS:
        raise ValueError("最多 %d 个作品" % MAX_ITEMS)
    os.makedirs(IMG_DIR, exist_ok=True)
    items, used_ids = [], set()
    for i, it in enumerate(raw):
        if not isinstance(it, dict):
            raise ValueError("第 %d 个作品格式不对" % (i + 1))
        title = str(it.get("title", "")).strip()
        if not title:
            raise ValueError("第 %d 个作品没有名称" % (i + 1))
        wid = re.sub(r"[^a-zA-Z0-9_-]", "", str(it.get("id", ""))) or "w%d" % int(time.time() * 1000 + i)
        while wid in used_ids:
            wid += "x"
        used_ids.add(wid)
        out = {"id": wid}
        for k, n in LIMITS.items():
            out[k] = str(it.get(k, "")).strip()[:n]
        if out["link"] and not re.match(r"^(https?://|/|\.\./|\./|#)", out["link"]):
            out["link"] = "https://" + out["link"]
        out["image"] = save_image(wid, str(it.get("image", "") or ""))
        # 背景/卡片图的位置（百分比，0–100），默认居中
        for k in ("fx", "fy"):
            try:
                out[k] = max(0, min(100, int(round(float(it.get(k, 50))))))
            except (TypeError, ValueError):
                out[k] = 50
        try:
            out["fz"] = max(100, min(250, int(round(float(it.get("fz", 115))))))
        except (TypeError, ValueError):
            out["fz"] = 115
        items.append(out)
    return items


def save_image(wid, value):
    """value 可以是空、已有路径（assets/works/xxx.webp），或新上传的 data:image/...;base64,..."""
    if not value:
        return ""
    if value.startswith("assets/works/"):
        name = os.path.basename(value)
        return "assets/works/" + name if os.path.isfile(os.path.join(IMG_DIR, name)) else ""
    m = re.match(r"^data:image/(webp|jpeg|png);base64,(.+)$", value, re.S)
    if not m:
        return ""
    blob = base64.b64decode(m.group(2))
    if len(blob) > MAX_IMAGE_BYTES:
        raise ValueError("图片太大（超过 3 MB）")
    ext = {"jpeg": "jpg"}.get(m.group(1), m.group(1))
    name = "%s-%s.%s" % (wid, format(int(time.time() * 1000), "x"), ext)
    with open(os.path.join(IMG_DIR, name), "wb") as f:
        f.write(blob)
    return "assets/works/" + name


def remove_orphans(items):
    keep = {os.path.basename(it["image"]) for it in items if it.get("image")}
    for name in os.listdir(IMG_DIR):
        if name not in keep and not name.startswith("."):
            try:
                os.remove(os.path.join(IMG_DIR, name))
            except OSError:
                pass


# ================= 联系页 =================
def _s(v, n):
    return str(v if v is not None else "").strip()[:n]


def _url(v):
    v = _s(v, 500)
    if v and not re.match(r"^(https?://|mailto:|/|\.\./|\./|#)", v):
        v = "https://" + v
    return v


def _lib():
    try:
        with open(ICON_LIB, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def _save_blob(value, folder, rel, prefix, kinds, limit):
    """value：空 / 已有的 rel 路径 / 新上传的 data:image/...;base64,..."""
    if not value:
        return ""
    if value.startswith(rel):
        name = os.path.basename(value)
        return rel + name if os.path.isfile(os.path.join(folder, name)) else ""
    m = re.match(r"^data:image/(%s);base64,(.+)$" % kinds, value, re.S)
    if not m:
        return ""
    blob = base64.b64decode(m.group(2))
    if len(blob) > limit:
        raise ValueError("图片太大（超过 %d KB）" % (limit // 1024))
    ext = {"jpeg": "jpg", "svg+xml": "svg"}.get(m.group(1), m.group(1))
    os.makedirs(folder, exist_ok=True)
    name = "%s-%s.%s" % (prefix, format(int(time.time() * 1000), "x"), ext)
    with open(os.path.join(folder, name), "wb") as f:
        f.write(blob)
    return rel + name


_seq = [0]


_IC_DATA = {}


def _clean_svg_body(body):
    """Iconify 图标的 SVG 内容：去掉脚本、事件属性、外部对象，只留图形"""
    body = str(body or "")[:20000]
    body = re.sub(r"(?is)<\s*(script|foreignObject|iframe|style)[^>]*>.*?<\s*/\s*\1\s*>", "", body)
    body = re.sub(r"(?is)<\s*(script|foreignObject|iframe|style)[^>]*/?>", "", body)
    body = re.sub(r"(?i)\son[a-z]+\s*=\s*(\"[^\"]*\"|'[^']*'|[^\s>]+)", "", body)
    body = re.sub(r"(?i)(href|xlink:href)\s*=\s*(\"\s*javascript:[^\"]*\"|'\s*javascript:[^']*')", "", body)
    return body


def _icon(v, lib):
    v = str(v or "").strip()
    if v.startswith(("si:", "lu:")):
        return v if v in lib else ""
    if v.startswith("ic:"):
        return v if v in _IC_DATA else ""
    _seq[0] += 1
    return _save_blob(v, ICON_DIR, "assets/icons/", "i%d" % _seq[0], "svg\\+xml|png|webp", MAX_ICON_BYTES)


def _items(raw, lib, n=40, keys=("name", "desc", "url", "icon")):
    out = []
    for it in (raw if isinstance(raw, list) else [])[:n]:
        if not isinstance(it, dict):
            continue
        o = {}
        for k in keys:
            if k == "url":
                o[k] = _url(it.get(k))
            elif k == "icon":
                o[k] = _icon(it.get(k), lib)
            else:
                o[k] = _s(it.get(k), 300 if k in ("body", "note") else 80)
        out.append(o)
    return out


def clean_contact(p):
    if not isinstance(p, dict):
        raise ValueError("格式不对")
    lib = _lib()
    _IC_DATA.clear()
    raw_ic = p.get("iconData") if isinstance(p.get("iconData"), dict) else {}
    for k, v in list(raw_ic.items())[:300]:
        if isinstance(k, str) and re.match(r"^ic:[a-z0-9-]+:[a-z0-9-]+$", k) and isinstance(v, dict) and v.get("body"):
            try:
                w, h = int(v.get("width") or 24), int(v.get("height") or 24)
            except (TypeError, ValueError):
                w, h = 24, 24
            _IC_DATA[k] = {"body": _clean_svg_body(v["body"]), "width": max(1, min(w, 4096)), "height": max(1, min(h, 4096))}
    pr = p.get("profile") or {}
    profile = {k: _s(pr.get(k), 400 if k == "intro" else 120) for k in
               ("name", "role", "intro", "motto", "mottoSecret", "mbti", "status", "email")}
    if profile["email"] and not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", profile["email"]):
        raise ValueError("邮箱格式不对")

    def _crop(c):
        c = c if isinstance(c, dict) else {}
        def n(v, lo, hi, d):
            try:
                v = float(v)
            except (TypeError, ValueError):
                return d
            return min(hi, max(lo, round(v, 2))) if v == v else d
        return {"z": n(c.get("z"), 1, 4, 1), "x": n(c.get("x"), 0, 100, 50), "y": n(c.get("y"), 0, 100, 50)}
    cu = str(pr.get("classUrl") or "").strip()
    profile["classUrl"] = cu[:200] if re.match(r"^https://[\w.-]+(:\d+)?(/[\w./-]*)?$", cu) else ""
    ce = pr.get("cardEdu")
    profile["cardEdu"] = ce if isinstance(ce, int) and not isinstance(ce, bool) and 0 <= ce < 12 else -1
    profile["bannerCrop"] = _crop(pr.get("bannerCrop"))
    edu = []
    for i, it in enumerate((p.get("education") or [])[:12]):
        if isinstance(it, dict):
            edu.append({"name": _s(it.get("name"), 60), "period": _s(it.get("period"), 40),
                        "note": _s(it.get("note"), 120),
                        "image": _save_blob(str(it.get("image") or ""), CIMG_DIR, "assets/contact/",
                                            "e%d" % i, "webp|jpeg|png", MAX_IMAGE_BYTES),
                        "crop": _crop(it.get("crop")),
                        "crest": _save_blob(str(it.get("crest") or ""), CIMG_DIR, "assets/contact/",
                                            "c%d" % i, "webp|png", MAX_IMAGE_BYTES)})
    tools = []
    for g in (p.get("tools") or [])[:12]:
        if isinstance(g, dict):
            tools.append({"group": _s(g.get("group"), 30), "items": _items(g.get("items"), lib)})
    out = {
        "version": 2,
        "updated": time.strftime("%Y-%m-%d %H:%M:%S"),
        "profile": profile,
        "hobbies": [_s(h, 120) for h in (p.get("hobbies") or [])[:30] if isinstance(h, str)],
        "education": edu,
        "tools": tools,
        "devices": _items(p.get("devices"), lib),
        "socials": _items(p.get("socials"), lib, keys=("name", "handle", "url", "icon")),
        "gossips": _items(p.get("gossips"), lib, 20, ("title", "body")),
        "history": _items(p.get("history"), lib, 60, ("date", "title", "body", "url")),
        "credits": _items(p.get("credits"), lib, 20, ("label", "value", "url")),
        "exams": [{"date": (str(x.get("date") or "").strip() if re.match(r"^\d{4}-\d{2}-\d{2}$", str(x.get("date") or "").strip()) else ""),
                   "start": (str(x.get("start") or "").strip() if re.match(r"^\d{2}:\d{2}$", str(x.get("start") or "").strip()) else ""),
                   "end": (str(x.get("end") or "").strip() if re.match(r"^\d{2}:\d{2}$", str(x.get("end") or "").strip()) else ""),
                   "name": _s(x.get("name"), 40)}
                  for x in (p.get("exams") or [])[:30] if isinstance(x, dict)],
    }
    # 只保留实际用到的 Iconify 图标
    used = set(re.findall(r'"icon": "(ic:[^"]+)"', json.dumps(out, ensure_ascii=False)))
    out["iconData"] = {k: v for k, v in _IC_DATA.items() if k in used}
    return out


def read_contact():
    try:
        with open(C_JSON, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {"version": 2}


def write_contact(data):
    text = json.dumps(data, ensure_ascii=False, indent=2)
    tmp = C_JSON + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(text)
    os.replace(tmp, C_JSON)
    # 前台只带用到的图标（整个图标库约 100KB，不让访客下载）
    lib, used = _lib(), {}
    icd = data.get("iconData") or {}
    def walk(o):
        if isinstance(o, dict):
            for k, v in o.items():
                if k == "icon" and isinstance(v, str) and v in lib:
                    used[v] = lib[v]
                elif k == "icon" and isinstance(v, str) and v in icd:
                    used[v] = {"v": icd[v]["body"], "w": icd[v]["width"], "h": icd[v]["height"]}
                elif k == "iconData":
                    continue
                else:
                    walk(v)
        elif isinstance(o, list):
            for v in o:
                walk(v)
    walk(data)
    pub = {k: v for k, v in data.items() if k != "iconData"}
    pub["icons"] = used
    tmp = C_JS + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write("/* 由本地后台自动生成，请在 /admin/contact/ 里修改，不要手动编辑 */\nwindow.CONTACT_DATA = "
                + json.dumps(pub, ensure_ascii=False, separators=(",", ":")) + ";\n")
    os.replace(tmp, C_JS)
    page = os.path.join(ROOT, "links", "index.html")
    try:
        with open(page, encoding="utf-8") as f:
            html = f.read()
        new = re.sub(r"contact-data\.js\?v=[^\"']*", "contact-data.js?v=" + format(int(time.time()), "x"), html)
        if new != html:
            with open(page, "w", encoding="utf-8", newline="") as f:
                f.write(new)
    except OSError:
        pass
    # 清理没人用的上传文件
    text_all = text
    for folder in (ICON_DIR, CIMG_DIR):
        if os.path.isdir(folder):
            for name in os.listdir(folder):
                if not name.startswith(".") and name not in text_all:
                    try:
                        os.remove(os.path.join(folder, name))
                    except OSError:
                        pass


# ---------- 导航页（/admin/nav/）：数据 assets/nav-data.json → assets/nav-data.js ----------
N_JSON = os.path.join(ROOT, "assets", "nav-data.json")
N_JS = os.path.join(ROOT, "assets", "nav-data.js")


def read_nav():
    try:
        with open(N_JSON, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {"version": 1, "groups": []}


def clean_nav(p):
    if not isinstance(p, dict):
        raise ValueError("格式不对")
    uid = _s(p.get("spotifyUid"), 64)
    if uid and not re.match(r"^[\w-]+$", uid):
        raise ValueError("Spotify uid 格式不对（只要 uid= 后面那串）")
    lb = _s(p.get("listenbrainz"), 40)
    if lb and not re.match(r"^[\w.-]+$", lb):
        raise ValueError("ListenBrainz 用户名只能有字母、数字、- _ .")
    since = str(p.get("since") or "").strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", since):
        since = ""
    groups, n = [], 0
    for g in (p.get("groups") or [])[:8]:
        if not isinstance(g, dict):
            continue
        items = []
        for it in (g.get("items") or [])[:20]:
            if not isinstance(it, dict):
                continue
            name = re.sub(r"\s+", "-", _s(it.get("name"), 24))
            if not name:
                continue
            n += 1
            if n > 40:
                raise ValueError("最多 40 个链接")
            items.append({"name": name, "desc": _s(it.get("desc"), 40), "url": _url(it.get("url")), "check": it.get("check") is not False})
        groups.append({"name": _s(g.get("name"), 16), "items": items})
    return {"version": 1, "updated": time.strftime("%Y-%m-%d %H:%M:%S"), "spotifyUid": uid, "listenbrainz": lb, "since": since, "groups": groups}


def write_nav(data):
    for path, text in ((N_JSON, json.dumps(data, ensure_ascii=False, indent=2)),
                       (N_JS, "/* 由本地后台自动生成，请在 /admin/nav/ 里修改，不要手动编辑 */\nwindow.NAV_DATA = "
                        + json.dumps({k: v for k, v in data.items() if k != "spotifyUid"}, ensure_ascii=False, separators=(",", ":")) + ";\n")):
        tmp = path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(tmp, path)


class Handler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        # 本地预览不缓存，改完刷新就能看到
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _json(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.split("?")[0] == "/api/works":
            return self._json(200, read_data())
        if self.path.split("?")[0] == "/api/contact":
            return self._json(200, read_contact())
        if self.path.split("?")[0] == "/api/nav":
            return self._json(200, read_nav())
        # 本地没有定时检测和听歌接口：返回空，页面会显示「待检测 / 还没连接」
        if self.path.split("?")[0] == "/api/status":
            return self._json(200, {})
        if self.path.split("?")[0] == "/api/nowplaying":
            return self._json(200, {"configured": False, "local": True})
        if self.path.split("?")[0] == "/api/session":
            return self._json(200, {"admin": True, "local": True})
        return super().do_GET()

    def do_POST(self):
        route = self.path.split("?")[0]
        # 本地后台只监听 127.0.0.1，不需要密码；线上（Workers）才校验 ADMIN_PASSWORD
        if route in ("/api/login", "/api/logout"):
            return self._json(200, {"ok": True, "local": True})
        if route not in ("/api/works", "/api/contact", "/api/nav"):
            return self._json(404, {"error": "not found"})
        # 只接受本机页面发来的请求
        origin = self.headers.get("Origin", "")
        if origin and not re.match(r"^http://(127\.0\.0\.1|localhost):%d$" % PORT, origin):
            return self._json(403, {"error": "只允许本机后台访问"})
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length > MAX_ITEMS * (MAX_IMAGE_BYTES * 4 // 3 + 4096):
                raise ValueError("提交内容太大")
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
            if route == "/api/nav":
                data = clean_nav(payload)
                write_nav(data)
                return self._json(200, data)
            if route == "/api/contact":
                data = clean_contact(payload)
                write_contact(data)
                return self._json(200, data)
            items = clean_items(payload.get("items"))
            data = {"version": 1, "updated": time.strftime("%Y-%m-%d %H:%M:%S"), "items": items}
            write_data(data)
            remove_orphans(items)
            return self._json(200, data)
        except ValueError as e:
            return self._json(400, {"error": str(e)})
        except Exception as e:  # noqa
            return self._json(500, {"error": "保存失败：%s" % e})

    def log_message(self, fmt, *args):
        if "/api/" in (args[0] if args else ""):
            sys.stderr.write("[后台] " + (fmt % args) + "\n")


def main():
    os.makedirs(IMG_DIR, exist_ok=True)
    handler = partial(Handler, directory=ROOT)
    server = http.server.ThreadingHTTPServer((HOST, PORT), handler)
    url = "http://%s:%d/admin/" % (HOST, PORT)
    print("作品后台：%s" % url)
    print("作品页预览：http://%s:%d/works/" % (HOST, PORT))
    print("联系页设置：http://%s:%d/admin/contact/" % (HOST, PORT))
    print("导航页设置：http://%s:%d/admin/nav/" % (HOST, PORT))
    print("关掉这个窗口就停止。")
    if "--no-browser" not in sys.argv:
        try:
            webbrowser.open(url)
        except Exception:
            pass
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
