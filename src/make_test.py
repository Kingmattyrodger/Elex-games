# Makes a TEST copy of the built Card Book (out/cardbook -> out-test/test/cardbook) that can never touch Elex's saves:
# different localStorage key, different IndexedDB/keeper app name, different offline cache name.
import os, shutil, json
SRC = '/home/claude/site/out/cardbook'; DST = '/home/claude/site/out-test/test/cardbook'
shutil.rmtree('/home/claude/site/out-test', ignore_errors=True); shutil.copytree(SRC, DST)
if os.path.exists(DST + '/raw.html'): os.remove(DST + '/raw.html')
h = open(DST + '/index.html').read()
n1 = h.count('scattered-card-book-v1'); h = h.replace('scattered-card-book-v1', 'scattered-card-book-test')
assert "app: 'scattered-card-book'," in h; h = h.replace("app: 'scattered-card-book',", "app: 'scattered-card-book-test',")
w0 = "welcome: 'Elex, your cards were waiting for you! Tidelance, Bloomwing and all your Elamons are back in your Card Book. Here are 100 bonus seashells!'"
assert w0 in h; h = h.replace(w0, "welcome: 'This is the TEST copy of the Card Book. It has its own saves, separate from Elex\\'s real game. Tap the gear button for parent tools to jump ahead.'")
h = h.replace('<title>', '<title>TEST · ', 1).replace('content="Card Book"', 'content="Card Book TEST"')
open(DST + '/index.html', 'w').write(h)
sw = open(DST + '/sw.js').read(); assert "const CACHE = 'cardbook-" in sw; open(DST + '/sw.js', 'w').write(sw.replace("const CACHE = 'cardbook-", "const CACHE = 'cardbooktest-"))
m = json.load(open(DST + '/manifest.json')); m['name'] = 'Card Book TEST'; m['short_name'] = 'Card TEST'; json.dump(m, open(DST + '/manifest.json', 'w'), indent=1)
print('test copy ok; renamed key', n1, 'times')
