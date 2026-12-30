/* Keeper: keeps Elex's saves safe on the iPad.
   - mirrors the game's localStorage saves into IndexedDB (a second copy)
   - keeps snapshots of progress; if the saves ever vanish, the best snapshot comes back
   - first run with no save anywhere: loads Elex's restored progress (the seed)
   - parent menu (hold the little lock for 2 seconds): back up, restore, snapshots, update
   Set window.KEEPER = { app, prefixes:[...], seed:{key:value}, score:function(obj){...} } before this file. */
(function () {
  "use strict";
  var C = window.KEEPER, DBN = "keeper-" + C.app, db = null, seeded = false;
  function mine(k) { return C.prefixes.some(function (p) { return k.indexOf(p) === 0; }); }
  function idb() {
    return new Promise(function (res) {
      try {
        var r = indexedDB.open(DBN, 1);
        r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv"); if (!d.objectStoreNames.contains("snaps")) d.createObjectStore("snaps", { autoIncrement: true }); };
        r.onsuccess = function () { db = r.result; res(db); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function tx(store, mode, fn) {
    return new Promise(function (res) {
      if (!db) return res(null);
      try { var t = db.transaction(store, mode), s = t.objectStore(store), out = fn(s); t.oncomplete = function () { res(out && out.result !== undefined ? out.result : out); }; t.onerror = function () { res(null); }; }
      catch (e) { res(null); }
    });
  }
  function allKV() {
    return new Promise(function (res) {
      if (!db) return res({});
      var o = {}; try {
        var c = db.transaction("kv").objectStore("kv").openCursor();
        c.onsuccess = function () { var cur = c.result; if (cur) { o[cur.key] = cur.value; cur.continue(); } else res(o); };
        c.onerror = function () { res(o); };
      } catch (e) { res(o); }
    });
  }
  function allSnaps() {
    return new Promise(function (res) {
      if (!db) return res([]);
      var a = []; try {
        var c = db.transaction("snaps").objectStore("snaps").openCursor();
        c.onsuccess = function () { var cur = c.result; if (cur) { a.push({ id: cur.key, v: cur.value }); cur.continue(); } else res(a); };
        c.onerror = function () { res(a); };
      } catch (e) { res(a); }
    });
  }
  var LS = window.localStorage, rawSet = Storage.prototype.setItem, rawRemove = Storage.prototype.removeItem;
  function localObj() { var o = {}; try { for (var i = 0; i < LS.length; i++) { var k = LS.key(i); if (mine(k)) o[k] = LS.getItem(k); } } catch (e) {} return o; }
  function score(o) { try { return C.score(o) || 0; } catch (e) { return 0; } }
  function writeAll(o) { Object.keys(o).forEach(function (k) { try { rawSet.call(LS, k, o[k]); } catch (e) {} tx("kv", "readwrite", function (s) { s.put(o[k], k); }); }); }
  var snapT = null, lastSnap = "";
  function snapSoon() { clearTimeout(snapT); snapT = setTimeout(snapNow, 4000); }
  function snapNow() {
    var o = localObj(), sc = score(o), j = JSON.stringify(o);
    if (!sc || j === lastSnap) return Promise.resolve();
    lastSnap = j;
    return tx("snaps", "readwrite", function (s) { s.add({ t: Date.now(), score: sc, data: o }); }).then(prune);
  }
  function prune() {
    return allSnaps().then(function (a) {
      if (a.length <= 30) return;
      // keep the newest 25 plus the 5 with the most progress
      var newest = a.slice(-25).map(function (x) { return x.id; });
      var best = a.slice().sort(function (x, y) { return y.v.score - x.v.score; }).slice(0, 5).map(function (x) { return x.id; });
      return tx("snaps", "readwrite", function (s) { a.forEach(function (x) { if (newest.indexOf(x.id) < 0 && best.indexOf(x.id) < 0) s.delete(x.id); }); });
    });
  }
  function startGame() {
    var g = document.getElementById("game"), s = document.createElement("script");
    s.textContent = g.textContent; document.body.appendChild(s);
  }
  function boot() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
    idb().then(allKV).then(function (kv) {
      // 1) anything missing from localStorage but kept in IndexedDB comes back
      Object.keys(kv).forEach(function (k) { if (mine(k) && LS.getItem(k) == null) { try { rawSet.call(LS, k, kv[k]); } catch (e) {} } });
      var o = localObj();
      if (score(o) > 0) return o;
      // 2) no progress: bring back the best snapshot
      return allSnaps().then(function (a) {
        var best = null; a.forEach(function (x) { if (!best || x.v.score > best.v.score || (x.v.score === best.v.score && x.v.t > best.v.t)) best = x; });
        if (best && best.v.score > 0) { writeAll(best.v.data); return best.v.data; }
        // 3) nothing anywhere: Elex's restored progress
        if (C.seed) { writeAll(C.seed); seeded = true; }
        return C.seed;
      });
    }).then(function () {
      // from now on, every save also goes to IndexedDB and makes snapshots
      Storage.prototype.setItem = function (k, v) {
        rawSet.call(this, k, v);
        if (this === LS && mine(k)) { tx("kv", "readwrite", function (s) { s.put(String(v), k); }); snapSoon(); }
      };
      Storage.prototype.removeItem = function (k) {
        rawRemove.call(this, k);
        if (this === LS && mine(k)) { tx("kv", "readwrite", function (s) { s.delete(k); }); }
      };
      document.addEventListener("visibilitychange", function () { if (document.hidden) snapNow(); });
      snapNow();
      startGame();
      parentLock();
      if (seeded && C.welcome) setTimeout(welcome, 600);
    }, function () { startGame(); parentLock(); });
  }

  function welcome() {
    var ov = el("div", "position:fixed;inset:0;z-index:99999;background:rgba(10,20,40,.7);display:flex;align-items:center;justify-content:center;padding:16px;font:600 22px/1.35 system-ui,sans-serif");
    var box = el("div", "background:#fffaf0;color:#2b1d12;border-radius:22px;max-width:460px;width:100%;padding:24px;text-align:center;box-shadow:0 10px 30px #0008");
    box.appendChild(el("div", "font-size:56px;line-height:1", "🎉"));
    box.appendChild(el("p", "margin:12px 0 18px", C.welcome));
    var b = el("button", "padding:14px 30px;border-radius:16px;border:0;background:#f5c542;font:700 22px system-ui;color:#2b1d12;box-shadow:0 5px 0 #c9961a", "Yay!");
    b.onclick = function () { ov.remove(); }; box.appendChild(b); ov.appendChild(box); document.body.appendChild(ov);
    try { var u = new SpeechSynthesisUtterance(C.welcome.replace(/<[^>]+>/g, "")); u.rate = 0.92; speechSynthesis.speak(u); } catch (e) {}
  }
  // ---------- parent menu ----------
  function el(t, css, html) { var e = document.createElement(t); if (css) e.style.cssText = css; if (html != null) e.innerHTML = html; return e; }
  function parentLock() {
    var b = el("button", "position:fixed;right:6px;bottom:6px;z-index:99998;width:34px;height:34px;border-radius:50%;border:0;background:rgba(0,0,0,.18);color:#fff;font-size:15px;opacity:.45;touch-action:none", "🔒");
    b.setAttribute("aria-label", "Parent menu (hold)");
    var t = null;
    function down(e) { e.preventDefault(); b.style.opacity = "1"; t = setTimeout(menu, 1800); }
    function up() { clearTimeout(t); b.style.opacity = ".45"; }
    b.addEventListener("pointerdown", down); b.addEventListener("pointerup", up); b.addEventListener("pointerleave", up); b.addEventListener("pointercancel", up);
    document.body.appendChild(b);
  }
  function fmt(t) { var d = new Date(t); return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) + " " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }
  function menu() {
    var ov = el("div", "position:fixed;inset:0;z-index:99999;background:rgba(10,20,40,.82);display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:24px 12px;font:16px/1.4 system-ui,sans-serif");
    var box = el("div", "background:#fffaf0;color:#2b1d12;border-radius:18px;max-width:520px;width:100%;padding:18px;box-shadow:0 10px 30px #0008");
    ov.appendChild(box); document.body.appendChild(ov);
    function B(label, fn, quiet) { var x = el("button", "display:block;width:100%;margin:8px 0;padding:12px;border-radius:12px;border:2px solid #c9961a;background:" + (quiet ? "#fff" : "#f5c542") + ";font:600 16px system-ui;color:#2b1d12", label); x.onclick = fn; box.appendChild(x); return x; }
    var msg = el("p", "min-height:1.4em;margin:6px 0;color:#1f6a3a;font-weight:600");
    box.appendChild(el("h2", "margin:0 0 4px;font:700 20px system-ui", "Parent menu"));
    box.appendChild(el("p", "margin:0 0 8px;color:#6b5640;font-size:14px", "Saves live on this iPad, with a second copy and automatic snapshots. Back up now and then to iCloud Drive or email, in case this app icon is ever deleted."));
    box.appendChild(msg);
    B("📤 Back up progress", function () {
      snapNow();
      var data = JSON.stringify({ app: C.app, t: Date.now(), data: localObj() });
      var name = C.app + "-backup-" + new Date().toISOString().slice(0, 10) + ".json";
      var file = null; try { file = new File([data], name, { type: "application/json" }); } catch (e) {}
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: name }).then(function () { msg.textContent = "Backup shared."; }, function () { msg.textContent = "Backup cancelled."; });
      } else {
        var a = el("a"); a.href = URL.createObjectURL(new Blob([data], { type: "application/json" })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); msg.textContent = "Backup file saved.";
      }
    });
    var fi = el("input"); fi.type = "file"; fi.accept = ".json,application/json"; fi.style.display = "none"; box.appendChild(fi);
    B("📥 Restore from a backup file", function () { fi.click(); }, true);
    fi.onchange = function () {
      var f = fi.files[0]; if (!f) return;
      f.text().then(function (txt) {
        var j = JSON.parse(txt); if (!j || j.app !== C.app || !j.data) throw 0;
        snapNow().then(function () { Object.keys(localObj()).forEach(function (k) { rawRemove.call(LS, k); }); writeAll(j.data); msg.textContent = "Restored! Reopening..."; setTimeout(function () { location.reload(); }, 900); });
      }).catch(function () { msg.textContent = "That file isn't a backup for this game."; });
    };
    var sb = B("🕑 Snapshots (go back in time)", function () {
      allSnaps().then(function (a) {
        sb.remove(); var list = el("div", "max-height:280px;overflow:auto;border:1px solid #e0c79a;border-radius:10px;margin:6px 0");
        a.slice().reverse().forEach(function (x) {
          var r = el("button", "display:flex;justify-content:space-between;width:100%;padding:10px;border:0;border-bottom:1px solid #f0e0c0;background:#fff;font:15px system-ui;color:#2b1d12;text-align:left", "<span>" + fmt(x.v.t) + "</span><span>progress " + x.v.score + "</span>");
          r.onclick = function () { if (r.dataset.sure) { snapNow().then(function () { writeAll(x.v.data); location.reload(); }); } else { r.dataset.sure = 1; r.style.background = "#ffe7a0"; r.lastChild.textContent = "tap again to load"; } };
          list.appendChild(r);
        });
        if (!a.length) list.appendChild(el("p", "padding:10px;margin:0", "No snapshots yet."));
        box.insertBefore(list, sb.nextSibling || null);
      });
    }, true);
    B("🔄 Check for an update", function () {
      if (!navigator.serviceWorker) { msg.textContent = "Updates aren't available in this browser."; return; }
      navigator.serviceWorker.getRegistration().then(function (r) {
        if (!r) { msg.textContent = "Not installed yet."; return; }
        r.update().then(function () {
          var w = r.waiting || r.installing;
          if (!w) { msg.textContent = "You have the newest version (" + C.version + ")."; return; }
          msg.textContent = "Update found. Backing up and installing...";
          snapNow().then(function () {
            function go() { navigator.serviceWorker.addEventListener("controllerchange", function () { location.reload(); }); (r.waiting || w).postMessage("skipWaiting"); }
            if (r.waiting) go(); else w.addEventListener("statechange", function () { if (w.state === "installed") go(); });
          });
        });
      });
    }, true);
    box.appendChild(el("p", "margin:10px 0 0;color:#6b5640;font-size:13px", "Version " + C.version));
    B("Close", function () { ov.remove(); }, true);
  }

  // ---------- offline app ----------
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }
  boot();
})();
