# -*- coding: utf-8 -*-
"""
作品页本地后台（只在自己电脑上用，不要部署到线上）

用法：双击「本地后台.bat」，或命令行运行  python 本地后台.py
然后打开 http://127.0.0.1:8001/admin/

做的事：
  GET  /api/works   读取 assets/works-data.json
  GET/POST /api/nav 导航页链接（/admin/nav/），写 assets/nav-data.json + nav-data.js
  /api/blog/*       博客（/admin/blog/）：读写 ../content/posts/，发布后自动运行 node scripts/build-blog.mjs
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


# ---- 博客（/admin/blog/）：本地直接读写仓库里的 content/posts/，草稿放 .blog-drafts/（.gitignore 里排除）----
HOME = os.path.dirname(ROOT)
POSTS = os.path.join(HOME, "content", "posts")
DRAFTS = os.path.join(HOME, ".blog-drafts")
FILE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}-[a-z0-9][a-z0-9-]{0,80}\.md$")
IMG_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{0,80}\.(webp|png|jpe?g|gif|svg)$", re.I)


def _front(text):
    m = re.match(r"^---\r?\n([\s\S]*?)\r?\n---", text)
    meta = {}
    if m:
        for line in m.group(1).splitlines():
            k = re.match(r"^([A-Za-z_]+)\s*:\s*(.*)$", line)
            if k:
                v = k.group(2).strip()
                if v.startswith('"') and v.endswith('"'):
                    try:
                        v = json.loads(v)
                    except Exception:
                        v = v[1:-1]
                meta[k.group(1).lower()] = v
    return meta


def blog_build():
    import shutil
    import subprocess
    node = shutil.which("node")
    if not node:
        return "没找到 Node.js：文章已保存，但页面要等部署时才生成（或安装 Node.js 后运行 node scripts/build-blog.mjs）"
    r = subprocess.run([node, os.path.join(HOME, "scripts", "build-blog.mjs")], capture_output=True, text=True, cwd=HOME)
    return "" if r.returncode == 0 else ("生成页面失败：" + (r.stderr or r.stdout)[-300:])


def blog_git(msg, paths):
    """发布后自动 git commit + push（用你电脑上 git 已有的登录，不需要 Token）。只提交 content/posts 里改动的文件。"""
    import shutil
    import subprocess
    git = shutil.which("git")
    if not git or not os.path.isdir(os.path.join(HOME, ".git")):
        return "（这个文件夹不是 git 仓库，没有自动推送）"
    run = lambda *a: subprocess.run([git, *a], capture_output=True, text=True, cwd=HOME, timeout=120)
    rel = [os.path.relpath(p, HOME).replace("\\", "/") for p in paths]
    run("add", "-A", "--", *rel)
    c = run("commit", "-m", msg, "--", *rel)
    if c.returncode != 0 and "nothing" not in (c.stdout + c.stderr):
        return "（git commit 失败：%s）" % (c.stderr or c.stdout).strip()[-200:]
    p = run("push")
    if p.returncode != 0:
        run("pull", "--rebase", "--autostash")
        p = run("push")
    if p.returncode != 0:
        return "（git push 失败：%s）" % (p.stderr or p.stdout).strip()[-200:]
    return ""


def blog_get(route, q):
    if route == "config":
        cfg = ai_config()
        return 200, {"github": False, "local": True, "ai": bool(cfg), "model": (cfg.get("label") or cfg.get("model")) if cfg else "", "raw": "", "repo": ""}
    if route == "posts":
        out = []
        if os.path.isdir(POSTS):
            for f in sorted(os.listdir(POSTS)):
                if not FILE_RE.match(f):
                    continue
                with open(os.path.join(POSTS, f), encoding="utf-8") as fh:
                    m = _front(fh.read())
                if m.get("draft") == "true":
                    continue
                out.append({"file": f, "sha": "local", "title": m.get("title") or f, "date": f[:10], "category": m.get("category", ""), "pending": False})
        out.sort(key=lambda x: x["date"], reverse=True)
        return 200, {"posts": out}
    if route == "post":
        f = q.get("file", "")
        if not FILE_RE.match(f) or not os.path.exists(os.path.join(POSTS, f)):
            return 404, {"error": "文章不存在"}
        with open(os.path.join(POSTS, f), encoding="utf-8") as fh:
            return 200, {"file": f, "sha": "local", "content": fh.read()}
    if route == "drafts":
        out = []
        if os.path.isdir(DRAFTS):
            for f in os.listdir(DRAFTS):
                if f.endswith(".json"):
                    with open(os.path.join(DRAFTS, f), encoding="utf-8") as fh:
                        d = json.load(fh)
                    out.append({"id": d["id"], "title": d.get("title", ""), "updated": d.get("updated", ""), "file": d.get("file", "")})
        out.sort(key=lambda x: x["updated"], reverse=True)
        return 200, {"drafts": out}
    if route == "draft":
        i = re.sub(r"[^a-zA-Z0-9]", "", q.get("id", ""))[:24]
        p = os.path.join(DRAFTS, i + ".json")
        if not i or not os.path.exists(p):
            return 404, {"error": "草稿不存在"}
        with open(p, encoding="utf-8") as fh:
            return 200, json.load(fh)
    if route == "meta":
        import urllib.request
        u = q.get("url", "")
        if not re.match(r"^https?://", u):
            return 400, {"error": "网址不对"}
        try:
            req = urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0 (compatible; He-TW-card/1.0)"})
            html = urllib.request.urlopen(req, timeout=6).read(300000).decode("utf-8", "ignore")
            def pick(pat):
                m = re.search(pat, html, re.I)
                return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""
            import html as H
            t = pick(r'<meta[^>]+property=["\']og:title["\'][^>]*content=["\']([^"\']*)') or pick(r"<title[^>]*>([^<]*)</title>")
            d = pick(r'<meta[^>]+property=["\']og:description["\'][^>]*content=["\']([^"\']*)') or pick(r'<meta[^>]+name=["\']description["\'][^>]*content=["\']([^"\']*)')
            return 200, {"title": H.unescape(t)[:120], "desc": H.unescape(d)[:240]}
        except Exception:
            return 200, {"title": re.sub(r"^https?://([^/]+).*$", r"\1", u), "desc": ""}
    return 404, {"error": "not found"}


def blog_post(route, b):
    if route == "draft":
        os.makedirs(DRAFTS, exist_ok=True)
        i = re.sub(r"[^a-zA-Z0-9]", "", str(b.get("id") or ""))[:24] or format(int(time.time() * 1000), "x")
        d = {"id": i, "content": str(b.get("content", "")), "file": b.get("file", ""), "sha": b.get("sha", ""), "title": str(b.get("title", ""))[:80], "updated": time.strftime("%Y-%m-%dT%H:%M:%S")}
        _atomic(os.path.join(DRAFTS, i + ".json"), json.dumps(d, ensure_ascii=False))
        return 200, {"ok": True, "id": i, "updated": d["updated"]}
    if route == "draft-delete":
        i = re.sub(r"[^a-zA-Z0-9]", "", str(b.get("id") or ""))[:24]
        p = os.path.join(DRAFTS, i + ".json")
        if i and os.path.exists(p):
            os.remove(p)
        return 200, {"ok": True}
    if route == "publish":
        f = b.get("file", "")
        if not FILE_RE.match(f):
            return 400, {"error": "文件名不对（日期-英文地址.md）"}
        os.makedirs(POSTS, exist_ok=True)
        _atomic(os.path.join(POSTS, f), str(b.get("content", "")))
        old = b.get("oldFile") or ""
        if old and old != f and FILE_RE.match(old) and os.path.exists(os.path.join(POSTS, old)):
            os.remove(os.path.join(POSTS, old))
        if b.get("draftId"):
            blog_post("draft-delete", {"id": b["draftId"]})
        msg = blog_build()
        if msg:
            return 500, {"error": msg}
        paths = [os.path.join(POSTS, f), os.path.join(POSTS, "img")] + ([os.path.join(POSTS, old)] if old and old != f else [])
        g = blog_git(("博客：更新 " if b.get("sha") else "博客：发布 ") + f, paths)
        return 200, {"ok": True, "file": f, "sha": "local", "pushed": not g, "note": g}
    if route == "delete":
        f = b.get("file", "")
        if FILE_RE.match(f) and os.path.exists(os.path.join(POSTS, f)):
            os.remove(os.path.join(POSTS, f))
        blog_build()
        g = blog_git("博客：删除 " + f, [os.path.join(POSTS, f)]) if FILE_RE.match(f) else ""
        return 200, {"ok": True, "pushed": not g, "note": g}
    if route == "image":
        name = str(b.get("name", "")).lower()
        if not IMG_RE.match(name):
            return 400, {"error": "图片名不对"}
        data = re.sub(r"^data:[^,]+,", "", str(b.get("data", "")))
        os.makedirs(os.path.join(POSTS, "img"), exist_ok=True)
        with open(os.path.join(POSTS, "img", name), "wb") as fh:
            fh.write(base64.b64decode(data))
        # 本地预览：同时复制到 sample-v3/blog/img/（生成脚本下次也会复制）
        os.makedirs(os.path.join(ROOT, "blog", "img"), exist_ok=True)
        with open(os.path.join(ROOT, "blog", "img", name), "wb") as fh:
            fh.write(base64.b64decode(data))
        return 200, {"ok": True, "path": "img/" + name}
    if route == "summary":
        cfg = ai_config()
        if not cfg:
            return 400, {"error": "还没配置 AI：在网站文件夹里把 ai.local.example.json 复制成 ai.local.json 填好"}
        try:
            text = ai_call(cfg, "标题：" + str(b.get("title", "")) + "\n\n" + str(b.get("content", ""))[:12000])
        except Exception as e:  # noqa
            return 502, {"error": "AI 生成失败：%s" % e}
        text = re.sub(r"<think>[\s\S]*?</think>", "", text).strip().strip('"“”「」')
        if not text:
            return 502, {"error": "AI 没有返回内容，再试一次"}
        return 200, {"summary": re.sub(r"\s*\n+\s*", " ", text), "model": cfg.get("label") or cfg["model"]}
    return 404, {"error": "not found"}


AI_PROMPT = "你是博客编辑。用简体中文为文章写一段 80～140 字的摘要：客观概括文章讲了什么、结论是什么，不加标题、不分点、不用 Markdown。只输出摘要本身。"


def ai_config():
    """AI 摘要用哪个模型：读网站文件夹里的 ai.local.json（不提交、不上传）。任何 OpenAI / Anthropic 兼容接口都行。"""
    p = os.path.join(HOME, "ai.local.json")
    if os.path.exists(p):
        try:
            with open(p, encoding="utf-8") as f:
                c = json.load(f)
            if c.get("url"):
                u = c["url"].strip().rstrip("/")
                if not re.search(r"/(chat/completions|messages)$", u):
                    u += ("" if u.endswith("/v1") else "/v1") + ("/messages" if c.get("format") == "anthropic" else "/chat/completions")
                c["url"] = u
                if not c.get("model"):
                    c["model"] = ai_first_model(u, c.get("apiKey") or "")
                return c
        except Exception:
            pass
    return None


def _open(req, timeout):
    """本机地址不走系统代理（开着 Clash 等代理时 127.0.0.1 也可能被转发出去导致 403）。"""
    import urllib.request
    host = re.sub(r"^https?://([^/:]+).*$", r"\1", req.full_url)
    if host in ("127.0.0.1", "localhost", "::1"):
        return urllib.request.build_opener(urllib.request.ProxyHandler({})).open(req, timeout=timeout)
    return urllib.request.urlopen(req, timeout=timeout)


def ai_first_model(url, key):
    """model 没填：问接口 /v1/models，用第一个。"""
    import urllib.request
    try:
        base = re.sub(r"/(chat/completions|messages)$", "", url)
        req = urllib.request.Request(base + "/models", headers={"Authorization": "Bearer " + key} if key else {})
        j = json.loads(_open(req, 8).read().decode("utf-8"))
        data = j.get("data") or j.get("models") or []
        if data:
            return data[0].get("id") or data[0].get("name") or ""
    except Exception:
        pass
    return ""


def ai_call(cfg, user_text):
    """支持两种接口格式：地址里有 /messages 当 Anthropic，否则当 OpenAI chat/completions；也兼容只返回流式（SSE）的本地代理。"""
    import urllib.request
    url = cfg["url"]
    anth = cfg.get("format") == "anthropic" or "/messages" in url
    headers = {"Content-Type": "application/json"}
    key = cfg.get("apiKey") or ""
    if anth:
        body = {"model": cfg["model"], "max_tokens": 600, "system": AI_PROMPT, "messages": [{"role": "user", "content": user_text}]}
        headers["anthropic-version"] = "2023-06-01"
        if key:
            headers["x-api-key"] = key
            headers["Authorization"] = "Bearer " + key
    else:
        body = {"model": cfg["model"], "max_tokens": 600, "temperature": 0.4, "messages": [{"role": "system", "content": AI_PROMPT}, {"role": "user", "content": user_text}]}
        if key:
            headers["Authorization"] = "Bearer " + key
    req = urllib.request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers)
    raw = _open(req, int(cfg.get("timeout", 90))).read().decode("utf-8", "ignore")
    if raw.lstrip().startswith("data:") or "\ndata:" in raw or raw.lstrip().startswith("event:"):
        out = []
        for line in raw.splitlines():
            line = line.strip()
            if not line.startswith("data:"):
                continue
            d = line[5:].strip()
            if d == "[DONE]":
                break
            try:
                j = json.loads(d)
            except Exception:
                continue
            if anth:
                if j.get("type") == "content_block_delta" and j.get("delta", {}).get("type") == "text_delta":
                    out.append(j["delta"].get("text", ""))
            else:
                for ch in j.get("choices") or []:
                    out.append((ch.get("delta") or {}).get("content") or "")
        return "".join(out)
    j = json.loads(raw)
    if anth:
        return "".join(c.get("text", "") for c in j.get("content", []) if c.get("type") == "text")
    return j["choices"][0]["message"].get("content") or ""


def _atomic(path, text):
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8", newline="\n") as f:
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
        if self.path.startswith("/api/blog/"):
            from urllib.parse import urlparse, parse_qs
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            code, obj = blog_get(u.path[10:], q)
            return self._json(code, obj)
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
        if route.startswith("/api/blog/"):
            origin = self.headers.get("Origin", "")
            if origin and not re.match(r"^http://(127\.0\.0\.1|localhost):%d$" % PORT, origin):
                return self._json(403, {"error": "只允许本机后台访问"})
            try:
                b = json.loads(self.rfile.read(int(self.headers.get("Content-Length", "0"))).decode("utf-8"))
                code, obj = blog_post(route[10:], b)
            except Exception as e:  # noqa
                code, obj = 500, {"error": "出错了：%s" % e}
            return self._json(code, obj)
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
    print("博客后台：http://%s:%d/admin/blog/" % (HOST, PORT))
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
