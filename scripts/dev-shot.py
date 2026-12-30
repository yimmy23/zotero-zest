#!/usr/bin/env python3
"""Screenshot the DEV Zotero main window (or a CSS-selected element) to PNG.
Usage: scripts/dev-shot.py out.png [css-selector] [--dark|--light] [--prefs|--works|--reading|--synthesis|--stats]
--prefs shoots the Settings window instead of the main window.
--works, --reading, --synthesis and --stats shoot that page of an open workbench,
--bench its whole window.
--dark/--light force the theme (dev profile only) for the shot, then put it back.
"""
import sys, json, urllib.request, os
port = os.environ.get("ZEST_DEV_PORT", "23124"); token = "zest-dev-5c1e9a27"
def ev(code):
    req = urllib.request.Request(f"http://127.0.0.1:{port}/zest-dev/eval",
        data=json.dumps({"token": token, "code": code}).encode(), headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        d = json.loads(r.read().decode()); return d.get("result") if d.get("ok") else "ERROR: " + str(d.get("error"))
PAGE = "dev.workbench.pageWindow(Zotero.getMainWindow(), '%s')"
WINDOWS = {"--prefs": "[...Services.wm.getEnumerator('zotero:pref')][0]",
           "--bench": "['works','reading','synthesis','stats'].map(id => " + PAGE.replace("'%s'", "id") + ").find(Boolean).top"}
WINDOWS.update({"--" + page: PAGE % page for page in ("works", "reading", "synthesis", "stats")})
out = os.path.abspath(sys.argv[1]); sel = None; theme = None; shot = "Zotero.getMainWindow()"
for a in sys.argv[2:]:
    if a == "--dark": theme = "true"
    elif a == "--light": theme = "false"
    elif a in WINDOWS: shot = WINDOWS[a]
    else: sel = a
pre = ""
post = ""
if theme is not None:
    # Zotero goes by three prefs together, and repaints a moment after they change
    pre = """
const dark = %s;
const prefs = ['browser.theme.toolbar-theme', 'browser.theme.content-theme', 'ui.systemUsesDarkTheme'];
const before = prefs.map(p => Services.prefs.prefHasUserValue(p) ? Services.prefs.getIntPref(p) : null);
const theme = (values) => prefs.forEach((p, i) => values[i] === null ? Services.prefs.clearUserPref(p) : Services.prefs.setIntPref(p, values[i]));
const isDark = () => Zotero.getMainWindow().matchMedia('(prefers-color-scheme: dark)').matches;
theme(dark ? [0, 0, 1] : [1, 1, 0]);
try {
for (let i = 0; i < 20 && isDark() !== dark; i++) await Zotero.Promise.delay(250);
await Zotero.Promise.delay(600);
""" % theme
    post = "} finally { theme(before); await Zotero.Promise.delay(300); }"
code = pre + """
const win = %s; const doc = win.document;
let x=0,y=0,w=win.innerWidth,h=win.innerHeight;
const sel = %s;
if (sel) { const el = doc.querySelector(sel); if (!el) return 'no element '+sel; const r = el.getBoundingClientRect(); x=r.left; y=r.top; w=r.width; h=r.height; }
const scale = win.devicePixelRatio || 1;
const canvas = doc.createElementNS('http://www.w3.org/1999/xhtml','canvas');
canvas.width = Math.round(w*scale); canvas.height = Math.round(h*scale);
const ctx = canvas.getContext('2d'); ctx.scale(scale, scale);
ctx.drawWindow(win, x, y, w, h, 'rgb(255,255,255)');
const dataURL = canvas.toDataURL('image/png');
const bytes = Uint8Array.from(atob(dataURL.split(',')[1]), c => c.charCodeAt(0));
await IOUtils.write(%s, bytes);
return 'saved '+w+'x'+h+' @'+scale;
""" % (shot, json.dumps(sel), json.dumps(out)) + post
print(ev(code))
