# Builds the standalone site into /home/claude/site/out:
#   out/index.html            (picker page)
#   out/adventure/            Elamon Adventure
#   out/cardbook/             Scattered Card Book (+ img/)
# Usage: python3 build_site.py [version]
import json, os, shutil, sys, re, hashlib
from PIL import Image, ImageDraw
V = sys.argv[1] if len(sys.argv) > 1 else "1.0.0"
ROOT = "/home/claude/site"; OUT = ROOT + "/out"
shutil.rmtree(OUT, ignore_errors=True); os.makedirs(OUT + "/adventure"); os.makedirs(OUT + "/cardbook/img")
keeper = open(ROOT + "/keeper.js").read()

def icon(bg1, bg2, img, out, frame=False):
    S = 512; im = Image.new('RGB', (S, S), bg1); d = ImageDraw.Draw(im)
    for y in range(S):
        t = y / S; d.line([(0, y), (S, y)], fill=tuple(int(bg1[i] * (1 - t) + bg2[i] * t) for i in range(3)))
    if frame: d.rounded_rectangle([96, 60, 416, 452], radius=28, fill=(255, 236, 170), outline=(201, 150, 26), width=14)
    m = Image.open(img).convert('RGBA'); m.thumbnail((280, 300) if frame else (370, 370))
    im.paste(m, ((S - m.width) // 2, (S - m.height) // 2 + (10 if frame else 16)), m)
    for n in (512, 192, 180): (im if n == 512 else im.resize((n, n), Image.LANCZOS)).save(f"{out}-{n}.png")

def manifest(name, short, color):
    return json.dumps({"name": name, "short_name": short, "start_url": "./", "scope": "./", "display": "standalone", "background_color": color, "theme_color": color,
                       "icons": [{"src": "icon-192.png", "sizes": "192x192", "type": "image/png"}, {"src": "icon-512.png", "sizes": "512x512", "type": "image/png"}]}, indent=1)

def sw(files, app):
    # Plain APIs only (works on iPad Safari). Each file is fetched with a version tag in its address so the
    # browser's HTTP cache can never hand back an old copy. Core files must succeed; pictures are best effort
    # (and get cached on first use if one is missed).
    return ("const CACHE = '%s-%s';\nconst FILES = %s;\n" % (app, V, json.dumps(files))) + r"""
function grab(c, f) {
  var u = f + (f.indexOf('?') < 0 ? '?' : '&') + 'sw=' + encodeURIComponent(CACHE);
  return fetch(u).then(function (r) { if (!r.ok) throw new Error('fetch ' + f); return c.put(f, r); });
}
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    var core = FILES.filter(function (f) { return f.indexOf('img/') !== 0; }), pics = FILES.filter(function (f) { return f.indexOf('img/') === 0; });
    return Promise.all(core.map(function (f) { return grab(c, f); })).then(function () {
      return Promise.all(pics.map(function (f) { return grab(c, f).catch(function () {}); }));
    });
  }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf(CACHE.split('-')[0] + '-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('message', function (e) { if (e.data === 'skipWaiting') self.skipWaiting(); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then(function (r) { return r || caches.match(e.request, { ignoreSearch: true }); }).then(function (r) {
    if (r) return r;
    return fetch(e.request).then(function (resp) {
      if (resp && resp.ok && e.request.url.indexOf('/img/') > 0) { var cp = resp.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, cp); }); }
      return resp;
    });
  }));
});
"""

def head_extra(title, short, color):
    return ('<link rel="manifest" href="manifest.json">\n<link rel="apple-touch-icon" href="icon-180.png">\n'
            '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n'
            '<meta name="apple-mobile-web-app-title" content="%s">\n<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
            '<meta name="theme-color" content="%s">\n' % (short, color))

def wrap(html, cfg_js, title, short, color):
    # put the game's script into a non-running tag; keeper starts it after the saves are safe
    i = html.index('<script>'); j = html.rindex('</script>')
    game = html[i + 8:j]
    assert '</script' not in game
    html = html[:i] + '<script type="text/x-game" id="game">' + game + '</script>\n<script>' + cfg_js + '\n' + keeper + '</script>' + html[j + 9:]
    html = html.replace('</title>', '</title>\n' + head_extra(title, short, color), 1)
    return html

# ---------- Elamon Adventure ----------
adv = open('/home/claude/elamon/index.html').read()
seed_a = json.load(open(ROOT + '/adventure-seed.json'))
cfg_a = ("window.KEEPER = { app: 'elamon-adventure', version: '%s', welcome: 'Elex, your Elamons were waiting for you! They were just hiding. Everyone is back home in your room.', prefixes: ['elamon-adventure-v1'], seed: %s,\n"
         " score: function (o) { var s = o['elamon-adventure-v1']; if (!s) return 0; s = JSON.parse(s); var n = 0; Object.keys(s.worlds || {}).forEach(function (w) { n += (s.worlds[w].done || []).length * 5; }); n += (s.team || []).length * 3 + Object.keys(s.treasures || {}).length * 2 + (s.starter ? 1 : 0); return n; } };"
         % (V, json.dumps({'elamon-adventure-v1': json.dumps(seed_a)})))
open(OUT + '/adventure/index.html', 'w').write(wrap(adv, cfg_a, "Elamon Adventure", "Elamons", "#3a2a6a"))
icon((110, 70, 190), (40, 25, 90), '/home/claude/work/pub/img/emberpup.webp', OUT + '/adventure/icon')
open(OUT + '/adventure/manifest.json', 'w').write(manifest("Elex's Elamon Adventure", "Elamons", "#3a2a6a"))
open(OUT + '/adventure/sw.js', 'w').write(sw(['./', 'index.html', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'], 'adventure'))

# ---------- Scattered Card Book ----------
js = open('/home/claude/work/sc-game.js').read()
js = js.replace('CLOUD_STATE = "checking"; // checking', 'CLOUD_STATE = "off"; // checking', 1)
js = js.replace('  cloudStart();\n', '', 1)
old = '"⚠️ Saving on this device only. On an iPad it can be forgotten when the app closes. Sign in to Claude in this browser to keep it safe."'
assert old in js; js = js.replace(old, '"💾 Saved on this iPad, with automatic backups."')
js = js.replace('(CLOUD ? "Progress saves to your Claude account." : "Progress saves on this device only.")', '"Progress saves on this iPad, with a second copy and snapshots."')
imgs = json.load(open('/home/claude/work/sc-imgs.json')); urls = {}
import base64
for k, v in imgs.items():
    head, b = v.split(',', 1); ext = 'webp' if 'webp' in head else ('png' if 'png' in head else 'jpg'); raw = base64.b64decode(b)
    open(f"{OUT}/cardbook/img/{k}.{ext}", 'wb').write(raw); urls[k] = f"img/{k}.{ext}?v={hashlib.sha1(raw).hexdigest()[:8]}"
js = js.replace('__IMGS__', json.dumps(urls))
css = open('/home/claude/work/sc-style.css').read()
h = open('/home/claude/scattered-card-book.html').read()
i = h.index('<script>\n') + 9; j = h.rindex('</script>'); h = h[:i] + js + h[j:]
a = h.index('<style>') + 7; b = h.index('</style>'); h = h[:a] + '\n' + css + '\n' + h[b:]
seed_c = json.load(open(ROOT + '/cardbook-seed.json'))
seedkv = {'scattered-card-book-v1-players': json.dumps([{"id": "elex", "name": "Elex"}]), 'scattered-card-book-v1-current': json.dumps("elex"), 'scattered-card-book-v1-p-elex': json.dumps(seed_c)}
cfg_c = ("window.KEEPER = { app: 'scattered-card-book', version: '%s', welcome: 'Elex, your cards were waiting for you! Tidelance, Bloomwing and all your Elamons are back in your Card Book. Here are 100 bonus seashells!', prefixes: ['scattered-card-book-v1'], seed: %s,\n"
         " score: function (o) { var n = 0; Object.keys(o).forEach(function (k) { if (k.indexOf('-p-') < 0) return; try { var s = JSON.parse(o[k]); n += Object.keys(s.cards || {}).length * 10 + (s.intro ? 1 : 0) + Math.floor((s.shells || 0) / 50); } catch (e) {} }); return n; } };"
         % (V, json.dumps(seedkv)))
open(ROOT + '/cardbook-raw.html', 'w').write(h)  # unwrapped copy for local bot tests (not published)
open(OUT + '/cardbook/index.html', 'w').write(wrap(h, cfg_c, "Scattered Card Book", "Card Book", "#0f3550"))
icon((31, 106, 154), (15, 53, 80), '/home/claude/work/pub/img/emberpup.webp', OUT + '/cardbook/icon', frame=True)
open(OUT + '/cardbook/manifest.json', 'w').write(manifest("Elex and the Scattered Card Book", "Card Book", "#0f3550"))
files = ['./', 'index.html', 'manifest.json', 'icon-180.png', 'icon-192.png', 'icon-512.png'] + ['img/' + u.split('img/')[1] for u in urls.values()]
open(OUT + '/cardbook/sw.js', 'w').write(sw(files, 'cardbook'))

# ---------- picker page ----------
open(OUT + '/index.html', 'w').write("""<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Elex's games</title>
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:#0f3550;color:#fff;font:600 20px system-ui,sans-serif}
a{display:flex;align-items:center;gap:16px;width:min(420px,88vw);padding:14px;border-radius:20px;background:#fffaf0;color:#2b1d12;text-decoration:none}a img{width:84px;height:84px;border-radius:18px}
p{max-width:420px;font:15px/1.4 system-ui;color:#b9d9ee;text-align:center;margin:0 16px}</style></head><body>
<h1 style="margin:0">Elex's games</h1>
<a href="adventure/"><img src="adventure/icon-180.png" alt="">Elamon Adventure</a>
<a href="cardbook/"><img src="cardbook/icon-180.png" alt="">Scattered Card Book</a>
<p>On the iPad: open a game here in Safari, then tap Share → Add to Home Screen.</p>
</body></html>""")
open(OUT + '/.nojekyll', 'w').write('')
print('built', V, sum(len(fs) for _, _, fs in os.walk(OUT)), 'files')
