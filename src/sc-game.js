(function () {
  "use strict";
  var IMG = __IMGS__;
  var app = document.getElementById("app");
  var KEY = "scattered-card-book-v1";

  // ---------- save ----------
  function fresh() { return { intro: false, shells: 0, cards: {}, unlocked: {}, sail: null, flag: null, ember: {}, emberDone: false, fern: {}, fernDone: false, misty: {}, reef: {}, reefDone: false, thunder: {}, thunderDone: false }; }
  // Players: each has its own save. Saves go to this device AND (when signed in to Claude) to the cloud,
  // because an iPad home-screen app can forget its local storage when it is closed.
  var S, PLAYERS = [], CUR_P = null, CLOUD = null, CLOUD_STATE = "checking"; // checking | on | off
  function lget(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function lset(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function pkey(id) { return KEY + "-p-" + id; }
  function newId() { return "p" + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); }
  function loadLocal() {
    PLAYERS = lget(KEY + "-players") || [];
    var old = lget(KEY);
    if (!PLAYERS.length) { var id = newId(); PLAYERS = [{ id: id, name: "Elex" }]; if (old) lset(pkey(id), old); lset(KEY + "-players", PLAYERS); }
    CUR_P = lget(KEY + "-current"); if (!PLAYERS.some(function (p) { return p.id === CUR_P; })) CUR_P = PLAYERS[0].id;
    if (old && !lget(pkey(CUR_P))) lset(pkey(CUR_P), old);
    try { localStorage.removeItem(KEY); } catch (e) {}
    S = Object.assign(fresh(), lget(pkey(CUR_P)) || {});
  }
  loadLocal();
  function curName() { var p = PLAYERS.filter(function (x) { return x.id === CUR_P; })[0]; return p ? p.name : "Player"; }
  var cloudT = null;
  function save() {
    S._t = Date.now(); lset(pkey(CUR_P), S);
    if (CLOUD) { clearTimeout(cloudT); cloudT = setTimeout(cloudSave, 1500); }
  }
  // ---- cloud save (Claude account) ----
  var lastArt = {};
  function cloudSave() {
    clearTimeout(cloudT); if (!CLOUD) return Promise.resolve(false);
    var body = {}; Object.keys(S).forEach(function (k) { if (k !== "sail" && k !== "flag") body[k] = S[k]; });
    var pid = CUR_P, jobs = [CLOUD.col.doc("p_" + pid).set({ name: curName(), save: JSON.stringify(body), t: S._t || Date.now() })];
    ["sail", "flag"].forEach(function (w) { var v = S[w] || ""; if (lastArt[pid + w] !== v) { lastArt[pid + w] = v; jobs.push(CLOUD.col.doc("a_" + pid + "_" + w).set({ img: v })); } });
    return Promise.all(jobs).then(function () { return true; }, function () { return false; });
  }
  function cloudPlayers() { return CLOUD ? CLOUD.col.doc("players").set({ list: JSON.stringify(PLAYERS) }).catch(function () {}) : null; }
  function flush() { if (CLOUD) cloudSave(); }
  document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });
  window.addEventListener("pagehide", flush);
  function cloudStart() {
    var done = false, timer = setTimeout(function () { if (!done) { done = true; CLOUD_STATE = "off"; refreshTitle(); } }, 15000);
    function fail() { if (done) return; done = true; clearTimeout(timer); CLOUD_STATE = "off"; refreshTitle(); }
    if (!window.claude || !window.claude.use) return fail();
    Promise.all([window.claude.use("db"), window.claude.use("user")]).then(function (r) {
      var db = r[0], user = r[1]; if (!db || !user) return fail();
      return user.id().then(function (uid) {
        var col = db.collection("data/users/" + uid);
        return col.get().then(function (snap) {
          if (done) return; done = true; clearTimeout(timer);
          if (snap.metadata && snap.metadata.fromCache && !snap.docs.length) { CLOUD = { col: col }; CLOUD_STATE = "on"; refreshTitle(); return; }
          var docs = {}; snap.docs.forEach(function (d) { docs[d.id] = d.data(); });
          CLOUD = { col: col }; CLOUD_STATE = "on";
          // merge the player list
          var cl = []; try { cl = JSON.parse((docs.players || {}).list || "[]"); } catch (e) {}
          cl.forEach(function (cp) { if (!PLAYERS.some(function (p) { return p.id === cp.id; })) PLAYERS.push(cp); });
          // a fresh device with only the default empty "Elex": adopt the cloud's players instead
          PLAYERS = PLAYERS.filter(function (p) { return docs["p_" + p.id] || lget(pkey(p.id)) || cl.some(function (c) { return c.id === p.id; }) || PLAYERS.length === 1; });
          if (cl.length) PLAYERS = PLAYERS.filter(function (p) { return cl.some(function (c) { return c.id === p.id; }) || (lget(pkey(p.id)) || {}).intro; });
          if (!PLAYERS.length) PLAYERS = cl.length ? cl : [{ id: newId(), name: "Elex" }];
          lset(KEY + "-players", PLAYERS);
          // newer save wins, per player
          PLAYERS.forEach(function (p) {
            var c = docs["p_" + p.id], loc = lget(pkey(p.id)), cs = null;
            if (c) { try { cs = JSON.parse(c.save); } catch (e) {} }
            if (cs && (!loc || (cs._t || 0) > (loc._t || 0))) {
              ["sail", "flag"].forEach(function (w) { var a = docs["a_" + p.id + "_" + w]; cs[w] = a && a.img ? a.img : null; lastArt[p.id + w] = cs[w] || ""; });
              lset(pkey(p.id), cs);
            }
          });
          if (!PLAYERS.some(function (p) { return p.id === CUR_P; })) CUR_P = PLAYERS[0].id;
          S = Object.assign(fresh(), lget(pkey(CUR_P)) || {});
          // push anything only this device has
          var prev = CUR_P;
          PLAYERS.forEach(function (p) { var loc = lget(pkey(p.id)), c = docs["p_" + p.id]; var ct = 0; try { ct = JSON.parse(c.save)._t || 0; } catch (e) {} if (loc && loc.intro && (loc._t || 1) > ct) { var keep = S; CUR_P = p.id; S = Object.assign(fresh(), loc); cloudSave(); S = keep; } });
          CUR_P = prev; S = Object.assign(fresh(), lget(pkey(CUR_P)) || {});
          cloudPlayers(); refreshTitle();
        });
      });
    }).catch(fail);
  }
  var onTitle = false;
  function refreshTitle() { if (onTitle) title(); }

  // ---------- sound and voice ----------
  var AC = null;
  function tone(freqs, len) {
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      var t = AC.currentTime;
      freqs.forEach(function (f, i) {
        var o = AC.createOscillator(), g = AC.createGain();
        o.type = "triangle"; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + i * len); g.gain.exponentialRampToValueAtTime(0.18, t + i * len + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + (i + 1) * len + 0.08);
        o.connect(g); g.connect(AC.destination); o.start(t + i * len); o.stop(t + (i + 1) * len + 0.1);
      });
    } catch (e) {}
  }
  function ding() { tone([880, 1320], 0.09); }
  function buzz() { tone([220, 180], 0.12); }
  function tada() { tone([523, 659, 784, 1047], 0.1); }
  var VOICE = null;
  function pickVoice() {
    try {
      var vs = speechSynthesis.getVoices().filter(function (v) { return /^en/i.test(v.lang); });
      VOICE = vs.filter(function (v) { return /Samantha|Ava|Allison|Susan|Karen|Moira|Google US English|Jenny|Aria/i.test(v.name); })[0] || vs[0] || null;
    } catch (e) {}
  }
  try { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; } catch (e) {}
  function speak(text, who) {
    try {
      speechSynthesis.cancel();
      var u = new SpeechSynthesisUtterance(text.replace(/[⭐🐚✨]/g, ""));
      if (VOICE) u.voice = VOICE;
      u.rate = who === "jumble" ? 1.05 : who === "slow" ? 0.7 : who === "rumble" ? 0.85 : who === "bumble" ? 0.95 : 0.92;
      u.pitch = who === "jumble" ? 1.5 : who === "pup" ? 1.8 : who === "bumble" ? 1.3 : who === "rumble" ? 0.6 : who === "barnaby" ? 0.75 : 1.05;
      speechSynthesis.speak(u);
    } catch (e) {}
  }
  function hush() { try { speechSynthesis.cancel(); } catch (e) {} }

  // ---------- helpers ----------
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function txt(tag, cls, t) { var e = document.createElement(tag); if (cls) e.className = cls; e.textContent = t; return e; }
  function btn(label, cls, fn) { var b = el("button", "btn " + (cls || "")); b.type = "button"; b.textContent = label; b.addEventListener("click", fn); return b; }
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function screen() { onTitle = false; hush(); app.innerHTML = ""; window.scrollTo(0, 0); }
  function topbar(title, back, backLabel) {
    var t = el("div", "topbar");
    var b = el("button", "back", "← " + (backLabel || "Boat")); b.type = "button"; b.addEventListener("click", back || boat); t.appendChild(b);
    t.appendChild(txt("div", "ttl", title));
    var sh = txt("div", "shells", "🐚 " + S.shells); sh.id = "shellcount"; t.appendChild(sh);
    app.appendChild(t);
  }
  function addShells(n) { S.shells += n; save(); var c = document.getElementById("shellcount"); if (c) c.textContent = "🐚 " + S.shells; }
  function overlay() { var o = el("div", "overlay"), box = el("div", "ovbox"); o.appendChild(box); document.body.appendChild(o); return { o: o, box: box, close: function () { o.remove(); } }; }
  function storyBox(text, who) {
    var s = el("div", "story"); s.appendChild(txt("p", "", text));
    var b = txt("button", "say", "🔊"); b.setAttribute("aria-label", "Read it to me"); b.addEventListener("click", function () { speak(text, who); }); s.appendChild(b);
    return s;
  }

  // ---------- Jumble talks in mixed-up words ----------
  function jumbleWord(w) {
    var m = w.match(/^([A-Za-z']+)(.*)$/); if (!m || m[1].length < 2) return w;
    var core = m[1], tries = 0, out = core;
    while (out.toLowerCase() === core.toLowerCase() && tries++ < 20) {
      var chars = core.toLowerCase().split("");
      if (chars.length <= 3) { var i = Math.floor(Math.random() * (chars.length - 1)); var t = chars[i]; chars[i] = chars[i + 1]; chars[i + 1] = t; }
      else { var mid = shuffle(chars.slice(1, -1)); chars = [chars[0]].concat(mid, [chars[chars.length - 1]]); if (chars.join("") === core.toLowerCase()) chars = shuffle(core.toLowerCase().split("")); }
      out = chars.join("");
    }
    if (core[0] === core[0].toUpperCase()) out = out[0].toUpperCase() + out.slice(1);
    return out + m[2];
  }
  // shows Jumble saying a line in mixed-up words; Elex taps "Unjumble!" to fix it, then done() runs
  function jumbleSays(parent, mood, line, done) {
    var wrap = el("div", "jsay");
    var img = el("img"); img.src = IMG["j_" + mood] || IMG.jumble; img.alt = "Jumble"; img.className = "pop";
    wrap.appendChild(img);
    var bub = el("div", "jbub"); bub.appendChild(txt("span", "who", "Jumble"));
    var words = el("div", "words"), parts = line.split(" ");
    parts.forEach(function (w) {
      var mixed = jumbleWord(w), span = el("span", "w" + (mixed !== w ? " mixed" : ""));
      mixed.split("").forEach(function (ch) { span.appendChild(txt("span", "", ch)); });
      span.dataset.real = w; words.appendChild(span);
    });
    bub.appendChild(words);
    var row = el("div", "row"), ub = txt("button", "unj", "✨ Unjumble!");
    ub.type = "button";
    ub.addEventListener("click", function () {
      tone([600, 800, 1000, 1300], 0.06);
      words.querySelectorAll(".w").forEach(function (w, i) {
        setTimeout(function () {
          w.innerHTML = ""; w.classList.remove("mixed");
          w.dataset.real.split("").forEach(function (ch) { var s = txt("span", "", ch); s.style.transform = "translateY(-10px)"; w.appendChild(s); setTimeout(function () { s.style.transform = "none"; }, 20); });
        }, i * 70);
      });
      speak(line, "jumble");
      row.innerHTML = "";
      var say = txt("button", "say", "🔊"); say.setAttribute("aria-label", "Hear it again"); say.addEventListener("click", function () { speak(line, "jumble"); });
      row.appendChild(say);
      if (done) setTimeout(done, 300);
    });
    row.appendChild(ub);
    bub.appendChild(row);
    wrap.appendChild(bub);
    parent.appendChild(wrap);
    return wrap;
  }
  function fallLetters(fromEl) {
    var r = fromEl ? fromEl.getBoundingClientRect() : { left: innerWidth / 2, top: 120, width: 100 };
    "QWERTYZAXP".split("").forEach(function (ch, i) {
      var f = txt("div", "letterfall", ch);
      f.style.left = (r.left + Math.random() * r.width) + "px"; f.style.top = (r.top + 10) + "px";
      f.style.color = pick(["#e5484d", "#ffd23a", "#2fa866", "#4a90d9", "#a66bff", "#ff9a3a"]);
      f.style.animationDelay = (i * 0.08) + "s";
      document.body.appendChild(f); setTimeout(function () { f.remove(); }, 2600);
    });
  }

  // ---------- cards ----------
  var EL = { Fire: "#e0482a", Lava: "#b8361a", Water: "#2a8ad0", Plant: "#3f9a3a", Crew: "#6b5640", Trickster: "#7a4ad0", Spark: "#d9a400", Friend: "#b8763a" };
  var CARDS = {
    emberpup: { name: "Emberpup", el: "Fire", stage: "Stage 1", img: "emberpup", num: "001", fact: "Its tail flame glows brighter when it is happy." },
    flarefox: { name: "Flarefox", el: "Fire", stage: "Stage 2", img: "flarefox", num: "002", fact: "It can jump over a campfire in one leap.", how: "Win Ember Isle to evolve Emberpup" },
    blazewolf: { name: "Blazewolf", el: "Fire", stage: "Stage 3", img: "blazewolf", num: "003", fact: "Its fiery mane lights the way on dark nights.", how: "Evolves from Flarefox later" },
    sizzlet: { name: "Sizzlet", el: "Lava", stage: "Stage 1", img: "sizzlet", num: "004", fact: "It naps in warm sand and snores little puffs of smoke.", how: "Befriend the wild Sizzlet at Lava Falls" },
    lavaback: { name: "Lavaback", el: "Lava", stage: "Stage 2", img: "lavaback", num: "005", fact: "The rocks on its back are warm enough to toast bread.", how: "Cross the Lava Stones" },
    eruptor: { name: "Eruptor", el: "Lava", stage: "Stage 3", img: "eruptor", num: "006", fact: "When it stomps, the ground rumbles like a drum.", how: "Beat Jumble on Ember Isle" },
    narwee: { name: "Narwee", el: "Water", stage: "Stage 1", img: "narwee", num: "007", fact: "Its little horn glows like a night-light in dark water.", how: "Help someone stuck by the water on Dock Beach" },
    glintusk: { name: "Glintusk", el: "Water", stage: "Stage 2", img: "glintusk", num: "008", fact: "Its glowing horn can light up a whole sea cave.", how: "Narwee evolves in the Hidden Cove" },
    tidelance: { name: "Tidelance", el: "Water", stage: "Stage 3", img: "tidelance", num: "009", fact: "It can ride one giant wave all the way around an island.", how: "Evolves from Glintusk later" },
    mossbun: { name: "Mossbun", el: "Plant", stage: "Stage 1", img: "mossbun", num: "013", fact: "Its fern ears can hear a leaf fall from far away.", how: "Find the shy bunny at Whispering Pond" },
    fernhorn: { name: "Fernhorn", el: "Plant", stage: "Stage 2", img: "fernhorn", num: "014", fact: "Its little horn glows green when it feels brave.", how: "Mossbun evolves when Fernwood is fixed" },
    bloomwing: { name: "Bloomwing", el: "Plant", stage: "Stage 3", img: "bloomwing", num: "015", fact: "Its petal wings sprinkle flower sparkles when it flies.", how: "Fernhorn loves a special flower from the shop" },
    nutmeg: { name: "Nutmeg", el: "Friend", stage: "Shopkeeper", img: "nutmeg", num: "F01", fact: "She keeps one acorn in her apron for every friend she has.", crew: true, how: "Beat Jumble on Fernwood" },
    scout: { name: "Grabbager Scout", el: "Crew", stage: "Jumble's crew", img: "grab_scout", num: "C02", fact: "He tiptoes so quietly that even the birds don't hear him.", crew: true, how: "Find the Grabbager hiding on the Jungle Path" },
    grabbager: { name: "Grabbager", el: "Crew", stage: "Jumble's crew", img: "grabbager", num: "C01", fact: "It hides stolen cards inside its bag. Shh!", crew: true, how: "Check the Grabbager Crates" },
    jumble: { name: "Jumble", el: "Trickster", stage: "The Trickster", img: "jumble", num: "J01", fact: "His hat is covered in letters he took from signs.", boss: true, how: "Beat Jumble on Ember Isle" }
  };
  var PAGES = [{ id: "ember", name: "Ember Isle", cards: ["emberpup", "flarefox", "blazewolf", "sizzlet", "lavaback", "eruptor", "narwee", "glintusk", "tidelance", "grabbager", "scout", "jumble"] },
    { id: "fern", name: "Fernwood", cards: ["mossbun", "fernhorn", "bloomwing", "sporelet", "nutmeg"] },
    { id: "misty", name: "Misty Isle", cards: ["barnaby"] },
    { id: "reef", name: "Glimmer Reef", cards: ["finnip", "chompfin", "megalojaw", "jellop", "shelly", "snorkel", "bumble"] },
    { id: "thunder", name: "Thunder Cliffs", cards: ["zappip", "voltwing", "stormfang", "ramsey", "raincoat", "runner", "rumble"] }];
  function cardEl(id, shiny) {
    var c = CARDS[id], d = el("button", "tc" + (c.crew ? " crew" : "") + (c.boss ? " boss" : "") + (shiny ? " shiny" : ""));
    d.type = "button";
    var bg = c.boss ? "radial-gradient(circle at 50% 60%, #f0e0ff, #7a4ad0 80%)" : c.crew ? "radial-gradient(circle at 50% 60%, #f1e4cc, #8a7a5a 80%)" : c.el === "Lava" ? "radial-gradient(circle at 50% 55%, #fff1d6, #ffb070 55%, #e0602a 95%)" : c.el === "Water" ? "radial-gradient(circle at 50% 55%, #effcff, #8fd8f2 55%, #2a78c0 95%)" : c.el === "Plant" ? "radial-gradient(circle at 50% 55%, #f4ffe8, #a8e08a 55%, #3f8a3a 95%)" : c.el === "Friend" ? "radial-gradient(circle at 50% 55%, #fff6e3, #f0c890 60%, #b8763a 95%)" : c.el === "Spark" ? "radial-gradient(circle at 50% 55%, #fffbe0, #ffe36a 55%, #b88a00 95%)" : c.el === "Rock" ? "radial-gradient(circle at 50% 55%, #f7f2ea, #cdbca4 55%, #7a6650 95%)" : c.el === "Ice" ? "radial-gradient(circle at 50% 55%, #ffffff, #d4f1ff 55%, #3f9fd0 95%)" : "radial-gradient(circle at 50% 60%, #ffcf7a, #b8361a 78%)";
    d.innerHTML = '<div class="top"><span class="nm">' + c.name + '</span><span class="el" style="background:' + EL[c.el] + '">' + c.el + '</span></div>' +
      '<div class="art" style="background:' + bg + '"><img alt="' + c.name + '" src="' + IMG[c.img] + '"></div>' +
      '<div class="stage">' + c.stage + (shiny ? " · Shiny" : "") + '</div><div class="fact">' + c.fact + '</div><span class="num">' + c.num + '</span>' +
      (c.ph ? '<span class="ph">New picture coming</span>' : '');
    return d;
  }
  function giveCards(list, after) {
    // list: [{id, shiny}]
    var ov = overlay(), any = false;
    ov.box.appendChild(txt("h2", "", list.length > 1 ? "New cards!" : "New card!"));
    var rv = el("div", "reveal");
    list.forEach(function (it, i) {
      var had = S.cards[it.id];
      if (!had || (it.shiny && !had.shiny)) { S.cards[it.id] = { shiny: !!(it.shiny || (had && had.shiny)) }; any = true; }
      var c = cardEl(it.id, S.cards[it.id].shiny); c.style.animationDelay = (i * 0.35) + "s"; rv.appendChild(c);
    });
    save();
    ov.box.appendChild(rv);
    var names = list.map(function (it) { return CARDS[it.id].name; });
    ov.box.appendChild(txt("p", "", names.join(" and ") + (list.some(function (it) { return it.shiny; }) ? ". Shiny, because you did it with no mistakes!" : " joined your Card Book!")));
    tada(); speak("New card! " + names.join(" and ") + "!", "narr");
    var r = el("div", "row"); r.appendChild(btn("Yay!", "", function () { ov.close(); if (after) after(); })); ov.box.appendChild(r);
  }
  function cardView(id, back) {
    var have = S.cards[id], c = CARDS[id];
    var ov = overlay();
    var big = el("div", "cardbig"); var ce = cardEl(id, have && have.shiny); ce.style.width = "100%"; big.appendChild(ce); ov.box.appendChild(big);
    var r = el("div", "row");
    var sb = txt("button", "say", "🔊"); sb.setAttribute("aria-label", "Read the card"); sb.addEventListener("click", function () { speak(c.name + ". " + c.fact, "narr"); });
    r.appendChild(sb); r.appendChild(btn("Close", "quiet", function () { ov.close(); }));
    ov.box.appendChild(r);
  }

  // ---------- title ----------
  function title() {
    screen(); onTitle = true;
    var t = el("div", "title");
    t.appendChild(txt("h1", "", "Elex and the Scattered Card Book"));
    var duo = el("div", "duo");
    var a = el("img", "float"); a.src = IMG.emberpup; a.alt = "Emberpup";
    var b = el("img", "float"); b.src = IMG.j_wink; b.alt = "Jumble"; b.style.animationDelay = "-1.5s";
    duo.appendChild(a); duo.appendChild(b); t.appendChild(duo);
    t.appendChild(txt("p", "sub", S.intro ? "Welcome back, Card Keeper!" : "A storm is coming..."));
    var r = el("div", "row");
    r.appendChild(btn(S.intro ? "Continue" : "Start", "", function () { tone([500, 700], 0.08); if (S.intro) boat(); else intro(0); }));
    t.appendChild(r);
    var pl = el("div", "players");
    PLAYERS.forEach(function (p) {
      var b = txt("button", "pchip" + (p.id === CUR_P ? " on" : ""), (p.id === CUR_P ? "⭐ " : "") + p.name); b.type = "button";
      b.addEventListener("click", function () { if (p.id === CUR_P) return; flush(); CUR_P = p.id; lset(KEY + "-current", CUR_P); S = Object.assign(fresh(), lget(pkey(CUR_P)) || {}); tone([600, 800], 0.06); title(); });
      pl.appendChild(b);
    });
    var np = txt("button", "pchip add", "+ New player"); np.type = "button"; np.addEventListener("click", newPlayer); pl.appendChild(np);
    t.appendChild(pl);
    var st = txt("p", "savest", CLOUD_STATE === "on" ? "☁️ Saving to your Claude account. Progress is safe even if the app closes." : CLOUD_STATE === "checking" ? "Checking where to save…" : "⚠️ Saving on this device only. On an iPad it can be forgotten when the app closes. Sign in to Claude in this browser to keep it safe.");
    t.appendChild(st);
    app.appendChild(t);
    var g = txt("button", "gear", "⚙"); g.type = "button"; g.setAttribute("aria-label", "Parent settings"); g.addEventListener("click", parent); app.appendChild(g);
  }
  function newPlayer() {
    var ov = overlay();
    ov.box.appendChild(txt("h2", "", "New player"));
    var inp = document.createElement("input"); inp.className = "pname"; inp.maxLength = 16; inp.placeholder = "Name"; ov.box.appendChild(inp);
    var r = el("div", "row");
    r.appendChild(btn("Add", "", function () {
      var nm = inp.value.trim(); if (!nm) { inp.focus(); return; }
      flush(); var id = newId(); PLAYERS.push({ id: id, name: nm }); lset(KEY + "-players", PLAYERS); cloudPlayers();
      CUR_P = id; lset(KEY + "-current", CUR_P); S = fresh(); save(); ov.close(); title();
    }));
    r.appendChild(btn("Cancel", "quiet", function () { ov.close(); }));
    ov.box.appendChild(r); setTimeout(function () { inp.focus(); }, 50);
  }
  function parent() {
    var ov = overlay();
    ov.box.appendChild(txt("h2", "", "Parent tools"));
    ov.box.appendChild(txt("p", "", "Player: " + curName() + ". " + (CLOUD ? "Progress saves to your Claude account." : "Progress saves on this device only.")));
    var p = el("div", "parent");
    p.appendChild(btn("💾 Save now", "quiet small", function () {
      var b = this; save();
      if (!CLOUD) { b.textContent = "Saved on this device"; return; }
      b.textContent = "Saving…"; cloudSave().then(function (ok) { b.textContent = ok ? "Saved ✓" : "Couldn't reach the cloud. Saved on this device."; });
    }));
    if (PLAYERS.length > 1) p.appendChild(btn("Remove player " + curName(), "quiet small", function () {
      if (!this.dataset.sure) { this.dataset.sure = 1; this.textContent = "Tap again to remove " + curName(); return; }
      var gone = CUR_P; PLAYERS = PLAYERS.filter(function (x) { return x.id !== gone; }); lset(KEY + "-players", PLAYERS);
      try { localStorage.removeItem(pkey(gone)); } catch (e) {}
      if (CLOUD) { CLOUD.col.doc("p_" + gone).delete().catch(function () {}); cloudPlayers(); }
      CUR_P = PLAYERS[0].id; lset(KEY + "-current", CUR_P); S = Object.assign(fresh(), lget(pkey(CUR_P)) || {}); ov.close(); title();
    }));
    p.appendChild(btn("Add 50 seashells", "quiet small", function () { S.shells += 50; save(); ov.close(); title(); }));
    p.appendChild(btn("Skip the opening story", "quiet small", function () { S.intro = true; S.cards.emberpup = S.cards.emberpup || { shiny: false }; save(); ov.close(); title(); }));
    p.appendChild(btn("Finish Ember Isle", "quiet small", function () {
      S.intro = true; ["emberpup", "flarefox", "sizzlet", "lavaback", "eruptor", "grabbager", "jumble"].forEach(function (k) { S.cards[k] = S.cards[k] || { shiny: false }; });
      S.ember = { sign: { done: true }, crates: { done: true }, stones: { done: true }, boss: { done: true } }; S.emberDone = true; save(); ov.close(); title();
    }));
    p.appendChild(btn("Finish Fernwood", "quiet small", function () { finFern(); save(); ov.close(); title(); }));
    TEST_TOOLS(p, ov);
    p.appendChild(btn("Open the Hidden Cove", "quiet small", function () { S.coveOpen = true; S.tunnelLit = true; save(); ov.close(); title(); }));
    p.appendChild(btn("Start over (erase everything)", "quiet small", function () {
      if (p.dataset.sure) { S = fresh(); save(); ov.close(); title(); } else { p.dataset.sure = 1; this.textContent = "Tap again to erase everything"; }
    }));
    p.appendChild(btn("Close", "", function () { ov.close(); }));
    ov.box.appendChild(p);
  }

  // ---------- the opening story ----------
  // The boat pictures are 705 x 748. Everything placed on the boat uses those units.
  var BW = 705, BH = 748;
  // Elamons that live on the boat: one per line, shown at the highest stage Elex has
  var LINES_OWNED = { fire: ["blazewolf", "flarefox", "emberpup"], lava: ["eruptor", "lavaback", "sizzlet"], water: ["tidelance", "glintusk", "narwee"], plant: ["bloomwing", "fernhorn", "mossbun"], shroom: ["sporelet"], spark: ["stormfang", "voltwing", "zappip"], shark: ["megalojaw", "chompfin", "finnip"], jelly: ["jellop"] };
  var SWIMMERS = ["water", "shark", "jelly"]; // water Elamons swim next to the boat instead of walking on deck
  function lineCard(line) { var l = LINES_OWNED[line]; for (var i = 0; i < l.length; i++) if (S.cards[l[i]]) return l[i]; return null; }
  function crewLines(all) { return Object.keys(LINES_OWNED).filter(function (l) { return lineCard(l) && (all || SWIMMERS.indexOf(l) < 0); }); }
  function deckLine() { var c = crewLines(); return c.indexOf(S.deck) >= 0 ? S.deck : "fire"; }
  function deckMon() { return lineCard(deckLine()) || "emberpup"; }
  var DECKSIZE = { emberpup: [222, 420, 100, 105], flarefox: [214, 400, 112, 125], blazewolf: [200, 392, 140, 133], sizzlet: [218, 425, 104, 100], lavaback: [208, 410, 120, 115], eruptor: [200, 392, 136, 133], mossbun: [218, 420, 104, 105], fernhorn: [210, 400, 116, 125], bloomwing: [200, 392, 136, 133], sporelet: [216, 410, 106, 115], zappip: [206, 420, 120, 105], voltwing: [196, 396, 136, 130], stormfang: [188, 392, 150, 135] };
  function boatArt(opts) {
    opts = opts || {};
    var anchored = opts.anchored != null ? opts.anchored : !!S.anchored;
    var s = '<circle cx="487" cy="420" r="70" fill="#ffd23a" opacity=".35" class="glow"/>' +
      '<image href="' + (anchored ? IMG.boat_anchor : IMG.boat_sail) + '" x="0" y="0" width="' + BW + '" height="' + BH + '"/>';
    if (!anchored) s += S.sail ? '<image href="' + S.sail + '" x="187.5" y="193.5" width="285" height="285"/>' : '<g transform="translate(187.5,193.5) scale(.475)"><path d="' + SHAPES.sail + '" fill="#fff6e3" stroke="#c9b27a" stroke-width="6"/></g>';
    s += S.flag ? '<image href="' + S.flag + '" x="321.5" y="2.6" width="67" height="67"/>' : '<path d="M326 16 L382 30 L326 44 Z" fill="#ff7a59"/>';
    if (S.frost && S.frost.breaker) s += bladeArt();
    if (opts.pup) { var m = deckMon(), z = DECKSIZE[m] || [214, 405, 110, 115]; s += '<image href="' + IMG[m] + '" x="' + z[0] + '" y="' + z[1] + '" width="' + z[2] + '" height="' + z[3] + '"/>'; }
    return s;
  }
  function sky(dark, h) {
    h = h || 300;
    return '<defs><linearGradient id="sky' + (dark ? "d" : "") + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + (dark ? "#1a1238" : "#7fc6f0") + '"/><stop offset="1" stop-color="' + (dark ? "#3a3a6a" : "#cdeaff") + '"/></linearGradient></defs>' +
      '<rect width="400" height="' + h + '" fill="url(#sky' + (dark ? "d" : "") + ')"/>';
  }
  function sea(dark) { return sky(dark, 260); }
  function water(dark, y, h, op) {
    y = y || 196; h = h || 260;
    var w = '<g class="waves">'; for (var i = -1; i < 7; i++) w += '<path d="M' + (i * 80) + ' ' + y + ' q20 -10 40 0 t40 0" stroke="' + (dark ? "#5a6a9a" : "#bfe7ff") + '" stroke-width="3" fill="none"/>'; w += '</g>';
    return '<rect x="0" y="' + y + '" width="400" height="' + (h - y) + '" fill="' + (dark ? "#1c2c5a" : "#2f86c4") + '" opacity="' + (op || 1) + '"/>' + w;
  }
  // a whole boat scene (viewBox 0 0 400 300): sky, the boat bobbing, and water in front of the hull
  function shipScene(opts) {
    opts = opts || {};
    if (opts.storm) return '<image href="' + IMG.storm_bg + '" x="0" y="0" width="400" height="300" preserveAspectRatio="xMidYMid slice"/>' + (opts.behind || "") +
      '<g transform="translate(14,62) scale(.29)"><g class="bob">' + boatArt(opts) + '</g></g>' + '<rect x="0" y="246" width="400" height="54" fill="#1c2c5a" opacity=".55"/>' + water(true, 246, 300, .35);
    var s = sky(opts.dark) + (opts.dark ? "" : '<circle cx="345" cy="44" r="20" fill="#ffd23a"/><g opacity=".9"><ellipse cx="300" cy="84" rx="30" ry="10" fill="#fff"/><ellipse cx="56" cy="60" rx="26" ry="8" fill="#fff"/></g>') + (opts.behind || "");
    s += '<g transform="translate(73,8) scale(.36)"><g class="bob">' + boatArt(opts) + '</g></g>';
    var sw = opts.pup && lineCard("water");
    if (sw) { var big = { narwee: 48, glintusk: 64, tidelance: 72 }[sw]; s += '<g class="bob swim" style="animation-delay:-1.2s"><image href="' + IMG[sw] + '" x="' + (34 - big / 2) + '" y="' + (250 - big) + '" width="' + big + '" height="' + big + '" preserveAspectRatio="xMidYMax meet"/></g>'; }
    var sk = opts.pup && lineCard("shark");
    if (sk) { var bg2 = { finnip: 46, chompfin: 62, megalojaw: 72 }[sk]; s += '<g class="bob swim" style="animation-delay:-.4s"><image href="' + IMG[sk] + '" x="' + (364 - bg2 / 2) + '" y="' + (262 - bg2) + '" width="' + bg2 + '" height="' + bg2 + '" preserveAspectRatio="xMidYMax meet"/></g>'; }
    var kk = opts.pup && lineCard("kraken");
    if (kk) s += '<g class="bob swim" style="animation-delay:-2s"><image href="' + IMG.krakit + '" x="' + (sk ? 292 : 330) + '" y="198" width="42" height="40"/></g>';
    s += water(opts.dark, 232, 300, .9);
    return s;
  }
  function intro(step) {
    screen();
    var panel = el("div", "panel"), story;
    app.appendChild(panel);
    function next(label, fn) { var r = el("div", "row"); r.appendChild(btn(label || "Next", "", fn)); app.appendChild(r); return r; }
    if (step === 0) {
      panel.innerHTML = '<svg viewBox="0 0 400 300" role="img" aria-label="Elex\'s boat on a calm sea">' + shipScene({ anchored: false }) + '</svg>';
      story = "This is Elex. He is the Card Keeper. His boat carries the Great Elamon Card Book, with a card for every Elamon.";
      app.appendChild(storyBox(story, "narr")); speak(story, "narr");
      next("Next", function () { intro(1); });
    } else if (step === 1) {
      panel.innerHTML = '<svg viewBox="0 0 400 300" role="img" aria-label="Jumble appears">' + shipScene({ storm: true, anchored: false }) + '</svg>';
      var sp = el("div"); app.appendChild(sp);
      app.appendChild(txt("p", "hint", "Jumble talks in mixed-up words. Tap Unjumble to fix them!"));
      speak("Uh oh. Someone is coming.", "narr");
      jumbleSays(sp, "wink", "Hello, Elex! My name is Jumble! I want that Card Book!", function () {
        setTimeout(function () { next("Uh oh!", function () { intro(2); }); }, 600);
      });
    } else if (step === 2) {
      var cards = ""; for (var i = 0; i < 14; i++) cards += '<g class="cfly" style="--dx:' + (Math.random() * 520 - 260) + 'px;--dy:' + (-Math.random() * 260 - 40) + 'px;--rot:' + (Math.random() * 900 - 450) + 'deg;transform-box:fill-box;transform-origin:center"><rect x="' + (148 + Math.random() * 20) + '" y="' + (176 + Math.random() * 12) + '" width="16" height="22" rx="2" fill="' + pick(["#ffd23a", "#f5c542", "#ffe08a", "#e8b81a"]) + '" stroke="#fff6c9" stroke-width="1.5"/></g>';
      panel.innerHTML = '<svg viewBox="0 0 400 300" role="img" aria-label="The storm blows the cards away">' +
        shipScene({ storm: true, anchored: false }) +
        cards + '<rect class="lightning" width="400" height="300" fill="#fff" opacity="0"/></svg>';
      var img = el("img", "pop"); img.src = IMG.j_cheer; img.alt = "Jumble casting the storm"; img.style.cssText = "position:absolute;right:1%;top:3%;width:27%;filter:drop-shadow(0 6px 8px #0008)";
      panel.appendChild(img);
      story = "Jumble waves his staff. A giant storm blows the cards out of the book and scatters them across the Scattered Isles!";
      app.appendChild(storyBox(story, "narr"));
      tone([120, 90, 70], 0.25);
      setTimeout(function () {
        var l = panel.querySelector(".lightning"); l.classList.add("flash"); tone([1600, 200], 0.08);
        panel.querySelectorAll(".cfly").forEach(function (c, i) { c.style.animationDelay = (i * 0.05) + "s"; c.classList.add("spinout"); });
        speak(story, "narr");
      }, 500);
      next("Next", function () { intro(3); });
    } else if (step === 3) {
      panel.innerHTML = '<svg viewBox="0 0 400 260" role="img" aria-label="One card is left">' + sea(false) + water(false, 210) + '</svg>';
      var holder = el("div"); holder.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center";
      var c = cardEl("emberpup", false); c.style.width = "34%"; c.classList.add("glow"); holder.appendChild(c); panel.appendChild(holder);
      story = "When the storm clears, one card is still in Elex's hand. Tap the card!";
      app.appendChild(storyBox(story, "narr")); speak(story, "narr");
      c.addEventListener("click", function () {
        if (c.dataset.done) return; c.dataset.done = 1;
        tone([500, 700, 900, 1200], 0.08);
        holder.innerHTML = "";
        var pup = el("img", "pop"); pup.src = IMG.emberpup; pup.alt = "Emberpup"; pup.style.cssText = "width:46%;filter:drop-shadow(0 8px 10px #0006)";
        holder.appendChild(pup);
        S.cards.emberpup = { shiny: false }; save();
        setTimeout(function () { speak("Emberpup!", "pup"); }, 300);
        app.querySelector(".story p").textContent = "Emberpup hops right out of the card! \"Let's find the other cards, Elex!\"";
        next("Set sail!", function () { S.intro = true; save(); boat(); });
      });
    }
  }

  // ---------- the boat ----------
  function boat() {
    screen();
    var wander = null, crew = crewLines();
    if (crew.length > 1 && Math.random() < 0.3) { var others = crew.filter(function (l) { return l !== deckLine(); }); S.deck = pick(others); save(); wander = CARDS[lineCard(S.deck)].name + " came out to say hi!"; }
    topbar("Elex's Boat", title, "Title");
    var sc = el("div", "scene");
    sc.innerHTML = '<svg viewBox="0 0 400 300" role="img" aria-label="Elex\'s boat">' + shipScene({ pup: true }) +
      '<g class="hits">' +
      '<rect data-act="book" x="222" y="138" width="56" height="44" fill="transparent"/>' +
      (S.anchored ? '' : '<rect data-act="sail" x="156" y="86" width="72" height="72" fill="transparent"/>') +
      '<rect data-act="map" x="166" y="38" width="46" height="34" fill="transparent"/>' +
      '<rect data-act="flag" x="184" y="2" width="36" height="32" fill="transparent"/>' +
      '<rect data-act="cabin" x="84" y="108" width="68" height="64" fill="transparent"/>' +
      '<rect data-act="pup" x="148" y="152" width="46" height="48" fill="transparent"/>' +
      '<rect data-act="fox" x="284" y="156" width="40" height="56" fill="transparent"/>' +
      (lineCard("water") ? '<rect data-act="swim" x="0" y="180" width="68" height="80" fill="transparent"/>' : '') +
      (lineCard("shark") ? '<rect data-act="shark" x="330" y="190" width="70" height="70" fill="transparent"/>' : '') +
      (lineCard("kraken") ? '<rect data-act="krakit" x="' + (lineCard("shark") ? 290 : 328) + '" y="194" width="46" height="46" fill="transparent"/>' : '') +
      (S.anchored ? '<rect data-act="fish" x="98" y="176" width="30" height="110" fill="transparent"/>' : '') +
      '</g><g class="fx"></g></svg>';
    app.appendChild(sc);
    var svg = sc.querySelector("svg");
    svg.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-act]"); if (!t) return;
      var a = t.getAttribute("data-act");
      if (a === "book") cardBook();
      else if (a === "sail") workshop("sail");
      else if (a === "flag") workshop("flag");
      else if (a === "map") seaMap();
      else if (a === "pup") { tone([700, 1000], 0.08); speak(deckLine() === "fire" ? pick(["Arf! Let's go!", "Where to next, Elex?", "I smell an island!"]) : pick(["The sun feels warm up here!", "Hi, Elex!", "Is it my turn to steer?"]), "pup"); }
      else if (a === "fox") { tone([900, 1200], 0.06); speak(pick(["Ahoy! I'm the boat's lucky fox!", "Full speed ahead!", "I see an island!"]), "pup"); }
      else if (a === "cabin") { tone([500, 400], 0.08); cabin(); }
      else if (a === "swim") { tone([600, 900, 1200], 0.06); var wn = CARDS[lineCard("water")].name; speak(wn + ": " + pick(["Splash! I'll swim right here next to the boat!", "The water is perfect today!", "Race you to the next island!", "Look, I can blow bubbles!"]), "pup"); toast(wn + " is swimming next to the boat!"); }
      else if (a === "fish") { tone([500, 700], 0.06); fishing(); }
      else if (a === "krakit") { tone([700, 1000, 1300], 0.06); speak("Krakit: " + pick(["Hi hi hi! I'm swimming!", "Ooh! Is that something SHINY down there?", "Krakit is the best helper! Right, Elex?", "Splish! I'm keeping my coin safe!"]), "pup"); toast("Krakit is swimming next to the boat!"); }
      else if (a === "shark") { tone([500, 800, 1100], 0.06); var sn = CARDS[lineCard("shark")].name; speak(sn + ": " + pick(["Chomp chomp! Just kidding!", "I'm the fastest swimmer in the sea!", "Can we go back to the reef soon?"]), "pup"); toast(sn + " is swimming next to the boat!"); }
    });
    var msg = txt("p", "hint", wander || (S.anchored ? "The anchor is down. Tap the fishing rod to go fishing, or raise the anchor to sail." : "Tap the sail to paint it. Tap the cabin to go inside."));
    if (wander) setTimeout(function () { speak(wander, "narr"); }, 300);
    app.appendChild(msg);
    function toast(t) { msg.textContent = t; }
    var bb = el("div", "big-buttons");
    [["🗺️", "Sail to an island", seaMap], ["🎣", "Go fishing", function () { if (!S.anchored) { S.anchored = true; save(); } fishing(); }], ["📖", "Card Book", cardBook], ["🎨", "Sail Workshop", function () { workshop("sail"); }]].forEach(function (b) {
      var x = el("button", "bigb", '<span class="ic">' + b[0] + '</span>'); x.type = "button"; x.appendChild(txt("span", "", b[1])); x.addEventListener("click", function () { tone([600], 0.05); b[2](); }); bb.appendChild(x);
    });
    app.appendChild(bb);
    var ar = el("div", "row");
    ar.appendChild(btn(S.anchored ? "⛵ Raise the anchor" : "⚓ Drop the anchor", "quiet small", function () {
      S.anchored = !S.anchored; save(); tone(S.anchored ? [300, 200, 150] : [400, 600, 800], 0.1);
      speak(S.anchored ? "Anchor down! Time to rest." : "Anchor up! Let's sail!", "narr"); boat();
    }));
    app.appendChild(ar);
    var got = Object.keys(S.cards).length;
    app.appendChild(txt("p", "hint", "Cards found: " + got + " · Seashells: " + S.shells));
  }

  // ---------- the cabin ----------
  // the cabin picture is 1376 x 768; spots below use those units
  var CABIN_SPOTS = [[715, 735, 230], [800, 500, 170], [150, 660, 185], [1110, 745, 175], [345, 705, 170]];
  function cabin() {
    screen();
    topbar("The Cabin", boat, "Deck");
    var crew = crewLines().filter(function (l) { return l !== deckLine(); });
    var s = '<svg viewBox="0 0 1376 768" role="img" aria-label="Inside the cabin"><image href="' + IMG.cabin + '" x="0" y="0" width="1376" height="768"/>' +
      '<rect class="lampglow" x="0" y="0" width="1376" height="768" fill="#ffb84a" opacity="0" pointer-events="none"/>' +
      '<g class="hits">' +
      '<rect data-act="door" x="70" y="90" width="300" height="140" fill="transparent"/><rect data-act="door" x="70" y="400" width="300" height="230" fill="transparent"/>' +
      '<ellipse data-act="window" cx="257" cy="318" rx="70" ry="85" fill="transparent"/>' +
      '<rect data-act="ladder" x="830" y="20" width="140" height="150" fill="transparent"/><rect data-act="ladder" x="830" y="330" width="140" height="110" fill="transparent"/>' +
      '<ellipse data-act="window2" cx="920" cy="245" rx="85" ry="85" fill="transparent"/>' +
      '<rect data-act="lantern" x="410" y="125" width="95" height="150" fill="transparent"/>' +
      '<rect data-act="rod" x="400" y="290" width="48" height="370" fill="transparent"/>' +
      '<rect data-act="stove" x="452" y="400" width="170" height="245" fill="transparent"/>' +
      '<rect data-act="hammock" x="600" y="410" width="400" height="120" fill="transparent"/>' +
      '<rect data-act="book" x="975" y="360" width="280" height="180" fill="transparent"/>' +
      '<rect data-act="map" x="1225" y="265" width="110" height="220" fill="transparent"/>' +
      '<rect data-act="crate" x="0" y="640" width="305" height="128" fill="transparent"/>' +
      '</g><g class="crew"></g><g class="fx"></g></svg>';
    var sc = el("div", "scene", s); app.appendChild(sc);
    var svg = sc.querySelector("svg"), crewG = svg.querySelector(".crew");
    crew.forEach(function (line, i) {
      var id = lineCard(line), p = CABIN_SPOTS[i % CABIN_SPOTS.length], w = p[2];
      var g = document.createElementNS("http://www.w3.org/2000/svg", "g");
      g.setAttribute("data-act", "mon"); g.setAttribute("data-line", line); g.setAttribute("class", "tap");
      g.innerHTML = '<image href="' + IMG[id] + '" x="' + (p[0] - w / 2) + '" y="' + (p[1] - w) + '" width="' + w + '" height="' + w + '"/>';
      crewG.appendChild(g);
    });
    var msg = txt("p", "hint", crew.length ? "Tap an Elamon to bring it out on deck. Tap things in the cabin!" : "Your Elamons will hang out in here as you find more of them!");
    app.appendChild(msg);
    var row = el("div", "row"); app.appendChild(row);
    var lampOn = false;
    function say(t, who) { msg.textContent = t; speak(t, who || "narr"); }
    svg.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-act]"); if (!t) return;
      var a = t.getAttribute("data-act");
      row.innerHTML = "";
      if (a === "mon") {
        var line = t.getAttribute("data-line"), name = CARDS[lineCard(line)].name;
        t.classList.remove("hop"); void t.getBoundingClientRect(); t.classList.add("hop"); tone([700, 1000], 0.08);
        say(name + " is hanging out in the cabin.", "narr");
        row.appendChild(btn("Take " + name + " out on deck", "", function () { S.deck = line; save(); tone([500, 700, 900], 0.08); speak(name + " is going out on deck!", "narr"); boat(); }));
      }
      else if (a === "door" || a === "ladder") { tone([400, 600], 0.06); boat(); }
      else if (a === "book") cardBook();
      else if (a === "map") seaMap();
      else if (a === "lantern") { lampOn = !lampOn; svg.querySelector(".lampglow").setAttribute("opacity", lampOn ? ".18" : "0"); tone(lampOn ? [900, 1200] : [600, 400], 0.06); say(lampOn ? "Cozy!" : "Lights down."); }
      else if (a === "window" || a === "window2") say(pick(["The sea is so blue today!", "Was that a fish?", "I can see waves out there!"]));
      else if (a === "hammock") say(crew.length ? "Zzz... the hammock is perfect for a nap." : "The hammock is waiting for a sleepy Elamon.");
      else if (a === "stove") say("The kettle is warm. The kitchen is coming soon!");
      else if (a === "rod") say("Fishing is coming soon!");
      else if (a === "crate") say("An empty crate. Maybe for treasure later!");
    });
    if (!S.cabinSeen) { S.cabinSeen = true; save(); speak("Welcome to the cabin! This is where your Elamons hang out.", "narr"); }
  }

  // ---------- the Card Book ----------
  function cardBook(pi) {
    pi = pi || 0; screen();
    topbar("Card Book");
    var total = PAGES[pi].cards.length, have = PAGES[pi].cards.filter(function (c) { return S.cards[c]; }).length;
    app.appendChild(txt("p", "count", "You have " + have + " of " + total + " cards on this page. More islands, more pages!"));
    var tabs = el("div", "pages");
    PAGES.forEach(function (pg, i) { var b = txt("button", "", pg.name); b.type = "button"; b.setAttribute("aria-pressed", i === pi ? "true" : "false"); b.addEventListener("click", function () { cardBook(i); }); tabs.appendChild(b); });
    ["Foggy Hollow"].forEach(function (n) { var b = txt("button", "", "🔒 " + n); b.disabled = true; b.style.opacity = .5; tabs.appendChild(b); });
    app.appendChild(tabs);
    var bind = el("div", "binder");
    PAGES[pi].cards.forEach(function (id) {
      if (S.cards[id]) { var c = cardEl(id, S.cards[id].shiny); c.addEventListener("click", function () { cardView(id); }); bind.appendChild(c); }
      else { var s = el("div", "slot", '<img alt="" src="' + IMG[CARDS[id].img] + '">'); s.appendChild(txt("span", "", CARDS[id].how || "?")); bind.appendChild(s); }
    });
    app.appendChild(bind);
    app.appendChild(txt("p", "hint", "Tap a card to read it. Shiny cards come from doing a puzzle with no mistakes."));
  }

  // ---------- Sail Workshop ----------
  var SHAPES = { sail: "M120 70 Q300 95 480 70 Q520 300 495 545 Q300 575 105 545 Q80 300 120 70 Z", flag: "M40 120 L560 120 L560 480 L40 480 Z" };
  function workshop(which) {
    screen();
    topbar("Sail Workshop");
    var tabs = el("div", "tabs");
    [["sail", "⛵ Sail"], ["flag", "🚩 Flag"]].forEach(function (t) { var b = txt("button", "", t[1]); b.type = "button"; b.setAttribute("aria-pressed", t[0] === which ? "true" : "false"); b.addEventListener("click", function () { workshop(t[0]); }); tabs.appendChild(b); });
    app.appendChild(tabs);
    var ws = el("div", "ws"), L = el("div", "wsl"), Rr = el("div", "wsr");
    ws.appendChild(L); ws.appendChild(Rr); app.appendChild(ws);
    var wrap = el("div", "wscanvas"), cv = el("canvas"); cv.width = 600; cv.height = 600; cv.setAttribute("aria-label", "Drawing area"); wrap.appendChild(cv); L.appendChild(wrap);
    var ctx = cv.getContext("2d"), W = 600, H = 600, D = SHAPES[which], SH = new Path2D(D), CLOTH = which === "sail" ? "#fff6e3" : "#ffffff";
    var ov = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    ov.setAttribute("viewBox", "0 0 600 600"); ov.style.cssText = "position:absolute;inset:6px;width:calc(100% - 12px);height:calc(100% - 12px);pointer-events:none";
    ov.innerHTML = '<path d="' + D + '" fill="none" stroke="#c9b27a" stroke-width="6" stroke-linejoin="round"/>' + (which === "sail" ? '<path d="M70 64 L530 64" stroke="#6e4220" stroke-width="20" stroke-linecap="round"/>' : '<path d="M40 100 L40 580" stroke="#6e4220" stroke-width="12"/>');
    wrap.appendChild(ov);
    var T = { tool: "brush", color: "#e5484d", stamp: "star", special: null }, undo = [], hue = 0, last = null, drawing = false;
    function base() { ctx.save(); ctx.clip(SH); ctx.fillStyle = CLOTH; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    base();
    if (S[which]) { var im = new Image(); im.onload = function () { ctx.drawImage(im, 0, 0, W, H); }; im.src = S[which]; }
    function snap() { undo.push(ctx.getImageData(0, 0, W, H)); if (undo.length > 20) undo.shift(); }
    function col() { if (T.special === "rainbow") { hue = (hue + 5) % 360; return "hsl(" + hue + ",90%,55%)"; } return T.color; }
    function pos(e) { var r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; }
    function seg(a, b) {
      ctx.save(); ctx.clip(SH); ctx.lineCap = "round"; ctx.lineJoin = "round";
      ctx.lineWidth = T.tool === "thick" ? 30 : T.tool === "eraser" ? 34 : 12;
      ctx.strokeStyle = T.tool === "eraser" ? CLOTH : col();
      if (T.special === "glow" && T.tool !== "eraser") { ctx.shadowColor = T.color; ctx.shadowBlur = 22; }
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      if (T.special === "glitter" && T.tool !== "eraser") { ctx.shadowBlur = 0; for (var i = 0; i < 4; i++) { ctx.fillStyle = Math.random() < .5 ? "#fff" : "#ffd23a"; ctx.beginPath(); ctx.arc(b.x + (Math.random() - .5) * 34, b.y + (Math.random() - .5) * 34, 1.5 + Math.random() * 2.5, 0, 7); ctx.fill(); } }
      ctx.restore();
    }
    var STAMPS = {
      star: { cost: 0, label: "Star", draw: function (c) { c.beginPath(); for (var i = 0; i < 10; i++) { var r = i % 2 ? 14 : 34, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); } },
      heart: { cost: 0, label: "Heart", draw: function (c) { c.fill(new Path2D("M0 28 C-48 -6 -34 -46 0 -22 C34 -46 48 -6 0 28 Z")); } },
      circle: { cost: 0, label: "Circle", draw: function (c) { c.beginPath(); c.arc(0, 0, 28, 0, 7); c.fill(); } },
      bolt: { cost: 0, label: "Bolt", draw: function (c) { c.fill(new Path2D("M9 -42 L-20 6 L0 6 L-9 42 L22 -9 L3 -9 Z")); } },
      paw: { cost: 5, label: "Paw", draw: function (c) { c.beginPath(); c.ellipse(0, 10, 18, 15, 0, 0, 7); c.fill(); [[-22, -10], [-8, -22], [8, -22], [22, -10]].forEach(function (p) { c.beginPath(); c.ellipse(p[0], p[1], 7, 9, 0, 0, 7); c.fill(); }); } },
      anchor: { cost: 5, label: "Anchor", draw: function (c) { c.lineWidth = 8; c.lineCap = "round"; c.beginPath(); c.arc(0, -28, 7, 0, 7); c.moveTo(0, -21); c.lineTo(0, 30); c.moveTo(-14, -10); c.lineTo(14, -10); c.moveTo(-26, 12); c.quadraticCurveTo(-24, 34, 0, 32); c.quadraticCurveTo(24, 34, 26, 12); c.stroke(); } },
      flame: { cost: 5, label: "Flame", draw: function (c) { c.fill(new Path2D("M0 -40 Q22 -14 14 12 Q8 34 0 36 Q-8 34 -14 12 Q-22 -14 0 -40 Z")); } },
      wave: { cost: 5, label: "Wave", draw: function (c) { c.lineWidth = 9; c.lineCap = "round"; c.stroke(new Path2D("M-40 0 q10 -16 20 0 t20 0 t20 0 t20 0")); } }
    };
    function stampAt(p) { ctx.save(); ctx.clip(SH); ctx.translate(p.x, p.y); ctx.rotate((Math.random() - .5) * .4); var c = col(); ctx.fillStyle = c; ctx.strokeStyle = c; if (T.special === "glow") { ctx.shadowColor = T.color; ctx.shadowBlur = 24; } STAMPS[T.stamp].draw(ctx); ctx.restore(); }
    function fillAll() {
      ctx.save(); ctx.clip(SH);
      if (T.special === "rainbow") { var g = ctx.createLinearGradient(0, 30, 0, 560); ["#e5484d", "#ff9a3a", "#ffd23a", "#2fa866", "#4a90d9", "#a66bff"].forEach(function (c, i) { g.addColorStop(i / 5, c); }); ctx.fillStyle = g; }
      else ctx.fillStyle = T.color;
      ctx.fillRect(0, 0, W, H); ctx.restore();
    }
    var saveT = null;
    function store() { clearTimeout(saveT); saveT = setTimeout(function () { S[which] = cv.toDataURL("image/png"); save(); paintPreview(); }, 250); }
    cv.addEventListener("pointerdown", function (e) {
      e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
      snap(); var p = pos(e);
      if (T.tool === "fill") { fillAll(); tone([400, 600], 0.05); store(); return; }
      if (T.tool === "stamp") { stampAt(p); tone([800], 0.04); store(); return; }
      drawing = true; last = p; seg(p, { x: p.x + .1, y: p.y + .1 });
    });
    cv.addEventListener("pointermove", function (e) { if (!drawing) return; var p = pos(e); seg(last, p); last = p; });
    function end() { if (drawing) { drawing = false; store(); } }
    cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);

    function mk(parent, html, cls, fn) { var b = el("button", cls, html); b.type = "button"; b.addEventListener("click", fn); parent.appendChild(b); return b; }
    var tools = el("div", "wrow"), stamps = el("div", "wrow"); L.appendChild(tools); L.appendChild(stamps);
    function clearPressed() { tools.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", "false"); }); stamps.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", "false"); }); }
    [["brush", "✏️ Brush"], ["thick", "🖌️ Big brush"], ["fill", "🪣 Fill"], ["eraser", "🧽 Eraser"]].forEach(function (t, i) {
      var b = mk(tools, t[1], "tool", function () { T.tool = t[0]; clearPressed(); b.setAttribute("aria-pressed", "true"); });
      if (!i) b.setAttribute("aria-pressed", "true");
    });
    Object.keys(STAMPS).forEach(function (k) {
      var st = STAMPS[k], ic = el("canvas"); ic.width = 44; ic.height = 44; ic.style.cssText = "width:22px;height:22px";
      var c2 = ic.getContext("2d"); c2.translate(22, 22); c2.scale(.45, .45); c2.fillStyle = "#ffd23a"; c2.strokeStyle = "#ffd23a"; st.draw(c2);
      var unlocked = !st.cost || S.unlocked["stamp_" + k];
      var b = mk(stamps, "", "tool", function () {
        if (st.cost && !S.unlocked["stamp_" + k]) return buy("stamp_" + k, st.label + " stamp", st.cost, function () { workshop(which); });
        T.tool = "stamp"; T.stamp = k; clearPressed(); b.setAttribute("aria-pressed", "true");
      });
      b.appendChild(ic); b.appendChild(document.createTextNode(st.label + (unlocked ? "" : " 🐚" + st.cost)));
      b.setAttribute("aria-label", st.label + " stamp" + (unlocked ? "" : ", costs " + st.cost + " seashells"));
    });
    var colors = el("div", "wrow"); Rr.appendChild(colors);
    ["#e5484d", "#ff9a3a", "#ffd23a", "#2fa866", "#4a90d9", "#a66bff", "#ff9ac0", "#2b1d12", "#ffffff"].forEach(function (c, i) {
      var b = mk(colors, "", "sw", function () { T.color = c; colors.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); }); });
      b.style.background = c; b.setAttribute("aria-label", "Color"); if (!i) b.setAttribute("aria-pressed", "true");
    });
    var sp = el("div", "wrow"); Rr.appendChild(sp);
    [["rainbow", "🌈 Rainbow", 10], ["glitter", "✨ Glitter", 10], ["glow", "💡 Glow", 15]].forEach(function (s) {
      var owned = S.unlocked["paint_" + s[0]];
      var b = mk(sp, s[1] + (owned ? "" : '<span class="price">🐚' + s[2] + '</span>'), "special", function () {
        if (!S.unlocked["paint_" + s[0]]) return buy("paint_" + s[0], s[1].replace(/^\S+ /, "") + " paint", s[2], function () { workshop(which); });
        T.special = T.special === s[0] ? null : s[0];
        sp.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", "false"); });
        if (T.special) b.setAttribute("aria-pressed", "true");
      });
    });
    var ur = el("div", "wrow"); Rr.appendChild(ur);
    mk(ur, "↶ Undo", "tool", function () { var d = undo.pop(); if (d) { ctx.putImageData(d, 0, 0); store(); } });
    mk(ur, "Clear", "tool", function () { snap(); ctx.clearRect(0, 0, W, H); base(); store(); });
    var prev = el("div", "scene"); Rr.appendChild(prev);
    function paintPreview() {
      prev.innerHTML = '<svg viewBox="0 0 400 300" role="img" aria-label="Your boat">' + shipScene({ pup: true, anchored: false }) + '</svg>';
    }
    paintPreview();
    var done = el("div", "row"); done.appendChild(btn("Done", "", function () { S[which] = cv.toDataURL("image/png"); save(); boat(); })); app.appendChild(done);
    speak(which === "sail" ? "Paint your sail! Draw with your finger, or use stamps." : "Paint your flag!", "narr");
  }
  function buy(key, label, cost, after) {
    var ov = overlay();
    ov.box.appendChild(txt("h2", "", label));
    if (S.shells >= cost) {
      ov.box.appendChild(txt("p", "", "Use " + cost + " seashells to unlock it? You have " + S.shells + "."));
      var r = el("div", "row");
      r.appendChild(btn("Yes, unlock it!", "", function () { S.shells -= cost; S.unlocked[key] = true; save(); tada(); ov.close(); after(); }));
      r.appendChild(btn("Not now", "quiet", function () { ov.close(); }));
      ov.box.appendChild(r);
      speak("Use " + cost + " seashells?", "narr");
    } else {
      ov.box.appendChild(txt("p", "", "It costs " + cost + " seashells. You have " + S.shells + ". You need " + (cost - S.shells) + " more. Solve puzzles on the islands to find more!"));
      var r2 = el("div", "row"); r2.appendChild(btn("OK", "", function () { ov.close(); })); ov.box.appendChild(r2);
      speak("You need " + (cost - S.shells) + " more seashells.", "narr");
    }
  }

  // ---------- the sea map ----------
  function seaMap() {
    screen();
    topbar("The Scattered Isles");
    var m = '<svg viewBox="0 0 400 260" role="img" aria-label="Map of the Scattered Isles"><defs><radialGradient id="seaR"><stop offset="0" stop-color="#2f86c4"/><stop offset="1" stop-color="#164a6e"/></radialGradient></defs><rect width="400" height="260" fill="url(#seaR)"/>';
    for (var i = 0; i < 26; i++) m += '<path d="M' + ((i * 61) % 380 + 10) + ' ' + ((i * 37) % 240 + 10) + ' q5 -4 10 0 q5 4 10 0" stroke="#7fd1ff" stroke-width="1.4" fill="none" opacity=".5"/>';
    function isle(id, x, y, r, col, peak, name, locked) {
      var s = '<g data-isle="' + id + '" class="tap"' + (locked ? ' opacity=".55"' : '') + '><ellipse cx="' + x + '" cy="' + (y + 4) + '" rx="' + (r + 8) + '" ry="' + (r * .6 + 6) + '" fill="#f3e0a8"/><ellipse cx="' + x + '" cy="' + y + '" rx="' + r + '" ry="' + r * .6 + '" fill="' + col + '"/>' + (peak || "");
      s += '<text x="' + x + '" y="' + (y + r * .6 + 20) + '" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="11" fill="#fff" stroke="#0f3550" stroke-width="3" paint-order="stroke">' + (locked ? "🔒 " : "") + name + '</text>';
      if ((id === "ember" && S.emberDone) || (id === "fern" && S.fernDone) || (id === "thunder" && S.thunderDone) || (id === "misty" && S.subDone) || (id === "frost" && S.frostDone)) s += '<circle cx="' + (x + r) + '" cy="' + (y - r * .5) + '" r="9" fill="#2fa866" stroke="#fff" stroke-width="2"/><path d="M' + (x + r - 4) + ' ' + (y - r * .5) + ' l3 3 l6 -6" stroke="#fff" stroke-width="2.4" fill="none"/>';
      return s + '<ellipse cx="' + x + '" cy="' + y + '" rx="' + (r + 14) + '" ry="' + (r * .6 + 22) + '" fill="transparent"/></g>';
    }
    m += '<path d="M64 176 Q120 136 170 176 Q236 214 300 172 Q350 140 330 92 Q300 50 230 60 Q160 60 120 92" stroke="#fff" stroke-width="2" stroke-dasharray="6 6" fill="none" opacity=".6"/>';
    m += isle("ember", 64, 168, 30, "#7a4a30", '<path d="M50 168 L64 144 L78 168 Z" fill="#5e3a1f"/><path d="M60 148 q4 -10 8 0" fill="#ff7a1a"/>', "Ember Isle", false);
    m += isle("fern", 170, 172, 28, "#3f8a3a", '<circle cx="160" cy="164" r="8" fill="#2f7a2a"/><circle cx="176" cy="160" r="9" fill="#2f7a2a"/>', "Fernwood", !S.emberDone);
    var reefOpen = !!S.subDone;
    m += '<g data-isle="reef" class="tap"' + (reefOpen ? '' : ' opacity=".6"') + '><ellipse cx="236" cy="238" rx="44" ry="12" fill="' + (reefOpen ? '#7fe3ff33' : 'transparent') + '" stroke="#bff4ff" stroke-width="2" stroke-dasharray="4 4"/><text x="236" y="242" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="10" fill="#bff4ff" stroke="#0f3550" stroke-width="2.5" paint-order="stroke">' + (reefOpen ? "🫧 " : "🔒 ") + 'Glimmer Reef</text>' + (S.reefDone ? '<circle cx="282" cy="230" r="8" fill="#2fa866" stroke="#fff" stroke-width="2"/><path d="M278 230 l3 3 l6 -6" stroke="#fff" stroke-width="2.4" fill="none"/>' : '') + '</g>';
    m += isle("frost", 300, 172, 26, "#e6f6ff", '<path d="M290 172 L300 154 L310 172 Z" fill="#bfe0f0"/>', "Frostcap", !S.thunderDone);
    if (S.thunderDone && !(S.frost && S.frost.breaker)) m += '<path d="M268 196 q32 -10 64 0" stroke="#e9f8ff" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9" pointer-events="none"/>';
    if (S.frost && S.frost.story) m += '<g data-isle="kraken" class="tap"><g transform="translate(352,214)"><circle r="17" fill="#0b3550" opacity=".55"/><path class="spin" d="M0 0 m-13 0 a13 13 0 1 0 26 0 a9 9 0 1 0 -18 0 a5 5 0 1 0 10 0" stroke="#7ff3ff" stroke-width="2.4" fill="none"/></g><text x="352" y="244" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="9.5" fill="#bff4ff" stroke="#0f3550" stroke-width="2.5" paint-order="stroke">🐙 Kraken\'s Deep</text><circle cx="352" cy="220" r="26" fill="transparent"/></g>';
    m += isle("thunder", 334, 92, 26, "#8a8aa0", '<path d="M326 88 L340 78 L332 90 L344 86" stroke="#ffe14d" stroke-width="2.5" fill="none"/>', "Thunder Cliffs", !S.fernDone);
    m += isle("fog", 230, 64, 26, "#4a3a6a", '<ellipse cx="230" cy="60" rx="34" ry="10" fill="#c9bde8" opacity=".6"/>', "Foggy Hollow", true);
    if (S.map) m += '<g class="mistisle">' + isle("misty", 40, 52, 20, "#6aa088", '<path d="M36 50 L40 34 L44 50 Z" fill="#f4f0e0"/><rect x="38" y="30" width="4" height="5" fill="#e5484d"/>', "Misty Isle", false) + '<ellipse cx="40" cy="58" rx="36" ry="9" fill="#eef6f8" opacity=".55" class="mistdrift" pointer-events="none"/></g>';
    m += '<g data-isle="tower" class="tap" opacity=".7" transform="translate(120,84)"><circle r="40" fill="#3a2a5a" opacity=".55"/><path d="M0 0 m-30 0 a30 30 0 1 0 60 0 a22 22 0 1 0 -44 0 a14 14 0 1 0 28 0 a6 6 0 1 0 -12 0" stroke="#c9bde8" stroke-width="3" fill="none"/><rect x="-7" y="-26" width="14" height="30" fill="#5e3a8a"/><path d="M-10 -26 L0 -38 L10 -26 Z" fill="#a66bff"/><text y="54" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="11" fill="#fff" stroke="#0f3550" stroke-width="3" paint-order="stroke">🔒 Jumble\'s Tower</text></g>';
    m += '<g class="myboat" transform="translate(30,112) scale(.5)"><g transform="translate(0,-34) scale(.13)">' + boatArt({ anchored: false }) + '</g>' + (S.subDone ? '<ellipse cx="46" cy="10" rx="22" ry="16" fill="#bff4ff" opacity=".35" stroke="#fff" stroke-width="1.5"/>' : '') + '</g></svg>';
    var sc = el("div", "scene", m); app.appendChild(sc);
    var msg = txt("p", "hint", S.emberDone ? "Tap an island to sail there!" : "Tap Ember Isle to sail there!"); app.appendChild(msg);
    var why = { fern: "Fix Ember Isle first! Then you can sail to Fernwood.", reef: S.map ? "Glimmer Reef is deep under the waves. Captain Barnaby on Misty Isle is building something that could get you there!" : "Glimmer Reef is deep under the waves. You'd need a submarine! Maybe Nutmeg knows a secret...", frost: "Fix Thunder Cliffs first! Then you can sail to Frostcap Isle.", thunder: "Fix Fernwood first! Then you can sail to Thunder Cliffs.", fog: "Foggy Hollow is too foggy. Coming later!", tower: "Jumble's Tower is in the eye of the storm. Jumble and his brothers are waiting there. Find all the cards first!" };
    var POS = { ember: [64, 168], fern: [170, 172], misty: [40, 52], thunder: [334, 92], reef: [236, 238], frost: [300, 172], kraken: [352, 214] };
    function canGo(id) { return id === "ember" || (id === "fern" && S.emberDone) || (id === "misty" && S.map) || (id === "thunder" && S.fernDone) || (id === "reef" && S.subDone) || (id === "frost" && S.thunderDone) || (id === "kraken" && S.frost && S.frost.story); }
    sc.querySelector("svg").addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-isle]"); if (!t) return;
      var id = t.getAttribute("data-isle");
      if (canGo(id)) {
        var nm = { ember: "Ember Isle", fern: "Fernwood", misty: "Misty Isle", thunder: "Thunder Cliffs", reef: "Glimmer Reef", frost: "Frostcap Isle", kraken: "Kraken's Deep" }[id];
        S.anchored = false; save(); tone([400, 500, 600], 0.1); speak(id === "reef" ? "Diving to Glimmer Reef!" : "Sailing to " + nm + "!", "narr");
        var b = sc.querySelector(".myboat"), t0 = null, P = POS[id], tx = P[0] - 16, ty = P[1] - 28;
        function f(ts) { if (t0 == null) t0 = ts; var k = Math.min(1, (ts - t0) / 900); b.setAttribute("transform", "translate(" + (30 + k * (tx - 30)) + "," + (112 + k * (ty - 112)) + ") scale(.5)"); if (k < 1) requestAnimationFrame(f); else if (id === "reef") diveScene(function () { arrive("reef"); }); else if (id === "frost" && !F().breaker) iceWall(); else if (id === "frost" && !F().arrived) iceBreak(); else arrive(id); }
        requestAnimationFrame(f);
      } else { msg.textContent = why[id]; speak(why[id], "narr"); buzz(); }
    });
    if (S.fernDone && !S.bros) setTimeout(brothersIntro, 400);
  }

  // ---------- Ember Isle ----------
  // ================= Ember Isle: several screens =================
  // spots use each picture's own 400-wide units (the beach is 400 x 223, the rest 400 x 225)
  var STATIONS = [
    { id: "sign", name: "Welcome Sign", area: "beach", x: 160, y: 196, ic: "🪧", play: signFix },
    { id: "crates", name: "Grabbager Crates", area: "beach", x: 222, y: 203, ic: "📦", play: crates },
    { id: "stones", name: "Lava Stones", area: "falls", x: 213, y: 196, ic: "🌋", play: lavaStones },
    { id: "boss", name: "Jumble's Showdown", area: "rim", x: 224, y: 166, ic: "🎩", play: boss },
    { id: "f_sign", isle: "fern", name: "Fernwood Sign", area: "f_landing", x: 108, y: 160, ic: "🪧", play: fernSign },
    { id: "f_mail", isle: "fern", name: "Mixed-up Mail", area: "f_village", x: 173, y: 188, ic: "✉️", play: fernMail },
    { id: "f_shrooms", isle: "fern", name: "Mushroom Hop", area: "f_glade", x: 120, y: 182, ic: "🍄", play: fernShrooms },
    { id: "f_bun", isle: "fern", name: "Shy Mossbun", area: "f_pond", x: 340, y: 192, ic: "🐰", play: fernBunny },
    { id: "f_climb", isle: "fern", name: "Great Tree Climb", area: "f_climb", x: 155, y: 192, ic: "🌳", play: fernClimb },
    { id: "f_boss", isle: "fern", name: "Sentence Showdown", area: "f_top", x: 150, y: 164, ic: "🎩", play: fernBoss, lock: function () { return !fernBossOpen(); }, lockMsg: "Fix the other five spots on Fernwood first!" }
  ];
  function isleOf(id) { var st = STATIONS.filter(function (x) { return x.id === id; })[0]; return st && st.isle ? st.isle : "ember"; }
  function stLocked(st) { return st.lock ? st.lock() : (st.id === "boss" && !bossOpen()); }
  var AREAS = {
    beach: { name: "Dock Beach", img: "ember_bg", h: 223, mon: [96, 172, 34],
      nav: [{ to: "jungle", label: "Jungle Path ➜", x: 318, y: 150 }, { to: "tunnel", label: "⬅ Sea Tunnel", x: 52, y: 138, need: function () { return S.cards.narwee || S.coveOpen; } }],
      search: [{ id: "sandpile", x: 300, y: 205, r: 14 }, { id: "driftwood", x: 70, y: 210, r: 14 }],
      hidden: [{ id: "h_crates", x: 222, y: 174, r: 9 }, { id: "h_dock", x: 60, y: 160, r: 12 }, { id: "h_palm", x: 40, y: 105, r: 14 }, { id: "h_rocks", x: 345, y: 190, r: 14 }] },
    jungle: { name: "Jungle Path", img: "bg_jungle", h: 225, mon: [104, 160, 36],
      nav: [{ to: "beach", label: "⬅ Dock Beach", x: 70, y: 214 }, { to: "falls", label: "Lava Falls ➜", x: 330, y: 150 }, { to: "cove", label: "Hidden Cove", x: 134, y: 140, sign: true }],
      search: [{ id: "crystals", x: 190, y: 108, r: 14 }, { id: "tiki", x: 140, y: 110, r: 13, talk: true }, { id: "lavarock", x: 98, y: 172, r: 12 }, { id: "flowers", x: 300, y: 140, r: 12 }],
      hidden: [{ id: "h_bridge", x: 200, y: 178, r: 12 }, { id: "h_tree", x: 322, y: 92, r: 14 }, { id: "h_rock2", x: 236, y: 152, r: 10 }, { id: "h_sign2", x: 214, y: 146, r: 7 }],
      battle: { foe: "grabbager", x: 40, y: 172, label: "Rustling bush" } },
    falls: { name: "Lava Falls", img: "bg_falls", h: 225, mon: [44, 168, 36],
      nav: [{ to: "jungle", label: "⬅ Jungle Path", x: 64, y: 130 }, { to: "rim", label: "Volcano Rim ➜", x: 338, y: 106 }],
      search: [{ id: "hotspring", x: 348, y: 150, r: 13 }, { id: "fallsflowers", x: 214, y: 204, r: 13 }],
      hidden: [{ id: "h_fallbase", x: 205, y: 128, r: 14 }, { id: "h_steps", x: 66, y: 182, r: 12 }, { id: "h_rockpile", x: 330, y: 200, r: 14 }],
      battle: { foe: "sizzlet", x: 106, y: 168, label: "Glowing rock" } },
    rim: { name: "Volcano Rim", img: "bg_rim", h: 225, mon: [150, 140, 36],
      nav: [{ to: "falls", label: "⬅ Lava Falls", x: 70, y: 200 }, { to: "cove", label: "Hidden Cove", x: 352, y: 96, look: true }],
      search: [{ id: "crack", x: 196, y: 192, r: 13 }, { id: "ledgeplant", x: 288, y: 140, r: 12 }],
      hidden: [{ id: "h_crater", x: 120, y: 105, r: 18 }, { id: "h_stairs", x: 262, y: 100, r: 12 }, { id: "h_rimrocks", x: 335, y: 195, r: 14 }] },
    tunnel: { name: "Sea Tunnel", img: "bg_tunnel", h: 225, mon: [318, 160, 34],
      nav: [{ to: "beach", label: "⬅ Dock Beach", x: 60, y: 210 }, { to: "cove", label: "Hidden Cove ➜", x: 262, y: 112 }],
      search: [{ id: "tunnelwater", x: 232, y: 200, r: 13 }],
      hidden: [{ id: "h_crystL", x: 155, y: 145, r: 12 }, { id: "h_crystR", x: 302, y: 146, r: 12 }, { id: "h_tunnelrock", x: 48, y: 160, r: 14 }, { id: "h_crystTop", x: 270, y: 92, r: 10 }] },
    f_landing: { name: "Fernwood Landing", img: "fw_landing", h: 225, mon: [252, 132, 32],
      nav: [{ to: "f_village", label: "Treehouse Village ➜", x: 330, y: 150 }],
      search: [{ id: "fl_flowers", x: 60, y: 212, r: 13 }, { id: "fl_shrooms", x: 366, y: 118, r: 12 }],
      hidden: [{ id: "h_flpost", x: 182, y: 150, r: 8 }, { id: "h_fllily", x: 330, y: 206, r: 12 }, { id: "h_fltree", x: 36, y: 90, r: 16 }, { id: "h_flbasket", x: 229, y: 146, r: 7 }] },
    f_village: { name: "Treehouse Village", img: "fw_village", h: 225, mon: [190, 172, 32],
      nav: [{ to: "f_landing", label: "⬅ Landing", x: 44, y: 212 }, { to: "f_pond", label: "Whispering Pond", x: 122, y: 200 }, { to: "f_glade", label: "Mushroom Glade ➜", x: 330, y: 212 }],
      search: [{ id: "fv_lantern", x: 115, y: 86, r: 12 }, { id: "fv_flowers", x: 222, y: 112, r: 11 }],
      hidden: [{ id: "h_fvbridge", x: 110, y: 122, r: 12 }, { id: "h_fvchimney", x: 310, y: 48, r: 8 }, { id: "h_fvbasket", x: 268, y: 176, r: 8 }, { id: "h_fvfence", x: 362, y: 200, r: 12 }] },
    f_glade: { name: "Mushroom Glade", img: "fw_glade", h: 225, mon: [226, 160, 32],
      nav: [{ to: "f_village", label: "⬅ Village", x: 46, y: 212 }],
      search: [{ id: "fg_spores", x: 270, y: 60, r: 13 }, { id: "fg_flowers", x: 330, y: 206, r: 12 }],
      hidden: [{ id: "h_fgbig", x: 146, y: 40, r: 16 }, { id: "h_fgorange", x: 340, y: 150, r: 12 }, { id: "h_fgsteps", x: 255, y: 110, r: 10 }],
      battle: { foe: "sporelet", x: 352, y: 118, label: "Glowing hollow" } },
    f_pond: { name: "Whispering Pond", img: "fw_pond", h: 225, mon: [62, 168, 32],
      nav: [{ to: "f_village", label: "⬅ Village", x: 46, y: 212 }, { to: "f_bramble", label: "Bramble Path ➜", x: 336, y: 100 }, { to: "f_moon", label: "Waterfall Cave", x: 210, y: 82 }],
      search: [{ id: "fp_fireflies", x: 262, y: 112, r: 12 }, { id: "fp_lily", x: 122, y: 204, r: 12 }],
      hidden: [{ id: "h_fplog", x: 150, y: 128, r: 10 }, { id: "h_fplily", x: 300, y: 178, r: 12 }, { id: "h_fprocks", x: 330, y: 140, r: 10 }, { id: "h_fptree", x: 60, y: 60, r: 16 }] },
    f_bramble: { name: "Bramble Path", img: "fw_bramble", h: 225, mon: [104, 172, 32],
      nav: [{ to: "f_pond", label: "⬅ Pond", x: 46, y: 212 }, { to: "f_climb", label: "Great Tree ➜", x: 196, y: 112, need: function () { return S.fern.tree; } }],
      search: [{ id: "fb_berries", x: 232, y: 88, r: 12 }, { id: "fb_flowers", x: 60, y: 176, r: 12 }],
      hidden: [{ id: "h_fbberry", x: 270, y: 108, r: 10 }, { id: "h_fbrock", x: 330, y: 196, r: 12 }, { id: "h_fbtrunk", x: 40, y: 100, r: 16 }] },
    f_climb: { name: "The Great Tree", img: "fw_climb", h: 225, mon: [240, 178, 32], lock: function () { return S.fern.tree ? null : "Thorny brambles are in the way!"; },
      nav: [{ to: "f_bramble", label: "⬅ Bramble Path", x: 56, y: 212 }, { to: "f_top", label: "Tree Top ⬆", x: 330, y: 36, need: function () { return stationDone("f_climb"); } }],
      search: [{ id: "fc_roots", x: 330, y: 206, r: 12 }, { id: "fc_moss", x: 230, y: 110, r: 11 }],
      hidden: [{ id: "h_fcdoor", x: 140, y: 152, r: 8 }, { id: "h_fcwindow", x: 303, y: 116, r: 8 }, { id: "h_fcladder", x: 285, y: 68, r: 10 }, { id: "h_fclantern", x: 306, y: 134, r: 7 }] },
    f_top: { name: "Great Tree Top", img: "fw_top", h: 225, mon: [104, 160, 32], lock: function () { return stationDone("f_climb") ? null : "Climb the Great Tree first!"; },
      nav: [{ to: "f_climb", label: "⬇ Climb down", x: 56, y: 212 }],
      search: [{ id: "ft_flowers", x: 60, y: 196, r: 12 }],
      hidden: [{ id: "h_ftbird", x: 68, y: 47, r: 9 }, { id: "h_ftbarrel", x: 71, y: 120, r: 8 }, { id: "h_ftbench", x: 131, y: 118, r: 10 }] },
    f_moon: { name: "Moonpool", img: "fw_moonpool", h: 225, mon: [330, 172, 30], lock: function () { return S.cards.glintusk ? null : "A waterfall hides a cave! Only a strong swimmer could get in. Maybe Narwee will grow stronger..."; },
      nav: [{ to: "f_pond", label: "⬅ Whispering Pond", x: 64, y: 212 }],
      search: [{ id: "fm_water", x: 120, y: 204, r: 12 }],
      hidden: [{ id: "h_fmblue", x: 62, y: 129, r: 10 }, { id: "h_fmpurple", x: 351, y: 133, r: 10 }, { id: "h_fmorange", x: 231, y: 133, r: 8 }, { id: "h_fmtunnel", x: 289, y: 90, r: 14 }] },
    cove: { name: "Hidden Cove", img: "bg_cove", h: 225, mon: [140, 186, 34],
      nav: [{ to: "tunnel", label: "⬅ Sea Tunnel", x: 70, y: 200 }],
      search: [{ id: "shell1", x: 165, y: 205, r: 12 }, { id: "shell2", x: 255, y: 197, r: 12 }, { id: "shell3", x: 155, y: 180, r: 12 }, { id: "waterfall", x: 128, y: 70, r: 16, talk: true }],
      hidden: [{ id: "h_arch", x: 245, y: 105, r: 14 }, { id: "h_waterrock", x: 135, y: 160, r: 10 }] }
  };
  var CUR = "beach", VISIT = {};
  function stationDone(id) { var b = S[isleOf(id)] || {}; return !!(b[id] && b[id].done); }
  function bossOpen() { return stationDone("sign") && stationDone("crates") && stationDone("stones"); }
  function arrive(isle) { CUR = { fern: "f_landing", misty: "m_beach", reef: "r_gate", thunder: "t_landing", frost: "i_harbor", kraken: "k_deep" }[isle] || "beach"; VISIT = {}; island(); }
  function island() { area(CUR); }
  function area(id) {
    if (id === "cove" && !S.coveOpen) id = "jungle";
    CUR = id;
    var A = AREAS[id];
    screen();
    topbar(A.name, boat, "Boat");
    var H = A.h, s = '<svg viewBox="0 0 400 ' + H + '" role="img" aria-label="' + A.name + '"><image href="' + IMG[A.img] + '" x="0" y="0" width="400" height="' + H + '" preserveAspectRatio="xMidYMid slice"/>';
    if (id === "beach") {
      s += '<g><rect x="150" y="164" width="4" height="22" fill="#6e4220"/><rect x="134" y="158" width="38" height="14" rx="3" fill="#c98a4a" stroke="#6e4220" stroke-width="1.5"/><text x="153" y="168.5" text-anchor="middle" font-family="Andika, sans-serif" font-weight="700" font-size="7.5" fill="#3a2a1a">' + (stationDone("sign") ? "WELCOME" : "WCLEOME") + '</text></g>' +
        '<g><rect x="208" y="178" width="16" height="14" fill="#a86a3a" stroke="#6e4220" stroke-width="1.2"/><rect x="224" y="181" width="14" height="12" fill="#c98a4a" stroke="#6e4220" stroke-width="1.2"/><rect x="215" y="166" width="14" height="12" fill="#b8763a" stroke="#6e4220" stroke-width="1.2"/></g>';
      if (!stationDone("crates")) s += '<g data-act="sneak" class="tap"><image class="grabwalk" href="' + IMG.grab_sneak + '" x="240" y="160" width="24" height="26"/></g>';
    }
    if (id === "jungle") {
      if (!S.cards.scout) s += '<g data-act="scout" class="tap"><image href="' + IMG.grab_scout + '" x="158" y="96" width="17" height="18" opacity=".95"/><rect x="154" y="92" width="25" height="25" fill="transparent"/></g>';
      s += '<g class="tap bob" data-search="tiki"><circle cx="152" cy="92" r="8" fill="#fff" stroke="#6e4220" stroke-width="1.2"/><path d="M147 98 l-3 6 l7 -4 z" fill="#fff" stroke="#6e4220" stroke-width="1"/><text x="152" y="95.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="9" fill="#164a6e">?</text></g>';
      s += '<g class="tap" data-act="covesign"><rect x="118" y="132" width="34" height="11" rx="2" fill="#c98a4a" stroke="#6e4220"/><text x="135" y="140" text-anchor="middle" font-family="Andika, sans-serif" font-weight="700" font-size="5.6" fill="#3a2a1a">' + (S.coveOpen ? "COVE ➜" : "COVE 🔒") + '</text></g>';
    }
    if (id.indexOf("f_") === 0) s += fernDraw(id);
    if (isNewIsle(id)) s += xDraw(id);
    var needRescue = id === "beach" && S.emberDone && !S.cards.narwee;
    if (needRescue) s += '<g data-act="narwee" class="tap"><image class="shiver" href="' + IMG.narwee_net + '" x="6" y="170" width="48" height="49"/>' +
      '<circle cx="30" cy="166" r="7" fill="#2a8ad0" stroke="#fff" stroke-width="1.5"/><text x="30" y="171.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="10" fill="#fff">!</text><rect x="6" y="160" width="48" height="60" fill="transparent"/></g>';
    var dark = (id === "tunnel" && !S.tunnelLit) || !!(A.dark && A.dark()), swimmer = lineCard("water");
    if (id === "tunnel" && swimmer && !dark) s += '<g data-act="swimmer" class="tap"><image class="bob" href="' + IMG[swimmer] + '" x="150" y="160" width="44" height="44"/></g>';
    if (id === "rim" && !stationDone("boss")) s += '<image href="' + IMG.j_wink + '" x="252" y="104" width="38" height="44" opacity="' + (bossOpen() ? 1 : .7) + '"/>';
    if (id === "cove" && !S.coveChest) s += '<g data-act="chest" class="tap"><circle cx="321" cy="140" r="16" fill="#ffd23a" opacity=".35" class="glow"/><rect x="300" y="122" width="44" height="34" fill="transparent"/></g>';
    // the wild Elamon / bush
    if (A.battle && !(A.battle.need && !A.battle.need())) {
      var bt = A.battle;
      s += '<g data-act="battle" class="tap">';
      if (bt.foe === "sizzlet") s += '<image class="grabwalk" href="' + IMG.sizzlet + '" x="' + (bt.x - 11) + '" y="' + (bt.y - 20) + '" width="22" height="22"/>';
      else if (FOES[bt.foe].peek) s += '<image class="grabwalk" href="' + IMG[FOES[bt.foe].img] + '" x="' + (bt.x - 13) + '" y="' + (bt.y - 26) + '" width="26" height="28"/>';
      s += '<g class="rustle"><path d="M' + (bt.x - 14) + ' ' + (bt.y - 18) + ' q-4 -4 0 -8 M' + (bt.x + 14) + ' ' + (bt.y - 18) + ' q4 -4 0 -8" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="' + bt.x + '" cy="' + (bt.y - 30) + '" r="7" fill="#e5484d" stroke="#fff" stroke-width="1.5"/><text x="' + bt.x + '" y="' + (bt.y - 26.5) + '" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="10" fill="#fff">!</text></g>' +
        '<circle cx="' + bt.x + '" cy="' + (bt.y - 10) + '" r="20" fill="transparent"/></g>';
    }
    // hidden spots: nothing marks them
    (A.hidden || []).forEach(function (sp) { s += '<circle data-hidden="' + sp.id + '" class="tap" cx="' + sp.x + '" cy="' + sp.y + '" r="' + sp.r + '" fill="transparent"/>'; });
    // search sparkles
    A.search.forEach(function (sp) {
      var done = VISIT[sp.id] && !sp.talk;
      s += '<g data-search="' + sp.id + '" class="tap">' + (done ? '' : '<polygon class="glow" points="' + spark4(sp.x, sp.y - 4, 5) + '" fill="#fff6c9" opacity=".9"/>') + '<circle cx="' + sp.x + '" cy="' + sp.y + '" r="' + sp.r + '" fill="transparent"/></g>';
    });
    // puzzle markers
    STATIONS.filter(function (st) { return st.area === id; }).forEach(function (st) {
      var same = STATIONS.filter(function (x) { return (x.isle || "ember") === (st.isle || "ember"); });
      var done = stationDone(st.id), locked = stLocked(st), n = same.indexOf(st) + 1;
      s += '<g data-st="' + st.id + '" class="tap"><circle cx="' + st.x + '" cy="' + st.y + '" r="9" fill="' + (done ? "#2fa866" : locked ? "#8a7a7a" : "#164a6e") + '" stroke="#fff" stroke-width="2"/>' +
        (done ? '<path d="M' + (st.x - 3.5) + ' ' + st.y + ' l3 3 l5 -6" stroke="#fff" stroke-width="2.2" fill="none"/>' : '<text x="' + st.x + '" y="' + (st.y + 3.6) + '" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="10" fill="#fff">' + (locked ? "🔒" : n) + '</text>') +
        '<circle cx="' + st.x + '" cy="' + st.y + '" r="15" fill="transparent"/></g>';
    });
    // paths to other areas
    var NAV = A.nav.filter(function (n) { return !n.need || n.need(); });
    NAV.forEach(function (n) {
      if (n.sign) return;
      var w = n.label.length * 4.6 + 14;
      s += '<g data-nav="' + n.to + '" class="tap"><rect x="' + (n.x - w / 2) + '" y="' + (n.y - 9) + '" width="' + w + '" height="16" rx="8" fill="#0f3550" fill-opacity=".85" stroke="#ffd23a" stroke-width="1.2"/><text x="' + n.x + '" y="' + (n.y + 2.5) + '" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="8" fill="#fff">' + (n.to === "cove" && !S.coveOpen ? "🔒 " : "") + n.label + '</text></g>';
    });
    var m = A.mon; s += '<image href="' + IMG[deckMon()] + '" x="' + m[0] + '" y="' + m[1] + '" width="' + m[2] + '" height="' + (m[2] + 2) + '"/>';
    if (dark) s += '<g class="tunneldark"><rect x="0" y="0" width="400" height="' + H + '" fill="#020c18" opacity=".8"/>' +
      (swimmer ? '<g data-act="lightup" class="tap"><circle cx="172" cy="178" r="26" fill="#7ff3ff" opacity=".18" class="glow"/><image class="bob" href="' + IMG[swimmer] + '" x="150" y="158" width="44" height="44"/></g>' : '') + '</g>';
    s += '</svg>';
    var sc = el("div", "scene", s); app.appendChild(sc);
    var hint = { beach: bossOpen() ? (stationDone("boss") ? "Ember Isle is fixed! Explore for seashells." : "Jumble is waiting at the top of the volcano!") : "Fix Jumble's mix-ups! Tap the numbers. Tap ✨ sparkles to search.",
      tunnel: dark ? (swimmer ? "It's too dark to paddle in! Tap " + CARDS[swimmer].name + " to light the way." : "It's too dark in there. Maybe a water Elamon could help!") : "The crystals glow! Paddle through to the Hidden Cove.",
      jungle: "Something is rustling in the bushes...", falls: "Hop across the lava, and watch out for that glowing rock!", rim: bossOpen() ? (stationDone("boss") ? "You beat Jumble here!" : "Jumble is here! Tap 4 when you're ready.") : "Jumble is waiting. Fix the other spots first!", cove: "The Hidden Cove! Look for treasure." }[id];
    if (needRescue) hint = "Listen! Someone is crying by the water. Tap them!";
    if (id.indexOf("f_") === 0) hint = fernHint(id);
    if (isNewIsle(id)) hint = xHint(id, dark, swimmer);
    var msg = txt("p", "hint", hint); app.appendChild(msg);
    var list = el("div", "big-buttons");
    STATIONS.filter(function (st) { return st.area === id; }).forEach(function (st) {
      var locked = stLocked(st), done = stationDone(st.id);
      var b = el("button", "bigb", '<span class="ic">' + (done ? "✅" : locked ? "🔒" : st.ic) + '</span>'); b.type = "button";
      b.appendChild(txt("span", "", st.name)); if (locked) b.style.opacity = .55;
      b.addEventListener("click", function () { go(st); }); list.appendChild(b);
    });
    var FB = { f_landing: [["🎣", "Fish off the dock", "fish"]], f_village: [[S.fernDone ? "🛒" : "🔒", S.fernDone ? "Nutmeg's Shop" : "Shop (closed)", S.fernDone ? "shop" : "closed"]], f_pond: [["🐸", "Frog Word Match", "frog"]],
      f_bramble: S.fern.tree ? [] : [["🌰", "Giant acorn", "acorn"]], f_top: [["🔭", "Telescope", "telescope"]], f_moon: !S.fern.moon && S.cards.glintusk ? [["💎", "Glowing stones", "moon"]] : [] }[id] || [];
    if (isNewIsle(id)) FB = xButtons(id, dark);
    FB.forEach(function (x) { var b2 = el("button", "bigb", '<span class="ic">' + x[0] + '</span>'); b2.type = "button"; b2.appendChild(txt("span", "", x[1])); b2.addEventListener("click", function () { if (isNewIsle(id)) xAct(x[2], id, say); else fernAct(x[2], id, say); }); list.appendChild(b2); });
    if (id === "jungle") { var wb = el("button", "bigb", '<span class="ic">🗿</span>'); wb.type = "button"; wb.appendChild(txt("span", "", "Tiki Word Match")); wb.addEventListener("click", function () { tone([400, 300], 0.1); wordMatch(); }); list.appendChild(wb); }
    if (A.battle && !(A.battle.need && !A.battle.need())) { var bb = el("button", "bigb", '<span class="ic">' + (FOES[A.battle.foe].ic || (A.battle.foe === "sizzlet" ? "🔥" : "🌿")) + '</span>'); bb.type = "button"; bb.appendChild(txt("span", "", A.battle.label)); bb.addEventListener("click", startBattle); list.appendChild(bb); }
    NAV.forEach(function (n) {
      if (n.look) return;
      var lk = (n.to === "cove" && !S.coveOpen) || (AREAS[n.to].lock && AREAS[n.to].lock());
      var b = el("button", "bigb", '<span class="ic">' + (lk ? "🔒" : "🧭") + '</span>'); b.type = "button";
      b.appendChild(txt("span", "", AREAS[n.to].name)); if (lk) b.style.opacity = .6;
      b.addEventListener("click", function () { travel(n.to); }); list.appendChild(b);
    });
    app.appendChild(list);
    function say(t, who) { msg.textContent = t; speak(t, who || "narr"); }
    function go(st) {
      if (stLocked(st)) { say(st.lockMsg || "Fix the other three spots first!"); buzz(); return; }
      tone([600, 800], 0.06); st.play();
    }
    function travel(to) {
      if (to === "cove" && !S.coveOpen) {
        if (id === "tunnel") say(swimmer ? "It's too dark! Tap " + CARDS[swimmer].name + " to light the way." : "It's too dark in there!");
        else say(S.cards.narwee ? "The Hidden Cove is through the Sea Tunnel, by Dock Beach. Narwee can light the way!" : "The Hidden Cove can only be reached by water. Maybe a water Elamon could help!");
        buzz(); return;
      }
      var lockMsg = AREAS[to].lock && AREAS[to].lock(); if (lockMsg) { say(lockMsg); buzz(); return; }
      tone([500, 650], 0.06); area(to);
    }
    function startBattle() { battle(A.battle.foe, function () { area(id); }); }
    var svg = sc.querySelector("svg");
    svg.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-act],[data-search],[data-st],[data-nav],[data-hidden]"); if (!t) return;
      if (t.hasAttribute("data-hidden")) return hiddenFind(t, e);
      if (t.hasAttribute("data-nav")) return travel(t.getAttribute("data-nav"));
      if (t.hasAttribute("data-st")) return go(STATIONS.filter(function (x) { return x.id === t.getAttribute("data-st"); })[0]);
      if (t.hasAttribute("data-search")) return search(t);
      var a = t.getAttribute("data-act");
      if (a === "battle") startBattle();
      else if (id.indexOf("f_") === 0 && a !== "swimmer" && fernAct(a, id, say)) {}
      else if (isNewIsle(id) && a !== "swimmer" && a !== "lightup" && xAct(a, id, say)) {}
      else if (a === "covesign") travel("cove");
      else if (a === "narwee") rescue();
      else if (a === "swimmer") { tone([600, 900, 1200], 0.06); say(CARDS[swimmer].name + ": " + pick(id === "f_moon" ? ["The moonlight feels so nice!", "Look how deep it goes!", "Splash! This pool is magic!"] : ["Splish splash!", "My horn makes the crystals sparkle!", "Follow me, Elex!"]), "pup"); }
      else if (a === "lightup") {
        if (A.onLight) A.onLight(); else { S.tunnelLit = true; S.coveOpen = true; } save();
        tone([500, 700, 900, 1200, 1500], 0.09);
        var dg = svg.querySelector(".tunneldark rect"); if (dg) { dg.style.transition = "opacity 1.6s"; dg.setAttribute("opacity", "0"); }
        say(A.onLight ? CARDS[swimmer].name + "'s horn glows brighter and brighter... The whole cave lights up!" : CARDS[swimmer].name + "'s horn glows brighter and brighter... The tunnel lights up! Now you can paddle into the Hidden Cove!");
        setTimeout(function () { area(id); }, 1900);
      }
      else if (a === "sneak") {
        var gi = t.querySelector("image"); gi.setAttribute("href", IMG.grab_caught); gi.classList.remove("grabwalk"); tone([300, 500], 0.08);
        setTimeout(function () { if (gi.isConnected) { gi.setAttribute("href", IMG.grab_sneak); gi.classList.add("grabwalk"); } }, 1600);
        say("Grabbager: \"Nothing to see here! Just carrying my, um, crates!\"", "jumble");
      } else if (a === "scout") {
        tone([900, 600, 1200], 0.08); t.remove(); say("You found a Grabbager hiding by the tiki heads! He dropped his card!"); addShells(5);
        setTimeout(function () { giveCards([{ id: "scout", shiny: false }], island); }, 600);
      } else if (a === "chest") {
        S.coveChest = true; addShells(25); save(); t.remove(); tada(); say("Treasure! 25 seashells!");
        if (S.cards.narwee && !S.cards.glintusk) setTimeout(function () { evolveTo("narwee", "glintusk", "Narwee loves the Hidden Cove so much, it starts to glow!", function () { area("cove"); }); }, 1400);
      }
    });
    // ---- magnifying glass: drag it around; hidden spots glint under the lens ----
    var NS = "http://www.w3.org/2000/svg", PARK = { x: 24, y: 24 }, LR = 15;
    var glass = document.createElementNS(NS, "g"); glass.setAttribute("class", "glass");
    glass.innerHTML = '<circle class="glass-halo" r="' + (LR + 5) + '" fill="#fff6c9" opacity="0"/>' +
      '<line x1="' + (LR * .7) + '" y1="' + (LR * .7) + '" x2="' + (LR + 13) + '" y2="' + (LR + 13) + '" stroke="#6e4220" stroke-width="6" stroke-linecap="round"/>' +
      '<line x1="' + (LR * .7) + '" y1="' + (LR * .7) + '" x2="' + (LR + 13) + '" y2="' + (LR + 13) + '" stroke="#b8763a" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle r="' + LR + '" fill="#cfeaff" fill-opacity=".28" stroke="#e8b730" stroke-width="3.5"/>' +
      '<path d="M' + (-LR * .55) + ' ' + (-LR * .2) + ' a' + (LR * .6) + ' ' + (LR * .6) + ' 0 0 1 ' + (LR * .4) + ' ' + (-LR * .4) + '" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" opacity=".85"/>' +
      '<circle r="' + (LR + 13) + '" cx="' + (LR * .5) + '" cy="' + (LR * .5) + '" fill="transparent"/>';
    svg.appendChild(glass);
    var gx = PARK.x, gy = PARK.y, dragging = false, under = null, glintG = null;
    function placeGlass() { glass.setAttribute("transform", "translate(" + gx + "," + gy + ")"); }
    placeGlass();
    function toSvg(e) { var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
    function spotUnder() {
      var best = null; if (dark) return null;
      (A.hidden || []).forEach(function (sp) { if (VISIT[sp.id]) return; var d = Math.hypot(sp.x - gx, sp.y - gy); if (d < sp.r + LR * .8 && (!best || d < best.d)) best = { sp: sp, d: d }; });
      return best && best.sp;
    }
    function showGlint(sp) {
      if (glintG) { glintG.remove(); glintG = null; }
      glass.querySelector(".glass-halo").setAttribute("opacity", sp ? ".55" : "0");
      if (!sp) return;
      glintG = document.createElementNS(NS, "g"); glintG.setAttribute("class", "glint");
      glintG.innerHTML = '<polygon points="' + spark4(sp.x, sp.y, 7) + '" fill="#fffbe0" stroke="#ffd23a" stroke-width=".8"/>';
      svg.insertBefore(glintG, glass); tone([1200, 1500], 0.04);
    }
    glass.addEventListener("pointerdown", function (e) {
      e.preventDefault(); e.stopPropagation(); dragging = true; glass.classList.add("held");
      try { glass.setPointerCapture(e.pointerId); } catch (er) {}
      if (!S.glassTip) { S.glassTip = 1; save(); say("Slide the magnifying glass around. When something sparkles, let go to look!"); }
    });
    glass.addEventListener("pointermove", function (e) {
      if (!dragging) return; e.preventDefault();
      var p = toSvg(e); gx = Math.max(0, Math.min(400, p.x - 12)); gy = Math.max(0, Math.min(H, p.y - 12)); placeGlass();
      var u = spotUnder(); if (u !== under) { under = u; showGlint(u); }
    });
    function letGo(e) {
      if (!dragging) return; dragging = false; glass.classList.remove("held");
      var u = under; under = null; showGlint(null);
      if (u) hiddenFind(svg.querySelector('[data-hidden="' + u.id + '"]'));
      setTimeout(function () { gx = PARK.x; gy = PARK.y; placeGlass(); }, u ? 500 : 150);
    }
    glass.addEventListener("pointerup", letGo); glass.addEventListener("pointercancel", letGo);
    glass.addEventListener("click", function (e) { e.stopPropagation(); });
    function burst(x, y) {
      var g = document.createElementNS("http://www.w3.org/2000/svg", "g"), pts = "";
      for (var i = 0; i < 6; i++) { var a = i * Math.PI / 3; pts += '<polygon class="pop" points="' + spark4(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 4) + '" fill="#fff6c9"/>'; }
      g.innerHTML = pts; svg.appendChild(g); setTimeout(function () { g.remove(); }, 900);
    }
    function hiddenFind(t) {
      var hid = t.getAttribute("data-hidden"), cx = +t.getAttribute("cx"), cy = +t.getAttribute("cy");
      if (VISIT[hid]) return say("You already looked there. Keep exploring!");
      VISIT[hid] = 1; burst(cx, cy);
      if (secretFind(hid, say)) return;
      var r = Math.random();
      if (r < 0.75) { var n = 2 + Math.floor(Math.random() * 3) + (S.acc && S.acc.clover ? 1 : 0); addShells(n); tone([700, 1000, 1300], 0.07); say(pick(["A secret stash! ", "Hidden treasure! ", "You found a secret! "]) + n + " seashells!"); }
      else if (r < 0.9) { addShells(1); tone([300, 500], 0.08); say("A Grabbager was hiding there! \"Eek!\" He drops 1 seashell and runs away."); }
      else { tone([400], 0.08); say(pick(["Just a crab! It waves its claw at you.", "A sleepy bug. Shh!", "Nothing this time, but good looking!"])); }
    }
    function search(t) {
      var sid = t.getAttribute("data-search"), sp = A.search.filter(function (x) { return x.id === sid; })[0];
      if (sid === "tiki") { tone([400, 300], 0.1); return wordMatch(); }
      if (sp.talk) {
        var lines = sid === "tiki" ? ["The tiki head whispers: \"Someone sneaky hides near me...\"", "The tiki head says: \"Read carefully, little Card Keeper.\"", "The tiki head says: \"Jumble went up the volcano!\""] : ["The waterfall sparkles. It's so peaceful here.", "Splash! Cool water!"];
        tone([400, 300], 0.1); return say(pick(lines));
      }
      if (VISIT[sid]) return say("You already searched there. Try another spot!");
      VISIT[sid] = 1; var p = t.querySelector("polygon"); if (p) p.remove();
      var r = Math.random();
      if (r < 0.7) { var n = 1 + Math.floor(Math.random() * 3); addShells(n); ding(); say("You found " + n + (n === 1 ? " seashell!" : " seashells!")); }
      else if (r < 0.85 && (id === "beach" || id === "jungle")) { tone([300, 500], 0.08); say("A Grabbager pops out! \"Eek!\" He runs away. You found 1 seashell he dropped."); addShells(1); }
      else { tone([300], 0.08); say(pick(["Just sand and leaves. Try another spot!", "Nothing here this time.", "Hmm, only a little bug. Hi, bug!"])); }
    }
    if (!S.areaSeen) S.areaSeen = {};
    if (!S.areaSeen[id]) { S.areaSeen[id] = true; save(); speak(A.name + "! " + hint, "narr"); }
  }
  function spark4(x, y, r) { var pts = []; for (var i = 0; i < 8; i++) { var a = -Math.PI / 2 + i * Math.PI / 4, rr = i % 2 ? r * .35 : r; pts.push((x + Math.cos(a) * rr).toFixed(1) + "," + (y + Math.sin(a) * rr).toFixed(1)); } return pts.join(" "); }

  // ================= card battles =================
  var MOVES = {
    pounce: { name: "Star Pounce", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    tackle: { name: "Twinkle Tackle", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    shield: { name: "Starlight Shield", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    lucky: { name: "Lucky Star", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    wish: { name: "Wish Glow", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    shooting: { name: "Shooting Star", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    spit: { name: "Ember Spit", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    roll: { name: "Rock Roll", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    magma: { name: "Magma Shell", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    heat: { name: "Heat Up", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    nap: { name: "Warm Nap", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    eruption: { name: "Eruption", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    splash: { name: "Bubble Splash", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    poke: { name: "Horn Poke", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    bubble: { name: "Bubble Shield", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    hornglow: { name: "Horn Glow", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    coolwave: { name: "Cool Wave", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    tidal: { name: "Tidal Wave", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    leaftoss: { name: "Leaf Toss", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    vinewhip: { name: "Vine Whip", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    mosswall: { name: "Moss Wall", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    sunsoak: { name: "Sun Soak", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    berry: { name: "Berry Snack", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    bloomburst: { name: "Bloom Burst", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 }
  };
  var MSYM = { atk: "⚔", sup: "🛡", heal: "♥", special: "★" }, MKIND = { atk: "Attack", sup: "Support", heal: "Heal", special: "Special" };
  var FAMILY = {
    fire: { el: "star", label: "★ Star", col: "#c9961a", special: "shooting", deck: function () { return ["pounce", "pounce", "pounce", "tackle", "shield", "shield", "wish", "wish"].concat(S.lucky ? ["lucky", "lucky"] : []).concat(["lucky", "lucky", "lucky"].slice(0, S.luckyN || 0)); } },
    lava: { el: "lava", label: "Lava", col: "#b8361a", special: "eruption", deck: function () { return ["spit", "spit", "spit", "roll", "magma", "magma", "heat", "heat", "nap", "nap"]; } },
    plant: { el: "plant", label: "Plant", col: "#3f9a3a", special: "bloomburst", deck: function () { return ["leaftoss", "leaftoss", "leaftoss", "vinewhip", "mosswall", "mosswall", "sunsoak", "sunsoak", "berry", "berry"]; } },
    water: { el: "water", label: "Water", col: "#2a8ad0", special: "tidal", deck: function () { return ["splash", "splash", "splash", "poke", "bubble", "bubble", "hornglow", "hornglow", "coolwave", "coolwave"]; } }
  };
  var FOES = {
    sizzlet: { name: "Wild Sizzlet", img: "sizzlet", el: "lava", label: "Lava", col: "#b8361a", hp: 16, moves: [["Ember Spit", 3], ["Rock Roll", 4], ["Sleepy Puff", 0]] },
    grabbager: { name: "Grabbager", img: "grabbager", el: "crew", label: "Crew", col: "#6b5640", hp: 14, crew: true, moves: [["Sack Swing", 3], ["Sneaky Swipe", 2]] }
  };
  var BEATS = { water: ["fire", "lava"], fire: ["plant"], plant: ["rock", "water"], rock: ["spark"], spark: ["water"], lava: ["plant"] };
  function stageNum(id) { return /3/.test(CARDS[id].stage) ? 3 : /2/.test(CARDS[id].stage) ? 2 : 1; }
  function moveCardEl(id, onPlay) {
    var m = MOVES[id], b = el("button", "mc " + m.kind, '<span class="sym">' + MSYM[m.kind] + '</span><span class="kind">' + MKIND[m.kind] + '</span><span class="mn">' + m.name + '</span><span class="fx">' + m.fx + '</span>');
    b.type = "button"; if (onPlay) b.addEventListener("click", onPlay); return b;
  }
  function misspell(w) {
    var out = [], a = w.split(""), vow = "aeiou";
    function add(x) { if (x !== w && out.indexOf(x) < 0 && !isReal(x)) out.push(x); }
    for (var i = 0; i < a.length - 1; i++) { var b = a.slice(); var t = b[i]; b[i] = b[i + 1]; b[i + 1] = t; add(b.join("")); }
    for (var j = 0; j < a.length; j++) if (vow.indexOf(a[j]) >= 0) vow.replace(a[j], "").split("").forEach(function (v) { var c = a.slice(); c[j] = v; add(c.join("")); });
    return shuffle(out).slice(0, 2);
  }
  function battle(foeId, back) {
    var crew = crewLines(true), line = crew.indexOf(deckLine()) >= 0 ? deckLine() : "fire";
    if (crew.length > 1 && !battle.picked) {
      screen(); topbar("Battle!", back, "Back");
      var ov = el("div", "puzzle"); ov.appendChild(txt("p", "pmsg", "A " + FOES[foeId].name.replace("Wild ", "wild ") + " appears! Who will battle?"));
      var row = el("div", "row");
      crew.forEach(function (l) {
        var cid = lineCard(l), b = el("button", "bigb", '<img alt="" src="' + IMG[CARDS[cid].img] + '" style="height:90px;width:auto">'); b.type = "button";
        b.appendChild(txt("span", "", CARDS[cid].name)); b.style.minWidth = "120px";
        b.addEventListener("click", function () { battle.picked = l; battle(foeId, back); }); row.appendChild(b);
      });
      ov.appendChild(row); if (FOES[foeId].tip) ov.appendChild(txt("p", "hint", FOES[foeId].tip)); app.appendChild(ov); speak("Who will battle?", "narr"); return;
    }
    if (battle.picked) { line = battle.picked; battle.picked = null; }
    var F = FAMILY[line], fid = lineCard(line), stage = stageNum(fid), f = FOES[foeId];
    var B = { me: 20 + 4 * (stage - 1), foe: f.hp, stars: 0, shield: 0, boost: 0, deck: shuffle(F.deck()), hand: [], busy: false, over: false };
    S.acc = S.acc || {}; S.bag = S.bag || {}; var perks = [];
    if (S.acc.scarf) { B.me += 3; perks.push("🧣 +3 health"); }
    if (S.acc.bandana) { B.stars += 1; perks.push("⭐ Star Bandana"); }
    if (S.bag.hearty) { B.me += 5; S.bag.hearty = false; perks.push("🥕 +5 health"); }
    if (S.bag.cookie) { B.stars += 2; S.bag.cookie = false; perks.push("🍪 +2 stars"); }
    if (f.mercy) { var tries = Math.min(3, (S.frost && S.frost.kTries) || 0); if (tries) { B.me += 3 * tries; B.foe -= 3 * tries; perks.push("💪 Try-again power"); } }
    if (f.grab && S.bag.spoon) { B.spoon = true; perks.push("🥄 Sparkle Spoon"); }
    if (perks.length) save();
    B.meMax = B.me; B.foeMax = B.foe;
    for (var i = 0; i < 5; i++) B.hand.push(B.deck.pop());
    screen(); topbar("Battle!", back, "Run away");
    var arena = el("div", "arena" + (f.big ? " big" : "")); arena.style.backgroundImage = "url(" + IMG[AREAS[CUR].img] + ")";
    arena.innerHTML = '<div class="bstars"></div>' +
      '<div class="side me"><div class="plate"><div class="prow"><span>' + CARDS[fid].name + '</span><span class="bel" style="background:' + F.col + '">' + F.label + '</span></div><div class="hp hpMe"><i></i></div><div class="prow"><span class="hpMeT"></span><span class="shieldT"></span></div></div><img class="imMe" alt="' + CARDS[fid].name + '" src="' + IMG[CARDS[fid].img] + '"></div>' +
      '<div class="side foe"><div class="plate"><div class="prow"><span>' + f.name + '</span><span class="bel" style="background:' + f.col + '">' + f.label + '</span></div><div class="hp hpFoe"><i></i></div><div class="prow"><span class="hpFoeT"></span></div></div><img class="imFoe" alt="' + f.name + '" src="' + IMG[f.img] + '"></div>';
    app.appendChild(arena);
    var log = txt("p", "msg", ""), chal = el("div"), hand = el("div", "hand");
    app.appendChild(log); app.appendChild(chal); app.appendChild(hand);
    app.appendChild(txt("p", "hint", (perks.length ? "Boosts: " + perks.join(", ") + ". " : "") + "Every perfect answer adds a ⭐. Five stars lights up a golden special card!"));
    function q(c) { return arena.querySelector(c); }
    function say(t) { log.textContent = t; }
    function paint() {
      q(".hpMe i").style.width = (100 * Math.max(0, B.me) / B.meMax) + "%"; q(".hpMe").classList.toggle("low", B.me <= 6); q(".hpMeT").textContent = Math.max(0, B.me) + " / " + B.meMax;
      q(".hpFoe i").style.width = (100 * Math.max(0, B.foe) / B.foeMax) + "%"; q(".hpFoe").classList.toggle("low", B.foe <= 5); q(".hpFoeT").textContent = Math.max(0, B.foe) + " / " + B.foeMax;
      q(".shieldT").textContent = B.shield ? "🛡 " + (B.shield >= 99 ? "full" : B.shield) : B.boost ? "✨ +" + B.boost : "";
      q(".bstars").textContent = "⭐".repeat(B.stars) + "☆".repeat(5 - B.stars);
      hand.innerHTML = "";
      B.hand.forEach(function (mid, i) { var c = moveCardEl(mid, function () { play(i); }); c.disabled = B.busy || B.over; hand.appendChild(c); });
    }
    function floatAt(side, text, col) { var fl = txt("div", "bfloat", text); fl.style.left = (side === "me" ? 14 : 62) + "%"; fl.style.top = "28%"; fl.style.color = col || "#fff"; arena.appendChild(fl); setTimeout(function () { fl.remove(); }, 1200); }
    function anim(c, cls) { var e = q(c); e.classList.remove(cls); void e.offsetWidth; e.classList.add(cls); }
    say(f.name.replace("Wild ", "A wild ") + (f.crew ? " jumps out!" : " appears!") + " Pick a move card.");
    speak(f.name.replace("Wild ", "A wild ") + " appears!", "narr");
    paint();
    function play(i) {
      if (B.busy || B.over) return;
      var mid = B.hand[i], m = MOVES[mid]; B.busy = true; paint();
      chal.innerHTML = "";
      var box = el("div"); chal.appendChild(box);
      if (m.kind === "atk" || m.kind === "special") {
        var BP = battlePools(), pool = m.kind === "special" ? BP[1] : (B.stars >= 3 ? BP[1] : BP[0].concat(BP[1])), wp = freshWords(pool, 1)[0];
        say(m.name + "! Fix the word to power it up.");
        tileWord(box, wp[0], { pic: wp[1], prompt: "Fix the word!" }, function (mis) { res(mis === 0, wp[0]); });
      } else if (m.kind === "sup") {
        var BP2 = battlePools(), wq = freshWords(BP2[0].concat(BP2[1]), 1)[0], opts = shuffle([wq[0]].concat(misspell(wq[0]))), pz = el("div", "puzzle");
        say(m.name + "! Pick the word that's spelled right.");
        pz.appendChild(txt("div", "pic", wq[1])); pz.appendChild(txt("p", "pmsg", "Which one is spelled right?"));
        var ch = el("div", "choices");
        opts.forEach(function (o) { var b = txt("button", "choice", o); b.type = "button"; if (o === wq[0]) b.dataset.ok = "1"; b.addEventListener("click", function () { res(o === wq[0], wq[0]); }); ch.appendChild(b); });
        pz.appendChild(ch); box.appendChild(pz);
      } else {
        var plus = Math.random() < .5, a = 12 + Math.floor(Math.random() * 37), bb = 3 + Math.floor(Math.random() * 17); if (!plus && bb > a) { var tt = a; a = bb; bb = tt; }
        var ans = plus ? a + bb : a - bb, nums = shuffle([ans, ans + 1, ans > 0 ? ans - 1 : ans + 2, ans + 10]), pm = el("div", "puzzle");
        say(m.name + "! Solve it to power up.");
        pm.appendChild(txt("div", "pic", a + (plus ? " + " : " − ") + bb + " = ?")); pm.querySelector(".pic").style.fontFamily = "var(--reader)"; pm.querySelector(".pic").style.fontSize = "clamp(2rem,8vw,3rem)";
        var nr = el("div", "row"); nums.forEach(function (n) { var b = txt("button", "choice", String(n)); b.type = "button"; if (n === ans) b.dataset.ok = "1"; b.style.minWidth = "80px"; b.addEventListener("click", function () { res(n === ans, String(ans)); }); nr.appendChild(b); });
        pm.appendChild(nr); box.appendChild(pm);
      }
      function res(ok, ans) {
        chal.innerHTML = "";
        if (ok) { tone([880, 1320], .08); if (B.stars < 5) B.stars++; } else tone([300, 250], .1);
        B.hand.splice(i, 1);
        if (m.kind === "special") B.stars = 0;
        if (m.kind === "atk" || m.kind === "special") {
          var dmg = (ok ? m.hi : m.lo) + (stage - 1) + B.boost, note = ""; B.boost = 0;
          if ((BEATS[F.el] || []).indexOf(f.el) >= 0) { dmg += 2; note = " Super effective!"; }
          else if ((BEATS[f.el] || []).indexOf(F.el) >= 0) { dmg = Math.max(1, dmg - 1); note = " Not very effective..."; }
          B.foe -= dmg; if (f.enrage && B.foe > 0 && B.foe <= B.foeMax / 2) B.angry = true;
          anim(".imMe", "lunge-r"); setTimeout(function () { anim(".imFoe", "bhit"); floatAt("foe", "-" + dmg, ok ? "#ffd23a" : "#fff"); tone([200, 140], .08); }, 220);
          say((ok ? "Perfect! " : "It still hits! ") + m.name + " does " + dmg + "." + note);
        } else if (m.act === "shield") { B.shield = ok ? 99 : 2; say(ok ? m.name + " will block the whole next hit!" : m.name + " is up. It blocks 2. The right spelling was " + ans + "."); }
        else if (m.act === "boost") { B.boost = ok ? 4 : 1; say(ok ? m.name + "! Your next attack gets +4!" : "Your next attack gets +1. The right spelling was " + ans + "."); }
        else { var h = ok ? m.hi : m.lo; B.me = Math.min(B.meMax, B.me + h); floatAt("me", "+" + h, "#7be08a"); say((ok ? "Perfect! " : "") + m.name + " heals " + h + "." + (ok ? "" : " The answer was " + ans + ".")); }
        if (!B.deck.length) B.deck = shuffle(F.deck());
        var newSpecial = B.stars >= 5 && B.hand.indexOf(F.special) < 0;
        B.hand.push(newSpecial ? F.special : B.deck.pop());
        if (newSpecial) setTimeout(function () { say("Five stars! A golden " + MOVES[F.special].name + " card appeared!"); tone([523, 659, 784, 1047], .1); }, 1000);
        paint();
        if (B.foe <= 0) return setTimeout(win, 900);
        setTimeout(foeTurn, 1600);
      }
    }
    function foeTurn() {
      if (B.over) return;
      B.ft = (B.ft || 0) + 1;
      if (f.grab && B.ft % f.grab === 0) return grabTurn();
      var mv = pick(f.moves), dmg = mv[1], pre = "";
      if (f.enrage && B.angry && dmg) { dmg += 1; if (!B.angrySaid) { B.angrySaid = true; pre = f.name + " is ANGRY now! His attacks are stronger. "; arena.classList.add("angry"); } }
      if (B.spoon && dmg >= 5) {
        B.spoon = false; S.bag.spoon = false; save(); tone([1400, 1800, 2200], 0.06);
        say(pre + f.name + " gets ready for " + mv[0] + "... but you toss the Sparkle Spoon! Ooh, shiny! He catches it and forgets to attack!");
        B.busy = false; return paint();
      }
      if (!mv[1]) { say(f.name + " uses " + mv[0] + "... " + (mv[2] || "and yawns. Nothing happens!")); B.busy = false; return paint(); }
      var stole = false; if (mv[0] === "Sneaky Swipe" && B.stars > 0) { B.stars--; stole = true; }
      var blocked = Math.min(dmg, B.shield); B.shield = B.shield >= 99 ? 0 : Math.max(0, B.shield - dmg); dmg -= blocked;
      anim(".imFoe", "lunge-l"); setTimeout(function () { anim(".imMe", "bhit"); floatAt("me", dmg ? "-" + dmg : "Blocked!", dmg ? "#ff8a6a" : "#9fd6ff"); }, 220);
      B.me -= dmg;
      say(pre + f.name + " uses " + mv[0] + (dmg ? " for " + dmg + "!" : ". Blocked!") + (stole ? " It steals a star!" : ""));
      B.busy = false; paint();
      if (B.me <= 0) setTimeout(lose, 900);
    }
    // the boss grabs: make a compound word to wiggle free (first try counts)
    function grabTurn() {
      var w = pick(CW), mon = CARDS[fid].name;
      anim(".imFoe", "lunge-l"); setTimeout(function () { anim(".imMe", "bhit"); }, 220); tone([150, 110], 0.15);
      arena.classList.add("grabbed"); paint();
      say(f.name + "'s tentacle grabs " + mon + "! Make a real word to wiggle free!"); speak(f.name + " grabs " + mon + "! Make a real word to wiggle free!", "narr");
      chal.innerHTML = ""; var gb = el("div", "grabbox"); chal.appendChild(gb);
      gb.appendChild(txt("p", "grabtitle", "🐙 Wiggle free! " + w[2] + " + ? = one real word"));
      choicePuzzle(gb, { pic: w[1], big: w[2] + '<span class="gap">?</span>', prompt: "Which word goes with " + w[2] + "?", say: w[2] + ", plus what?", who: "narr", choices: shuffle([w[3]].concat(cwBad(w[2], 2, [w[3]]))), ans: w[3], small: true, wait: 1000, autoSay: false,
        rightMsg: w[2] + " + " + w[3] + " = " + w[0] + "!", rightSay: w[0] + "!",
        onRight: function (bx) { var g = bx.querySelector(".gap"); if (g) { g.textContent = w[3]; g.classList.add("fill"); } },
        wrongMsg: function (c) { return "\"" + w[2] + c + "\" isn't a real word. The tentacle squeezes! Try again."; } }, function (miss) {
          arena.classList.remove("grabbed"); chal.innerHTML = "";
          if (!miss) {
            if (B.stars < 5) B.stars++; B.foe -= 3; anim(".imFoe", "bhit"); floatAt("foe", "-3", "#ffd23a"); tone([880, 1320], .08);
            if (f.enrage && B.foe > 0 && B.foe <= B.foeMax / 2) B.angry = true;
            say("You wiggled free! " + w[0] + " is a real word. The tentacle lets go, and " + f.name + " takes 3!");
          } else {
            var dmg = 4, blocked = Math.min(dmg, B.shield); B.shield = B.shield >= 99 ? 0 : Math.max(0, B.shield - dmg); dmg -= blocked; B.me -= dmg;
            floatAt("me", dmg ? "-" + dmg : "Blocked!", dmg ? "#ff8a6a" : "#9fd6ff");
            say(dmg ? "Squeeeeze! The tentacle squeezed for " + dmg + ". Then " + mon + " wiggled free. (" + w[2] + " + " + w[3] + " = " + w[0] + ")" : "Your shield blocked the squeeze! " + mon + " wiggles free.");
          }
          B.busy = false; paint();
          if (B.foe <= 0) return setTimeout(win, 900);
          if (B.me <= 0) setTimeout(lose, 900);
        });
    }
    function win() {
      B.over = true; paint(); chal.innerHTML = "";
      var box = el("div", "puzzle");
      if (f.onWin) { f.onWin(box, say, back, q); }
      else if (f.friend) {
        var fc = f.friend, fn = CARDS[fc].name;
        say(f.name + " is calm now."); speak(fn + " is calm now. Offer it a snack to make friends!", "narr");
        box.appendChild(txt("p", "pmsg", "Offer " + fn + " a snack to befriend it?"));
        var fb = btn(f.snack || "🍓 Give a snack", "", function () {
          tone([523, 659, 784, 1047], .1);
          if (!S.cards[fc]) giveCards([{ id: fc, shiny: false }], back);
          else { addShells(5); var o3 = overlay(); o3.box.appendChild(txt("h2", "", fn + " says thanks!")); o3.box.appendChild(txt("p", "", fn + " is already your friend. It gives you 5 seashells!")); var r4 = el("div", "row"); r4.appendChild(btn("Yay!", "", function () { o3.close(); back(); })); o3.box.appendChild(r4); }
        });
        var rr = el("div", "row"); rr.appendChild(fb); box.appendChild(rr);
      }
      else if (foeId === "sizzlet") {
        say("Wild Sizzlet is sleepy and calm now."); speak("Sizzlet is calm now. Offer it a snack to make friends!", "narr");
        box.appendChild(txt("p", "pmsg", "Offer Sizzlet a snack to befriend it?"));
        var b = btn("🍓 Give a snack", "", function () {
          tone([523, 659, 784, 1047], .1);
          if (!S.cards.sizzlet) giveCards([{ id: "sizzlet", shiny: false }], back);
          else { addShells(5); var o2 = overlay(); o2.box.appendChild(txt("h2", "", "Sizzlet says thanks!")); o2.box.appendChild(txt("p", "", "Sizzlet is already your friend. It gives you 5 seashells!")); var r2 = el("div", "row"); r2.appendChild(btn("Yay!", "", function () { o2.close(); back(); })); o2.box.appendChild(r2); }
        });
        var r = el("div", "row"); r.appendChild(b); box.appendChild(r);
      } else {
        if (foeId === "grabbager") q(".imFoe").src = IMG.grab_caught; addShells(10);
        say("Eek! You caught the Grabbager! He drops 10 seashells and runs off."); speak("You caught the Grabbager! 10 seashells!", "narr");
        var r3 = el("div", "row"); r3.appendChild(btn("Keep exploring", "", back)); box.appendChild(r3);
      }
      chal.appendChild(box);
    }
    function lose() {
      B.over = true; paint();
      if (f.mercy) { S.frost = S.frost || {}; S.frost.kTries = (S.frost.kTries || 0) + 1; save(); }
      var d = el("div", "bdark", '<h3>Summon your courage to try again?</h3>' + (f.mercy ? '<p class="mercy">Your Elamon will be a little stronger, and ' + f.name + ' is getting tired!</p>' : ''));
      var r = el("div", "row");
      r.appendChild(btn("Yes!", "", function () { battle.picked = line; battle(foeId, back); }));
      r.appendChild(btn("No", "quiet", function () { area(CUR); }));
      d.appendChild(r); arena.appendChild(d);
      tone([300, 250, 200], .2); speak("Summon your courage to try again?", "narr");
    }
  }

  function finishStation(id, mistakes, cardId, shells, after) {
    var first = !stationDone(id);
    var IS = isleOf(id); S[IS] = S[IS] || {};
    S[IS][id] = { done: true, perfect: (S[IS][id] && S[IS][id].perfect) || mistakes === 0 };
    var got = shells + (mistakes === 0 ? 5 : 0);
    addShells(got); save();
    var ov = overlay();
    ov.box.appendChild(txt("h2", "", "You fixed it!"));
    ov.box.appendChild(txt("p", "", "+" + got + " seashells 🐚" + (mistakes === 0 ? " (5 bonus for no mistakes!)" : "")));
    var r = el("div", "row");
    r.appendChild(btn("Next", "", function () {
      ov.close();
      var wantShiny = mistakes === 0, have = S.cards[cardId];
      if (cardId && (!have || (wantShiny && !have.shiny))) giveCards([{ id: cardId, shiny: wantShiny }], after || island);
      else (after || island)();
    }));
    ov.box.appendChild(r);
    tada(); speak("You fixed it! " + got + " seashells!", "narr");
  }

  // shared: build a word from scrambled letter tiles
  // real words: anagrams that also count, and words a "wrong" choice must never be
  var REAL = "arc arm mar was raw war tar art rat bare bear loin lion lien flow fowl wolf sale ales seal ring grin icon coin owns sown snow mono moon sub bus bit but bet bot caw jot jut rot rut cur leg lag lug rim rum sew sow pan pin pun fin fun fen dock deck sick sack suck bard coke loaf ball bill bull boar rang rung warm hind slid flog moan muon awl dram nit kay act cat god dog amp map tan ant nat deb bed rats arts tars tsar star rife fire hips ship carb crab parks spark cot cut kit sin son dig dug hit hot hut mop fix bag big beg bog peg pug cap cop bad bid bud ten tin hun fore fare fear shop crib stir send rack rick ruck shall beat bait bout tab bat sat tub but nut net not pot top pit tip pan nap pen pin pun gum mug bus sub tea eat ate sea one eon owl low elf ear are era sear ears pear reap pare tops spot post pots stop opts".split(" ");
  function isReal(w) { return REAL.indexOf(w) >= 0; }
  function sameLetters(a, b) { return a.length === b.length && a.split("").sort().join("") === b.split("").sort().join(""); }
  function tileWord(parent, word, opts, onDone) {
    var box = el("div", "puzzle"); parent.appendChild(box); box.dataset.ans = word;
    if (opts.pic) box.appendChild(txt("div", "pic", opts.pic));
    var slots = el("div", "slots"), tiles = el("div", "tiles"); box.appendChild(slots); box.appendChild(tiles);
    var msg = txt("p", "pmsg", opts.prompt || "Tap the letters in the right order."); box.appendChild(msg);
    var undoRow = el("div", "row"), undoB = txt("button", "btn quiet small", "↶ Undo"); undoB.type = "button";
    undoB.addEventListener("click", function () { if (box.dataset.done || !placed.length) return; placed.pop().classList.remove("used"); tone([500], 0.04); paint(); });
    undoRow.appendChild(undoB); box.appendChild(undoRow);
    var sayRow = el("div", "row"); box.appendChild(sayRow);
    var letters = word.split(""), order;
    var tries = 0;
    do { order = shuffle(letters.map(function (c, i) { return i; })); tries++; } while (tries < 50 && (order.map(function (i) { return letters[i]; }).join("") === word || isReal(order.map(function (i) { return letters[i]; }).join(""))));
    var placed = [], mistakes = 0;
    var tEls = order.map(function (i) {
      var t = txt("button", "tile", letters[i]); t.type = "button"; t.dataset.c = letters[i];
      t.addEventListener("click", function () { if (t.classList.contains("used") || placed.length >= word.length) return; t.classList.add("used"); placed.push(t); tone([700 + placed.length * 80], 0.05); paint(); if (placed.length === word.length) check(); });
      tiles.appendChild(t); return t;
    });
    var sEls = letters.map(function (c, i) {
      var s = el("button", "sl"); s.type = "button";
      s.addEventListener("click", function () { if (i < placed.length && !box.dataset.done) { var t = placed.splice(i, 1)[0]; t.classList.remove("used"); paint(); } });
      slots.appendChild(s); return s;
    });
    function paint() { sEls.forEach(function (s, i) { s.textContent = placed[i] ? placed[i].dataset.c : ""; s.className = "sl" + (placed[i] ? " on" : ""); }); }
    function check() {
      var w = placed.map(function (t) { return t.dataset.c; }).join("");
      var alt = w !== word && sameLetters(w, word) && isReal(w);
      if (w === word || alt) {
        box.dataset.done = 1; sEls.forEach(function (s) { s.className = "sl ok"; }); ding(); speak(alt ? w + " is a word too! The picture word is " + word + "." : word, "narr");
        msg.textContent = alt ? "\"" + w + "\" is a real word too! That counts. The picture word is \"" + word + "\"." : pick(["Yes! You fixed it!", "Great reading!", "That's it!"]);
        if (alt) setTimeout(function () { placed.forEach(function (t, i) { t.dataset.c = word[i]; }); paint(); sEls.forEach(function (s) { s.className = "sl ok"; }); }, 1400);
        setTimeout(function () { onDone(mistakes); }, alt ? 2600 : 1100);
      } else {
        mistakes++; buzz(); slots.classList.remove("shake"); void slots.offsetWidth; slots.classList.add("shake");
        msg.textContent = "Hmm, \"" + w + "\" isn't a word. Look at the picture and try again!";
        if (opts.onMiss) opts.onMiss(mistakes);
        setTimeout(function () { placed.forEach(function (t) { t.classList.remove("used"); }); placed = []; paint(); }, 700);
        if (!sayRow.childNodes.length) { var sb = txt("button", "say", "🔊"); sb.setAttribute("aria-label", "Hear the word"); sb.addEventListener("click", function () { speak(word, "slow"); }); sayRow.appendChild(sb); }
      }
    }
    return box;
  }
  function progress(parent, n) { var p = el("div", "prog"); for (var i = 0; i < n; i++) p.appendChild(el("i")); parent.appendChild(p); return function (k) { p.querySelectorAll("i").forEach(function (x, i) { x.className = i < k ? "done" : ""; }); }; }

  var EASY = [["cat", "🐱"], ["sun", "☀️"], ["dog", "🐶"], ["hat", "🎩"], ["map", "🗺️"], ["fox", "🦊"], ["bug", "🐛"], ["pig", "🐷"], ["cup", "🥤"], ["bed", "🛏️"], ["hen", "🐔"], ["ant", "🐜"],
    ["bat", "🦇"], ["cow", "🐮"], ["jet", "✈️"], ["web", "🕸️"], ["van", "🚐"], ["egg", "🥚"], ["owl", "🦉"], ["rat", "🐀"], ["bus", "🚌"], ["box", "📦"], ["key", "🔑"], ["car", "🚗"], ["pie", "🥧"], ["log", "🪵"], ["nut", "🥜"], ["ram", "🐏"], ["saw", "🪚"], ["toy", "🧸"], ["bee", "🐝"], ["pen", "🖊️"]];
  var MID = [["fire", "🔥"], ["ship", "🚢"], ["crab", "🦀"], ["star", "⭐"], ["sand", "🏖️"], ["rock", "🪨"], ["fish", "🐟"], ["frog", "🐸"], ["shell", "🐚"], ["boat", "⛵"],
    ["duck", "🦆"], ["bird", "🐦"], ["tree", "🌳"], ["cake", "🎂"], ["kite", "🪁"], ["leaf", "🍃"], ["drum", "🥁"], ["bell", "🔔"], ["sock", "🧦"], ["milk", "🥛"], ["corn", "🌽"], ["bear", "🐻"], ["lion", "🦁"], ["wolf", "🐺"], ["seal", "🦭"], ["ring", "💍"], ["coin", "🪙"], ["worm", "🪱"], ["snow", "❄️"], ["moon", "🌙"], ["gift", "🎁"], ["hand", "✋"], ["sled", "🛷"], ["flag", "🚩"]];
  window.__WORDS = EASY.concat(MID);
  // pick words he hasn't seen lately, so they don't repeat too much
  function freshWords(pool, n) {
    var recent = S.recentW || [], out = shuffle(pool.filter(function (w) { return recent.indexOf(w[0]) < 0; }));
    if (out.length < n) out = out.concat(shuffle(pool.filter(function (w) { return out.indexOf(w) < 0; })));
    out = out.slice(0, n);
    S.recentW = recent.concat(out.map(function (w) { return w[0]; })).slice(-30); save();
    return out;
  }

  // 1. Welcome Sign: unscramble the words Jumble mixed up
  function signFix() {
    screen(); topbar("Welcome Sign", island, "Island");
    var words = freshWords(EASY, 2).concat(freshWords(MID, 2)), k = 0, miss = 0;
    var head = el("div"); app.appendChild(head);
    jumbleSays(head, "wink", "I mixed up the letters on every sign! You can't fix them!", function () { start(); });
    var area = el("div"); app.appendChild(area);
    var setP;
    function start() { setP = progress(app, words.length); round(); }
    function round() {
      area.innerHTML = ""; setP(k);
      if (k === words.length) return finishStation("sign", miss, null, 10, function () {
        if (S.lucky) return island();
        S.lucky = true; save();
        var ov = overlay(); ov.box.appendChild(txt("h2", "", "New move cards!"));
        var r0 = el("div", "row"); [0, 1].forEach(function () { var c = moveCardEl("lucky"); c.style.width = "130px"; c.style.cursor = "default"; r0.appendChild(c); }); ov.box.appendChild(r0);
        ov.box.appendChild(txt("p", "", "Two Lucky Star cards joined Emberpup's battle deck! They make the next attack stronger."));
        var r1 = el("div", "row"); r1.appendChild(btn("Yay!", "", function () { ov.close(); island(); })); ov.box.appendChild(r1);
        tada(); speak("New move cards! Lucky Star!", "narr");
      });
      tileWord(area, words[k][0], { pic: words[k][1], prompt: "Jumble mixed up this word. Fix it!" }, function (m) { miss += m; k++; round(); });
    }
  }

  // 2. Grabbager Crates: which label is spelled right? (checking carefully)
  function crates() {
    screen(); topbar("Grabbager Crates", island, "Island");
    var pool = freshWords(EASY.concat(MID), 5), k = 0, miss = 0;
    var head = el("div"); app.appendChild(head);
    jumbleSays(head, "happy", "My crew put labels on the crates. Only one label is right! Hee hee!", function () { setP = progress(app, pool.length); round(); });
    var area = el("div"); app.appendChild(area);
    var setP;
    function wrongs(w) {
      var out = [], a = w.split(""), vow = "aeiou";
      function add(x) { if (x !== w && out.indexOf(x) < 0 && !isReal(x)) out.push(x); }
      for (var i = 0; i < a.length - 1; i++) { var b = a.slice(); var t = b[i]; b[i] = b[i + 1]; b[i + 1] = t; add(b.join("")); }
      for (var j = 0; j < a.length; j++) if (vow.indexOf(a[j]) >= 0) vow.replace(a[j], "").split("").forEach(function (v) { var c = a.slice(); c[j] = v; add(c.join("")); });
      return shuffle(out).slice(0, 2);
    }
    function round() {
      area.innerHTML = ""; setP(k);
      if (k === pool.length) {
        finishStation("crates", miss, "grabbager", 10);
        var ob = document.querySelector(".ovbox h2");
        if (ob) { var ci = el("img", "pop"); ci.src = IMG.grab_caught; ci.alt = "The Grabbager, caught!"; ci.style.cssText = "height:150px;width:auto;margin:0 auto"; ob.after(ci); var cp = txt("p", "", "Grabbager: \"Eek! You caught me!\""); ci.after(cp); }
        return;
      }
      var w = pool[k][0], box = el("div", "puzzle"); area.appendChild(box);
      var prow = el("div", ""); prow.style.cssText = "display:flex;align-items:flex-end;justify-content:center;gap:14px";
      prow.appendChild(txt("div", "pic", pool[k][1]));
      var gimg = el("img", k ? "" : "pop"); gimg.src = IMG.grab_lurk; gimg.alt = "A sneaky Grabbager watching"; gimg.style.cssText = "height:clamp(70px,18vw,110px);width:auto"; prow.appendChild(gimg);
      box.appendChild(prow);
      box.appendChild(txt("p", "pmsg", "Which crate label is spelled right? Look closely!"));
      var ch = el("div", "choices"), msg = txt("p", "pmsg", "");
      shuffle([w].concat(wrongs(w))).forEach(function (opt) {
        var b = txt("button", "choice", opt); b.type = "button";
        b.addEventListener("click", function () {
          if (box.dataset.done || b.disabled) return;
          if (opt === w) { box.dataset.done = 1; b.classList.add("ok"); ding(); speak(w, "narr"); msg.textContent = "Yes! That one is right."; setTimeout(function () { k++; round(); }, 1000); }
          else { miss++; b.classList.add("no"); b.disabled = true; buzz(); msg.textContent = "Not that one. Look at each letter, one at a time."; speak("Not that one. Look at each letter.", "narr"); }
        });
        ch.appendChild(b);
      });
      box.appendChild(ch); box.appendChild(msg);
    }
  }

  // 3. Lava Stones: hop across on the letters of the word, in order
  function lavaStones() {
    screen(); topbar("Lava Stones", island, "Island");
    var words = freshWords(EASY.concat(MID).filter(function (w) { return w[0].length <= 4; }), 3), k = 0, miss = 0;
    var head = el("div"); app.appendChild(head);
    jumbleSays(head, "grumpy", "The bridge is broken! Hop on the stones that spell the word.", function () { setP = progress(app, words.length); round(); });
    var area = el("div"); app.appendChild(area);
    var setP;
    function round() {
      area.innerHTML = ""; setP(k);
      if (k === words.length) return finishStation("stones", miss, "lavaback", 10);
      var w = words[k][0], next = 0;
      var top = el("div", "puzzle"); top.style.flexDirection = "row"; top.style.justifyContent = "center";
      top.appendChild(txt("div", "pic", words[k][1]));
      var slots = el("div", "slots"); var sEls = w.split("").map(function () { var s = el("div", "sl"); slots.appendChild(s); return s; }); top.appendChild(slots);
      var sb = txt("button", "say", "🔊"); sb.setAttribute("aria-label", "Hear the word"); sb.addEventListener("click", function () { speak(w, "slow"); }); top.appendChild(sb);
      area.appendChild(top);
      var abc = "bdfgjklmnpqrstvwz", dec = [];
      while (dec.length < 3) { var d = abc.charAt(Math.floor(Math.random() * abc.length)); if (w.indexOf(d) < 0 && dec.indexOf(d) < 0) dec.push(d); }
      var letters = shuffle(w.split("").concat(dec));
      var spots = [[70, 70], [130, 130], [190, 64], [250, 132], [310, 72], [130, 196], [250, 196], [190, 150]];
      spots = shuffle(spots).slice(0, letters.length);
      var s = '<svg viewBox="0 0 400 240" role="img" aria-label="Lava river with letter stones"><defs><linearGradient id="lv" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff5a1a"/><stop offset="1" stop-color="#ffb020"/></linearGradient></defs><rect width="400" height="240" fill="url(#lv)"/>';
      for (var i = 0; i < 12; i++) s += '<circle cx="' + ((i * 71) % 380 + 10) + '" cy="' + ((i * 47) % 220 + 10) + '" r="' + (4 + i % 3 * 3) + '" fill="#ffe14d" opacity=".5"/>';
      s += '<rect x="0" y="0" width="34" height="240" fill="#6a5a4a"/><rect x="366" y="0" width="34" height="240" fill="#6a5a4a"/>';
      letters.forEach(function (c, i) { var p = spots[i]; s += '<g data-i="' + i + '" class="tap stone"><ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="28" ry="20" fill="#5a4a4a" stroke="#3a2a2a" stroke-width="3"/><text x="' + p[0] + '" y="' + (p[1] + 9) + '" text-anchor="middle" font-family="Andika, sans-serif" font-weight="700" font-size="26" fill="#fff">' + c + '</text></g>'; });
      s += '<image class="pup" href="' + IMG.emberpup + '" x="0" y="96" width="44" height="48"/></svg>';
      var lv = el("div", "lava", s); area.appendChild(lv);
      var msg = txt("p", "msg", "Tap the stones in order to spell the word."); area.appendChild(msg);
      speak("Spell " + w + ". " + w + ".", "narr");
      var pup = lv.querySelector(".pup");
      lv.querySelector("svg").addEventListener("click", function (e) {
        var g = e.target.closest && e.target.closest(".stone"); if (!g || g.dataset.used || next >= w.length) return;
        var i = +g.getAttribute("data-i"), c = letters[i], p = spots[i];
        if (c === w[next]) {
          g.dataset.used = 1; g.querySelector("ellipse").setAttribute("fill", "#2fa866");
          sEls[next].textContent = c; sEls[next].className = "sl ok"; next++;
          pup.setAttribute("x", p[0] - 22); pup.setAttribute("y", p[1] - 44); tone([600 + next * 120], 0.07); speak(c, "narr");
          if (next === w.length) {
            msg.textContent = "You made it across!";
            setTimeout(function () { pup.setAttribute("x", 360); pup.setAttribute("y", 96); ding(); setTimeout(function () { k++; round(); }, 800); }, 500);
          }
        } else {
          miss++; buzz(); g.classList.remove("shake"); void g.getBoundingClientRect(); g.classList.add("shake");
          msg.textContent = w.indexOf(c) >= 0 ? "That letter comes later. What sound comes next?" : "Whoa, wobbly! There's no " + c + " in " + w + ".";
        }
      });
    }
  }

  // 4. Jumble's Rock: the showdown
  function boss() {
    screen(); topbar("Jumble's Rock", island, "Island");
    var words = freshWords(MID, 3).concat([["storm", "⛈️"], ["cards", "🃏"]]), k = 0, miss = 0;
    var moods = ["wink", "happy", "grumpy", "grumpy", "cheer"];
    var talk = el("div"); app.appendChild(talk);
    var area = el("div"); app.appendChild(area);
    var setP;
    jumbleSays(talk, "cheer", "So you fixed my signs? Then fix THESE storm words! Ha!", function () { setP = progress(app, words.length); round(); });
    function round() {
      area.innerHTML = ""; setP(k);
      if (k === words.length) return win();
      if (k > 0) {
        talk.innerHTML = "";
        var lines = ["Lucky guess!", "Hmph. Not bad.", "Grr! Stop fixing my words!", "This is my BIGGEST jumble!"];
        jumbleSays(talk, moods[k], lines[k - 1], null);
        talk.querySelector(".unj").click();
      }
      tileWord(area, words[k][0], { pic: words[k][1], prompt: "Fix Jumble's storm word!" }, function (m) { miss += m; k++; round(); });
    }
    function win() {
      talk.innerHTML = ""; area.innerHTML = "";
      jumbleSays(talk, "sulk", "No fair! You fixed all my words! But the other cards are still out there!", function () {
        fallLetters(talk.querySelector("img"));
        var first = !stationDone("boss");
        setTimeout(function () {
          S.ember.boss = { done: true, perfect: (S.ember.boss && S.ember.boss.perfect) || miss === 0 };
          S.emberDone = true; addShells(30 + (miss === 0 ? 10 : 0)); save();
          var list = [{ id: "eruptor", shiny: miss === 0 }, { id: "jumble", shiny: miss === 0 }];
          giveCards(list, function () { if (!S.cards.flarefox) evolve(); else island(); });
        }, 1600);
      });
      talk.querySelector(".unj").click();
    }
  }
  // ---------- Fishing: catch the fish whose word rhymes, then reel it in without snapping the line ----------
  var RHYMES = [
    ["at", [["cat", "🐱"], ["hat", "🎩"], ["bat", "🦇"], ["rat", "🐀"]], ["mat", "sat", "fat", "pat"]],
    ["ug", [["bug", "🐛"], ["mug", "☕"], ["hug", "🤗"]], ["rug", "dug", "tug"]],
    ["ig", [["pig", "🐷"]], ["wig", "dig", "big", "fig"]],
    ["en", [["hen", "🐔"], ["pen", "🖊️"], ["ten", "🔟"]], ["men", "den"]],
    ["un", [["sun", "☀️"], ["run", "🏃"]], ["bun", "fun", "nun"]],
    ["ake", [["cake", "🎂"], ["snake", "🐍"]], ["lake", "rake", "bake", "make"]],
    ["ock", [["sock", "🧦"], ["rock", "🪨"], ["clock", "⏰"], ["lock", "🔒"]], ["dock"]],
    ["ish", [["fish", "🐟"], ["dish", "🍽️"]], ["wish"]],
    ["ar", [["car", "🚗"], ["star", "⭐"], ["jar", "🫙"]], ["far"]],
    ["ee", [["bee", "🐝"], ["tree", "🌳"]], ["see", "free", "knee"]],
    ["ing", [["ring", "💍"], ["king", "🤴"], ["swing", "🛝"]], ["sing", "wing", "thing"]],
    ["ox", [["box", "📦"], ["fox", "🦊"]], ["ox"]],
    ["ed", [["bed", "🛏️"], ["sled", "🛷"]], ["red", "fed", "led"]],
    ["op", [["mop", "🧹"], ["top", "🔝"]], ["hop", "pop", "stop"]],
    ["ail", [["snail", "🐌"], ["mail", "📬"]], ["tail", "sail", "pail"]]
  ];
  window.__RHYMES = RHYMES;
  function rhymeWords(f) { return f[1].map(function (x) { return x[0]; }).concat(f[2]); }
  var FISH = [
    { id: "guppy", ar: 0.797, name: "Bubble Guppy", body: "#4fb3ff", fin: "#2a78c0", w: 1 },
    { id: "snapper", ar: 0.783, name: "Sunny Snapper", body: "#ffd23a", fin: "#e59a10", w: 1 },
    { id: "puff", ar: 0.79, name: "Coral Puff", body: "#ff8fb1", fin: "#d84f7c", w: 1 },
    { id: "stripey", ar: 0.78, name: "Stripey", body: "#ff9a4a", fin: "#c95a1a", w: 1, stripes: true },
    { id: "minty", ar: 0.87, name: "Minty Fin", body: "#5fd6a8", fin: "#22966b", w: 1 },
    { id: "golden", ar: 0.717, name: "Golden Fin", body: "#ffe066", fin: "#d4a017", w: .12, gold: true }
  ];
  var GLITTER = false;
  function fw(f) { return f.gold && GLITTER ? .7 : f.w; }
  function pickFish() { var t = 0; FISH.forEach(function (f) { t += fw(f); }); var r = Math.random() * t; for (var i = 0; i < FISH.length; i++) { r -= fw(FISH[i]); if (r <= 0) return FISH[i]; } return FISH[0]; }
  function fishSvg(f, word) {
    if (f.id && IMG["fish_" + f.id]) {
      var fw = 66, fh = fw * f.ar;
      return (f.gold ? '<circle r="30" fill="#fff3a0" opacity=".35" class="glow"/>' : '') + '<image href="' + IMG["fish_" + f.id] + '" x="' + (-fw / 2) + '" y="' + (-fh / 2) + '" width="' + fw + '" height="' + fh + '"/>' + (word ? fishWord(f, word) : '');
    }
    var st = f.stripes ? '<path d="M-6 -11 q3 11 0 22 M4 -12 q3 12 0 24" stroke="#fff" stroke-width="3" fill="none" opacity=".75"/>' : '';
    var gl = f.gold ? '<circle r="26" fill="#fff3a0" opacity=".35" class="glow"/>' : '';
    return gl + '<path d="M20 0 l16 -12 q-4 12 0 24 z" fill="' + f.fin + '"/>' +
      '<ellipse cx="0" cy="0" rx="24" ry="15" fill="' + f.body + '" stroke="' + f.fin + '" stroke-width="1.5"/>' + st +
      '<path d="M-2 -14 q8 -10 14 -2" fill="' + f.fin + '"/><path d="M0 8 q6 8 10 2" fill="' + f.fin + '" opacity=".8"/>' +
      '<circle cx="-13" cy="-4" r="5" fill="#fff"/><circle cx="-14" cy="-4" r="2.8" fill="#1a1a2a"/><circle cx="-15" cy="-5" r="1" fill="#fff"/>' +
      '<path d="M-22 4 q3 3 6 1" stroke="#1a1a2a" stroke-width="1.3" fill="none" stroke-linecap="round"/>' +
      (word ? fishWord(f, word) : '');
  }
  function fishWord(f, word) {
    return ('<g transform="translate(0,-36)"><rect x="' + (-word.length * 5.2 - 9) + '" y="-11" width="' + (word.length * 10.4 + 18) + '" height="21" rx="10" fill="#fff" stroke="' + f.fin + '" stroke-width="1.6"/><text x="0" y="5" text-anchor="middle" font-family="Andika, sans-serif" font-weight="700" font-size="15" fill="#1a2a3a">' + word + '</text></g>');
  }
  function fishing(back, mode) {
    back = typeof back === "function" ? back : boat;
    var FM = FISH_MODES[mode] || null, AT = typeof back === "function" && back !== boat ? CUR : "boat";
    screen(); topbar("Fishing", back, back === boat ? "Boat" : "Island");
    S.bag = S.bag || {}; var bait = S.bag.calm ? "calm" : S.bag.glitter ? "glitter" : null;
    if (bait) { S.bag[bait] = false; save(); }
    var CATCH = 3, caught = 0, snaps = 0, wrong = 0, trip = [], fam, target, fishes = [], raf = null, phase = "pick", hooked = null;
    var head = el("div", "fishhead"); app.appendChild(head);
    var sc = el("div", "scene fishscene");
    sc.innerHTML = '<svg viewBox="0 0 400 300" role="img" aria-label="Fishing from the boat">' +
      '<defs><linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3aa0dc"/><stop offset="1" stop-color="#0d3d6e"/></linearGradient></defs>' +
      sky(false, 74) + '<rect x="0" y="70" width="400" height="230" fill="url(#sea)"/>' + water(false, 70, 74, 1).replace(/<rect[^>]*>/, "") +
      '<image href="' + IMG.boat_anchor + '" x="-34" y="-58" width="150" height="159"/>' +
      '<g opacity=".25"><ellipse cx="80" cy="288" rx="60" ry="10" fill="#d9c08a"/><ellipse cx="320" cy="292" rx="90" ry="12" fill="#d9c08a"/><path d="M40 300 q6 -40 -4 -60 M52 300 q-4 -30 8 -50 M350 300 q8 -36 -2 -56" stroke="#2fa866" stroke-width="5" fill="none"/></g>' +
      '<line class="rod" x1="96" y1="58" x2="150" y2="24" stroke="#6e4220" stroke-width="4" stroke-linecap="round"/>' +
      '<line class="fline" x1="150" y1="24" x2="150" y2="80" stroke="#fff" stroke-width="1.2"/><circle class="hook" cx="150" cy="80" r="3" fill="#ccc" stroke="#555"/>' +
      '<g class="fishes"></g><g class="fx"></g></svg>';
    app.appendChild(sc);
    var svg = sc.querySelector("svg"), fg = svg.querySelector(".fishes"), lineEl = svg.querySelector(".fline"), hookEl = svg.querySelector(".hook");
    var msg = txt("p", "hint", ""); app.appendChild(msg);
    var reel = el("div", "reelbox"); reel.style.display = "none"; app.appendChild(reel);
    reel.innerHTML = '<div class="meterlbl">Line strength <span>(keep it out of the red!)</span></div><div class="meter"><i class="z1"></i><i class="z2"></i><i class="z3"></i><b class="needle"></b></div>' +
      '<div class="meterlbl">Reel it in!</div><div class="dist"><i></i><span>🐟</span></div>';
    var reelBtn = btn("🎣 REEL", "reelbtn", function () {}); reel.appendChild(reelBtn);
    var needle = reel.querySelector(".needle"), distBar = reel.querySelector(".dist i"), distFish = reel.querySelector(".dist span");
    function say(t) { msg.textContent = t; speak(t, "narr"); }
    function newTarget() {
      if (FM) { var tg = FM.target(); fam = tg; target = [tg.word, tg.pic]; }
      else { fam = pick(RHYMES); target = pick(fam[1]); }
      head.innerHTML = "";
      var card = el("div", "fishtarget");
      card.appendChild(txt("span", "pic", target[1]));
      var t = el("div", "ftext"); t.appendChild(txt("span", "small", FM ? FM.small(fam) : "Catch a fish that rhymes with")); t.appendChild(txt("b", "", FM ? FM.big(fam) : target[0])); card.appendChild(t);
      var sb = txt("button", "say", "🔊"); sb.type = "button"; sb.setAttribute("aria-label", "Say it"); sb.addEventListener("click", function () { speak(FM ? FM.say(fam) : "Catch a fish that rhymes with " + target[0], "narr"); }); card.appendChild(sb);
      var bucket = txt("div", "bucket", "🪣 " + caught + " / " + CATCH + (bait ? (bait === "calm" ? "  🪱" : "  ✨") : "")); card.appendChild(bucket);
      head.appendChild(card);
      speak(FM ? FM.say(fam) : "Catch a fish that rhymes with " + target[0] + "!", "narr");
      spawn();
    }
    function wordsFor() {
      if (FM) return FM.words(fam);
      var good = shuffle(rhymeWords(fam).filter(function (w) { return w !== target[0]; })).slice(0, 1 + (Math.random() < .4 ? 1 : 0));
      var others = RHYMES.filter(function (f) { return f !== fam; }), bad = [];
      // one "sounds like it starts the same" fish, so he listens to the END of the word
      var same = []; others.forEach(function (f) { rhymeWords(f).forEach(function (w) { if (w[0] === target[0][0]) same.push(w); }); });
      if (same.length) bad.push(pick(same));
      shuffle(others).forEach(function (f) { if (bad.length < 4 - good.length) { var w = pick(rhymeWords(f)); if (bad.indexOf(w) < 0) bad.push(w); } });
      return shuffle(good.map(function (w) { return [w, true]; }).concat(bad.map(function (w) { return [w, false]; })));
    }
    function spawn() {
      fg.innerHTML = ""; fishes = [];
      var ws = wordsFor(), lanes = shuffle([116, 170, 224, 278]);
      ws.forEach(function (w, i) {
        var f = pickFish(), dir = Math.random() < .5 ? 1 : -1, g = document.createElementNS("http://www.w3.org/2000/svg", "g");
        g.setAttribute("class", "tap fish"); g.innerHTML = '<g class="fbody">' + fishSvg(f, "") + '</g>' + fishWord(f, w[0]) + '<rect x="-36" y="-48" width="74" height="74" fill="transparent"/>';
        fg.appendChild(g);
        var o = { g: g, f: f, word: w[0], ok: w[1], x: 40 + Math.random() * 320, y: lanes[i], dir: dir, sp: 18 + Math.random() * 16, ph: Math.random() * 6 };
        g.addEventListener("click", function () { tapFish(o); });
        fishes.push(o);
      });
      phase = "pick"; say(FM ? FM.pickMsg(fam) : "Tap the fish with the word that rhymes with " + target[0] + ".");
      run();
    }
    var last = 0, T = 0, D = 0, nextTug = 0, hookY = 80;
    function run() {
      cancelAnimationFrame(raf); last = performance.now();
      raf = requestAnimationFrame(function step(now) {
        if (!svg.isConnected) return;
        var dt = Math.min(.05, (now - last) / 1000); last = now;
        fishes.forEach(function (o) {
          if (o === hooked) return;
          if (o.gone) { o.x += o.dir * 140 * dt; if (o.x < -60 || o.x > 460) { o.g.style.display = "none"; } }
          else { o.x += o.dir * o.sp * dt; if (o.x > 372) { o.x = 372; o.dir = -1; } if (o.x < 28) { o.x = 28; o.dir = 1; } }
          o.ph += dt * 3;
          o.g.setAttribute("transform", "translate(" + o.x.toFixed(1) + "," + (o.y + Math.sin(o.ph) * 3).toFixed(1) + ")");
          o.g.querySelector(".fbody").setAttribute("transform", "scale(" + (o.dir > 0 ? -1 : 1) + ",1)");
        });
        if (phase === "reel") reelStep(dt, now);
        raf = requestAnimationFrame(step);
      });
    }
    function setLine(x, y) { lineEl.setAttribute("x2", x); lineEl.setAttribute("y2", y); hookEl.setAttribute("cx", x); hookEl.setAttribute("cy", y); }
    function tapFish(o) {
      if (phase !== "pick" || o.gone) return;
      if (!o.ok) {
        wrong++; buzz(); o.gone = true; o.dir = o.x < 200 ? -1 : 1;
        say(FM ? FM.wrong(fam, o.word) : "\"" + o.word + "\" and \"" + target[0] + "\" don't rhyme. Listen to the end of the word! The fish swims away.");
        return;
      }
      // hook it
      phase = "bite"; hooked = o; tone([800, 1100], 0.06);
      lineEl.setAttribute("x1", 150); setLine(o.x, o.y);
      say((FM ? FM.right(fam, o.word) : "\"" + o.word + "\" rhymes with \"" + target[0] + "\"!") + " It bites! Now reel it in. Tap REEL, but watch the line meter!");
      fishes.forEach(function (x) { if (x !== o) { x.gone = true; x.dir = x.x < 200 ? -1 : 1; } });
      T = 25; D = 100; nextTug = performance.now() + 1200; hookY = o.y;
      reel.style.display = ""; reelBtn.disabled = false; phase = "reel"; paintMeter();
      try { reel.scrollIntoView({ behavior: "smooth", block: "end" }); } catch (e) {}
    }
    reelBtn.addEventListener("pointerdown", function (e) {
      e.preventDefault(); if (phase !== "reel") return;
      T += bait === "calm" ? 10 : 13; D -= 7.5; tone([300 + (100 - D) * 4], 0.03);
      reelBtn.classList.remove("press"); void reelBtn.offsetWidth; reelBtn.classList.add("press");
      if (T >= 100) return snap();
      if (D <= 0) return landed();
      paintMeter();
    });
    function reelStep(dt, now) {
      T = Math.max(0, T - 30 * dt);
      if (now > nextTug) { var big = (hooked.f.gold ? 1.4 : 1) * (bait === "calm" ? .55 : 1); T += (14 + Math.random() * 12) * big; D = Math.min(100, D + 5 * big); nextTug = now + 900 + Math.random() * 1500; hooked.tug = 0.35; tone([180, 140], 0.05); msg.textContent = pick(["Tug! The fish pulls!", "Whoa, it's pulling!", "Splash! It's fighting!"]); if (T >= 100) return snap(); }
      var o = hooked; o.tug = Math.max(0, (o.tug || 0) - dt);
      var tx = 150 + (o.x - 150) * (D / 100), ty = 84 + (hookY - 84) * (D / 100);
      var wig = o.tug ? Math.sin(now / 30) * 4 : Math.sin(now / 120) * 1.5;
      o.g.setAttribute("transform", "translate(" + (tx + wig).toFixed(1) + "," + ty.toFixed(1) + ") rotate(" + (o.tug ? wig * 3 : -20) + ")");
      setLine(tx + wig, ty - 14);
      paintMeter();
    }
    function paintMeter() {
      needle.style.left = Math.min(100, T) + "%";
      reel.querySelector(".meter").className = "meter" + (T >= 80 ? " hot" : "");
      distBar.style.width = (100 - D) + "%"; distFish.style.left = (100 - D) + "%";
    }
    function snap() {
      phase = "snapped"; snaps++; reelBtn.disabled = true; tone([900, 300], 0.1);
      var o = hooked; hooked = null; o.gone = true; o.dir = 1; setLine(150, 80);
      say("SNAP! The line broke and the fish got away. Tap a little slower when the meter turns red. Let's try again!");
      setTimeout(function () { if (!svg.isConnected) return; reel.style.display = "none"; spawn(); }, 2600);
    }
    function landed() {
      phase = "landed"; reelBtn.disabled = true; caught++; var o = hooked; hooked = null;
      setLine(150, 80); o.g.remove();
      var f = o.f;
      if (GLITTER && AT.indexOf("m_") === 0 && needPropeller()) { trip.push(f); return propellerCatch(o.word, function () { reel.style.display = "none"; if (caught >= CATCH) finish(); else newTarget(); }); }
      S.fish = S.fish || {}; S.fish[f.id] = (S.fish[f.id] || 0) + 1; trip.push(f);
      var n = f.gold ? 10 : 2; addShells(n); save(); tada();
      var ov = overlay(); ov.box.appendChild(txt("h2", "", f.gold ? "WOW! A Golden Fin!" : "You caught a " + f.name + "!"));
      var pic = document.createElementNS("http://www.w3.org/2000/svg", "svg"); pic.setAttribute("viewBox", "-55 -78 110 125"); pic.setAttribute("class", "catchpic");
      pic.innerHTML = '<g transform="scale(1.4)">' + fishSvg(f, o.word) + '</g>'; ov.box.appendChild(pic);
      var line = (FM ? FM.right(fam, o.word) : "\"" + o.word + "\" rhymes with \"" + target[0] + "\"!") + " +" + n + " seashells.";
      ov.box.appendChild(txt("p", "", line)); speak((f.gold ? "Wow! A Golden Fin! " : "You caught a " + f.name + "! ") + (FM ? FM.right(fam, o.word) : o.word + " rhymes with " + target[0] + "!"), "narr");
      var r = el("div", "row"); r.appendChild(btn(caught >= CATCH ? "Done!" : "Fish again", "", function () {
        ov.close(); reel.style.display = "none";
        if (caught >= CATCH) finish(); else newTarget();
      })); ov.box.appendChild(r);
    }
    function finish() {
      cancelAnimationFrame(raf); fg.innerHTML = "";
      var perfect = snaps === 0 && wrong === 0, bonus = perfect ? 5 : 0; if (bonus) addShells(bonus);
      head.innerHTML = ""; var c = el("div", "puzzle");
      c.appendChild(txt("h2", "", perfect ? "Perfect fishing trip!" : "Great fishing trip!"));
      var row = el("div", "catchrow"); trip.forEach(function (f) { var p = document.createElementNS("http://www.w3.org/2000/svg", "svg"); p.setAttribute("viewBox", "-36 -30 72 60"); p.setAttribute("class", "catchsm"); p.innerHTML = fishSvg(f, ""); row.appendChild(p); }); c.appendChild(row);
      var t = "You caught " + CATCH + " fish!" + (perfect ? " No snapped lines and no wrong fish: +5 bonus seashells!" : "");
      c.appendChild(txt("p", "pmsg", t)); speak(t, "narr");
      var r = el("div", "row"); r.appendChild(btn("Fish again", "quiet", function () { fishing(back, mode); })); r.appendChild(btn(back === boat ? "Back to the boat" : "Back to the island", "", back)); c.appendChild(r);
      head.appendChild(c); msg.textContent = "";
    }
    if (!S.fishTip) { S.fishTip = 1; save(); }
    GLITTER = bait === "glitter";
    newTarget();
  }

  // ---------- Meaning Match (vocabulary): put each meaning next to its word ----------
  var VOCAB = [
    ["huge", "very, very big"], ["tiny", "very, very small"], ["brave", "not scared, even when it is hard"], ["shiver", "shake because you are cold or scared"],
    ["gloomy", "dark and sad"], ["sparkle", "shine with little flashes of light"], ["nibble", "eat with tiny bites"], ["giggle", "a little happy laugh"],
    ["soggy", "very wet and squishy"], ["grumpy", "in a bad mood"], ["swift", "very fast"], ["peek", "take a quick look"],
    ["tumble", "fall and roll over"], ["whisper", "talk very quietly"], ["gather", "bring things together into one place"], ["clever", "good at thinking"],
    ["fragile", "easy to break"], ["enormous", "even bigger than huge"], ["drowsy", "sleepy"], ["sturdy", "strong and hard to break"],
    ["sniff", "smell with short breaths"], ["dash", "run very fast for a short way"], ["curious", "wanting to find out about things"], ["scold", "tell someone off for doing something wrong"],
    ["glimmer", "a small, soft light"], ["tangled", "twisted up in knots"], ["cozy", "warm and comfy"], ["chilly", "a little bit cold"]
  ];
  window.__VOCAB = VOCAB;
  var VOCAB_CLASH = [["huge", "enormous"], ["swift", "dash"], ["sparkle", "glimmer"], ["sturdy", "fragile"], ["gloomy", "grumpy"], ["tiny", "huge"], ["drowsy", "cozy"], ["chilly", "shiver"]];
  var VOCAB_NOW = null;
  function vocabSet(n) {
    var V = VOCAB_NOW || VOCAB;
    var recent = S.recentV || [], pool = shuffle(V.filter(function (v) { return recent.indexOf(v[0]) < 0; })), out = [];
    if (pool.length < n * 3) pool = pool.concat(shuffle(V.filter(function (v) { return pool.indexOf(v) < 0; })));
    pool.forEach(function (v) {
      if (out.length >= n) return;
      if (out.some(function (o) { return VOCAB_CLASH.some(function (c) { return c.indexOf(o[0]) >= 0 && c.indexOf(v[0]) >= 0; }); })) return;
      out.push(v);
    });
    S.recentV = recent.concat(out.map(function (v) { return v[0]; })).slice(-15); save();
    return out;
  }
  var FERN_VOCAB = [
    ["timid", "shy and a little scared"], ["burrow", "a hole an animal digs to live in"], ["bloom", "when a flower opens up"], ["nimble", "quick and light on your feet"],
    ["meadow", "a big field of grass and flowers"], ["dew", "tiny drops of water on grass in the morning"], ["rustle", "the soft sound of leaves moving"], ["soar", "fly high in the sky"],
    ["perch", "sit on a branch, like a bird"], ["canopy", "the leafy roof at the top of a forest"], ["hollow", "empty inside"], ["trail", "a little path in the woods"],
    ["ripple", "a tiny wave on water"], ["fetch", "go get something and bring it back"], ["creep", "move slowly and quietly"], ["lantern", "a light you can carry"],
    ["acorn", "the nut of an oak tree"], ["sprout", "a baby plant just starting to grow"]
  ];
  var WM_HOSTS = {
    tiki: { title: "Tiki Word Match", list: function () { return VOCAB; }, intro: "The tiki head rumbles: \"Jumble mixed up what my words mean! Move each meaning next to the right word. Then tap Check.\"", say: "Jumble mixed up what my words mean! Move each meaning next to the right word. Then tap Check.", end: "The tiki head smiles: \"You know your words, Card Keeper!\"", back: "jungle", backLabel: "Back to the jungle", key: "vocabDone" },
    frog: { title: "Frog Word Match", list: function () { return FERN_VOCAB; }, intro: "The old frog croaks: \"Ribbit! Jumble mixed up my forest words! Put each meaning next to its word, then tap Check.\"", say: "Ribbit! Jumble mixed up my forest words! Put each meaning next to its word, then tap Check.", end: "The old frog croaks: \"Ribbit! What a clever Card Keeper!\"", back: "f_pond", backLabel: "Back to the pond", key: "vocabFern" }
  };
  function wordMatch(hostId) {
    var HOST = WM_HOSTS[hostId] || WM_HOSTS.tiki; VOCAB_NOW = HOST.list();
    screen(); topbar(HOST.title, island, "Island");
    var ROUNDS = 3, k = 0, miss = 0;
    var head = el("div", "tikihead"); app.appendChild(head);
    head.appendChild(storyBox(HOST.intro, "narr"));
    speak(HOST.say, "narr");
    var setP = progress(app, ROUNDS);
    var box = el("div", "puzzle mm"); app.appendChild(box);
    function round() {
      setP(k); box.innerHTML = "";
      if (k === ROUNDS) return done();
      var set = vocabSet(3), order;
      do { order = shuffle([0, 1, 2]); } while (order.some(function (o, i) { return o === i; })); // every meaning starts in the wrong spot
      var grid = el("div", "mmgrid"), rows = [], locked = [false, false, false], sel = null, firstTry = true;
      box.appendChild(txt("p", "pmsg", "Tap two meanings to swap them, or drag one."));
      set.forEach(function (v, i) {
        var w = el("div", "mmword"); w.appendChild(txt("span", "", v[0]));
        var sw = txt("button", "say sm", "🔊"); sw.type = "button"; sw.setAttribute("aria-label", "Say " + v[0]); sw.addEventListener("click", function () { speak(v[0], "narr"); }); w.appendChild(sw);
        var slot = el("div", "mmslot"); grid.appendChild(w); grid.appendChild(slot); rows.push(slot);
      });
      box.appendChild(grid);
      var cards = order.map(function (o) {
        var c = el("div", "mmmean"); c.dataset.m = o; c.appendChild(txt("span", "", set[o][1]));
        var sb = txt("button", "say sm", "🔊"); sb.type = "button"; sb.setAttribute("aria-label", "Read this meaning");
        sb.addEventListener("pointerdown", function (e) { e.stopPropagation(); }); sb.addEventListener("click", function (e) { e.stopPropagation(); speak(set[o][1], "narr"); }); c.appendChild(sb);
        return c;
      });
      cards.forEach(function (c, i) { rows[i].appendChild(c); hook(c); });
      function slotOf(c) { return rows.indexOf(c.parentNode); }
      function swap(a, b) {
        if (a === b) return; var ia = slotOf(a), ib = slotOf(b); if (locked[ia] || locked[ib]) return;
        rows[ia].appendChild(b); rows[ib].appendChild(a); tone([500, 650], 0.05);
        [a, b].forEach(function (c) { c.classList.remove("wrong"); c.classList.add("pop"); setTimeout(function () { c.classList.remove("pop"); }, 400); });
      }
      function select(c) {
        if (locked[slotOf(c)]) return;
        if (!sel) { sel = c; c.classList.add("sel"); tone([700], 0.04); return; }
        sel.classList.remove("sel"); if (sel !== c) swap(sel, c); sel = null;
      }
      function hook(c) {
        var sx, sy, moved = false, ghost = null;
        c.addEventListener("pointerdown", function (e) {
          if (locked[slotOf(c)]) return; sx = e.clientX; sy = e.clientY; moved = false;
          try { c.setPointerCapture(e.pointerId); } catch (er) {}
        });
        c.addEventListener("pointermove", function (e) {
          if (sx == null) return;
          if (!moved && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) { moved = true; c.classList.add("drag"); if (sel) { sel.classList.remove("sel"); sel = null; } }
          if (moved) c.style.transform = "translate(" + (e.clientX - sx) + "px," + (e.clientY - sy) + "px)";
        });
        function up(e) {
          if (sx == null) return; var wasMoved = moved; sx = null;
          c.classList.remove("drag"); c.style.transform = "";
          if (!wasMoved) return select(c);
          c.style.visibility = "hidden"; var under = document.elementFromPoint(e.clientX, e.clientY); c.style.visibility = "";
          var target = under && under.closest && (under.closest(".mmmean") || (under.closest(".mmslot") && under.closest(".mmslot").firstChild));
          if (target && target !== c && target.classList.contains("mmmean")) swap(c, target);
        }
        c.addEventListener("pointerup", up); c.addEventListener("pointercancel", function () { sx = null; c.classList.remove("drag"); c.style.transform = ""; });
      }
      var r = el("div", "row"), chk = btn("✔ Check", "", function () {
        var right = 0;
        rows.forEach(function (slot, i) {
          var c = slot.firstChild, ok = +c.dataset.m === i;
          if (ok) { right++; if (!locked[i]) { locked[i] = true; c.classList.add("right"); } }
          else { c.classList.remove("wrong"); void c.offsetWidth; c.classList.add("wrong"); }
        });
        if (sel) { sel.classList.remove("sel"); sel = null; }
        if (right === 3) {
          if (firstTry) { S.vstars = (S.vstars || 0) + 1; }
          ding(); var m = firstTry ? "PERFECT! All three match!" : "All three match! Great checking!"; box.querySelector(".pmsg").textContent = m; speak(m, "narr");
          chk.disabled = true; setTimeout(function () { k++; round(); }, 1500);
        } else {
          firstTry = false; miss++; buzz();
          var m2 = right ? right + (right === 1 ? " is" : " are") + " right! Read the red ones again and try a swap." : "Not yet! Read each word and its meaning again."; box.querySelector(".pmsg").textContent = m2; speak(m2, "narr");
        }
      });
      r.appendChild(chk); box.appendChild(r);
    }
    function done() {
      var first = !S[HOST.key], n = (first ? 15 : 5) + (miss === 0 ? 5 : 0), newCard = HOST.card && !S.cards[HOST.card];
      S[HOST.key] = true; save(); addShells(n); tada();
      box.appendChild(txt("h2", "", miss === 0 ? "Perfect word wizard!" : "You matched them all!"));
      var line = HOST.end + " You get " + n + " seashells." + (miss === 0 ? " No mistakes!" : "");
      box.appendChild(txt("p", "pmsg", line)); speak(line.replace(/\\"/g, ""), "narr");
      var r = el("div", "row"); r.appendChild(btn("Play again", "quiet", function () { wordMatch(hostId); })); r.appendChild(btn(HOST.backLabel, "", function () { if (newCard) giveCards([{ id: HOST.card, shiny: miss === 0 }], function () { area(HOST.back); }); else area(HOST.back); })); box.appendChild(r);
    }
    round();
  }

  // ================= Fernwood Isle =================
  // Sentence puzzles: put the word cards in order. Capital letter = first word, period = last word.
  var SENT1 = [
    ["The cat naps.", "🐱"], ["I see a frog.", "🐸"], ["The sun is hot.", "☀️"], ["Fish can swim.", "🐟"], ["The dog runs.", "🐶"],
    ["Birds can fly.", "🐦"], ["I like cake.", "🎂"], ["The hat is red.", "🎩"], ["Frogs can jump.", "🐸"], ["The moon is up.", "🌙"],
    ["We dig in sand.", "🏖️"], ["The bee is busy.", "🐝"], ["My boat is big.", "⛵"], ["The owl hoots.", "🦉"], ["Leaves are green.", "🍃"]
  ];
  var SENT2 = [
    ["The fox runs very fast.", "🦊"], ["The owl sleeps all day.", "🦉"], ["My boat has a sail.", "⛵"], ["The pig rolls in mud.", "🐷"],
    ["The bunny hops to me.", "🐰"], ["I can climb the tree.", "🌳"], ["We fish in the river.", "🎣"], ["The duck swims in a pond.", "🦆"],
    ["A snail is very slow.", "🐌"], ["The squirrel eats a nut.", "🐿️"], ["My friend has a kite.", "🪁"], ["The baby bird is hungry.", "🐣"]
  ];
  var SENT3 = [
    ["Jumble mixed up all the words.", "🎩"], ["The squirrel hides nuts in trees.", "🐿️"], ["Mossbun has ears like big ferns.", "🐰"],
    ["My Elamon friends help me read.", "📖"], ["The storm blew the cards away.", "🌪️"], ["Glowing mushrooms light the dark path.", "🍄"],
    ["We climbed to the top of the tree.", "🌳"], ["The frog sat on a mossy log.", "🐸"]
  ];
  window.__SENTS = SENT1.concat(SENT2, SENT3);
  function freshSent(pool, n) {
    var recent = S.recentS || [], out = shuffle(pool.filter(function (x) { return recent.indexOf(x[0]) < 0; }));
    if (out.length < n) out = out.concat(shuffle(pool.filter(function (x) { return out.indexOf(x) < 0; })));
    out = out.slice(0, n); S.recentS = recent.concat(out.map(function (x) { return x[0]; })).slice(-20); save();
    return out;
  }
  // build a sentence from word cards. opts: {pic, prompt, decoys:[...], mush:true}
  function sentenceOrder(parent, sentence, opts, done) {
    opts = opts || {};
    var words = sentence.split(" "), miss = 0, placed = [];
    var box = el("div", "puzzle sent" + (opts.mush ? " mush" : ""));
    box.dataset.ans = sentence;
    if (opts.prompt) box.appendChild(txt("p", "pmsg", opts.prompt));
    var top = el("div", "sentpic");
    if (opts.pic) top.appendChild(txt("span", "pic", opts.pic));
    var say = txt("button", "say", "🔊"); say.type = "button"; say.setAttribute("aria-label", "Read the sentence"); say.style.display = "none";
    say.addEventListener("click", function () { speak(sentence, "narr"); }); top.appendChild(say);
    box.appendChild(top);
    var line = el("div", "sentline"); box.appendChild(line);
    var pool = el("div", "sentpool"); box.appendChild(pool);
    var msg = txt("p", "pmsg small", "Tap the words in order. The word with a Capital letter goes first. The word with the period goes last."); box.appendChild(msg);
    var tools = el("div", "row"), undo = btn("↶ Undo", "quiet small", function () { if (!placed.length) return; var t = placed.pop(); t.classList.remove("used"); t.disabled = false; drawLine(); });
    tools.appendChild(undo); box.appendChild(tools);
    var all = words.concat(opts.decoys || []), order;
    var tries = 0;
    do { order = shuffle(all.map(function (w, i) { return i; })); tries++; } while (tries < 20 && order.slice(0, words.length).every(function (o, i) { return o === i; }));
    var tiles = order.map(function (i) {
      var t = txt("button", "stile", all[i]); t.type = "button"; t.dataset.w = all[i];
      t.addEventListener("click", function () { if (t.disabled) return; placed.push(t); t.classList.add("used"); t.disabled = true; tone([500 + placed.length * 60], 0.04); drawLine(); if (placed.length === words.length) check(); });
      pool.appendChild(t); return t;
    });
    function drawLine() {
      line.innerHTML = "";
      for (var i = 0; i < words.length; i++) { var c = el("span", "sslot" + (placed[i] ? " full" : "")); c.textContent = placed[i] ? placed[i].dataset.w : ""; line.appendChild(c); }
    }
    drawLine();
    function check() {
      var got = placed.map(function (t) { return t.dataset.w; }).join(" ");
      if (got === sentence) {
        line.classList.add("right"); ding(); speak(sentence, "narr");
        msg.textContent = miss === 0 ? "PERFECT! " + sentence : "You fixed it! " + sentence;
        tiles.forEach(function (t) { t.disabled = true; });
        setTimeout(function () { box.remove(); done(miss); }, 1500);
        return;
      }
      miss++; buzz(); say.style.display = "";
      // keep the words that are right at the start, send the rest back
      var k = 0; while (k < placed.length && placed[k].dataset.w === words[k]) k++;
      line.classList.remove("wrong"); void line.offsetWidth; line.classList.add("wrong");
      var hint = k === 0 ? "Look for the word with the capital letter. It goes first!" : "The first " + (k === 1 ? "word is" : k + " words are") + " right! Read it out loud and try the next word.";
      if (got.toLowerCase() !== sentence.toLowerCase() && k === words.length - 1) hint = "Almost! Which word has the period? It goes last.";
      if (opts.pic) hint += " Look at the picture too.";
      msg.textContent = hint; speak(hint, "narr");
      setTimeout(function () { while (placed.length > k) { var t = placed.pop(); t.classList.remove("used"); t.disabled = false; } drawLine(); }, 700);
    }
    parent.appendChild(box);
  }
  function sentenceRounds(title, back, intro, list, opts, finish) {
    screen(); topbar(title, back, back === island ? "Island" : "Back");
    var k = 0, miss = 0;
    var head = el("div"); app.appendChild(head);
    if (intro) { if (intro.jumble) jumbleSays(head, intro.mood || "wink", intro.text, null); else { head.appendChild(storyBox(intro.text, "narr")); speak(intro.text, "narr"); } }
    var setP = progress(app, list.length), areaEl = el("div"); app.appendChild(areaEl);
    function round() {
      setP(k); areaEl.innerHTML = "";
      if (opts.between) opts.between(k, head);
      if (k === list.length) return finish(miss);
      sentenceOrder(areaEl, list[k][0], { pic: list[k][1], prompt: opts.prompt ? opts.prompt(k) : "Fix the sentence!", decoys: opts.decoys ? opts.decoys(k) : null, mush: opts.mush }, function (m) { miss += m; k++; round(); });
    }
    round();
  }

  // ---------- Fernwood stations ----------
  function fernSign() {
    sentenceRounds("Fernwood Sign", island, { text: "Welcome to Fernwood! Jumble mixed up the ORDER of the words on every sign. Put the words back in order." },
      freshSent(SENT1, 3), { prompt: function () { return "Fix the sign!"; } }, function (miss) { finishStation("f_sign", miss, null, 15, island); });
  }
  var DOORS = [
    { col: "red", say: "My door is red like a strawberry.", pic: "🍓", hex: "#d9463b" },
    { col: "blue", say: "My door is blue like the sky.", pic: "🌤️", hex: "#3a9ab0" },
    { col: "yellow", say: "My door is yellow like the sun.", pic: "🌞", hex: "#e8b730" },
    { col: "green", say: "My door is green like a frog.", pic: "🐸", hex: "#3f8a3a" }
  ];
  var DOOR_HINT = [
    ["Please take this to the strawberry door.", "red"], ["This letter goes to the sky door.", "blue"],
    ["Bring this to the sunny door.", "yellow"], ["This is for the frog door.", "green"]
  ];
  function fernMail() {
    var letters = shuffle(DOOR_HINT).slice(0, 3), k = 0, miss = 0;
    screen(); topbar("Mixed-up Mail", island, "Island");
    var head = el("div"); app.appendChild(head);
    var t0 = "The Grabbagers mixed up the village mail! Fix each letter, then deliver it to the right door.";
    head.appendChild(storyBox(t0, "narr")); speak(t0, "narr");
    var setP = progress(app, 3), areaEl = el("div"); app.appendChild(areaEl);
    function round() {
      setP(k); areaEl.innerHTML = "";
      if (k === 3) return finishStation("f_mail", miss, null, 20, island);
      var L = letters[k];
      sentenceOrder(areaEl, L[0], { pic: "✉️", prompt: "Fix the letter!" }, function (m) { miss += m; deliver(L); });
    }
    function deliver(L) {
      var box = el("div", "puzzle"); areaEl.appendChild(box);
      box.appendChild(txt("p", "pmsg", "\"" + L[0] + "\" Which door gets this letter?"));
      speak(L[0] + " Which door gets this letter?", "narr");
      var row = el("div", "doors");
      shuffle(DOORS).forEach(function (d) {
        var b = el("button", "door", '<span class="dpic">' + d.pic + '</span>'); b.type = "button"; b.style.background = d.hex;
        b.setAttribute("aria-label", d.col + " door"); b.appendChild(txt("span", "dl", d.col));
        b.addEventListener("click", function () {
          if (d.col === L[1]) { ding(); b.classList.add("right"); speak("Delivered! " + d.say, "narr"); box.querySelector(".pmsg").textContent = "Delivered! The house says: \"Thank you!\""; setTimeout(function () { k++; round(); }, 1300); }
          else { miss++; buzz(); b.classList.add("wrong"); var h = "Not that one. Read the letter again: what is the door like?"; box.querySelector(".pmsg").textContent = h; speak(h, "narr"); }
        });
        row.appendChild(b);
      });
      box.appendChild(row);
    }
    round();
  }
  var DECOYS = ["cat", "jump", "blue", "big", "the", "up", "fast", "red", "sat"];
  function fernShrooms() {
    sentenceRounds("Mushroom Hop", island, { text: "The mushrooms have words on them! Hop on them in order to make the sentence. Watch out: one mushroom is a trick!" },
      freshSent(SENT2, 3), { mush: true, prompt: function () { return "Hop on the mushrooms in sentence order!"; },
        decoys: function (k) { return [pick(DECOYS)]; } }, function (miss) { finishStation("f_shrooms", miss, null, 20, island); });
  }
  function fernBunny() {
    var story = [["Mossbun is a shy bunny.", "🐰"], ["It hides in the tall grass.", "🌾"], ["I will be a kind friend.", "💚"]];
    sentenceRounds("Shy Mossbun", island, { text: "Something is peeking out of the reeds... It's a baby Elamon! It's very shy. Read it a little story to show you're friendly." },
      story, { prompt: function (k) { return ["Read Mossbun a story!", "Keep reading softly...", "One more!"][k]; } }, function (miss) {
        S.fern.f_bun = { done: true, perfect: miss === 0 }; addShells(15 + (miss === 0 ? 5 : 0)); save();
        var ov = overlay(); ov.box.appendChild(txt("h2", "", "Mossbun hops out!"));
        var im = el("img", "bob"); im.src = IMG.mossbun; im.alt = "Mossbun"; im.style.cssText = "height:170px;display:block;margin:0 auto"; ov.box.appendChild(im);
        ov.box.appendChild(txt("p", "", "Mossbun loved your story! You give it a berry snack. It wiggles its fern ears and wants to come with you!"));
        speak("Mossbun loved your story! It wants to come with you!", "narr"); tada();
        var r = el("div", "row"); r.appendChild(btn("🍓 Yay!", "", function () { ov.close(); giveCards([{ id: "mossbun", shiny: miss === 0 }], island); })); ov.box.appendChild(r);
      });
  }
  function fernClimb() {
    var list = freshSent(SENT2, 2).concat(freshSent(SENT3, 3));
    screen(); topbar("Great Tree Climb", island, "Island");
    var k = 0, miss = 0;
    var wrap = el("div", "climbwrap"); app.appendChild(wrap);
    var tree = el("div", "climbtree"); wrap.appendChild(tree);
    for (var i = 0; i < 5; i++) tree.appendChild(el("i", "branch"));
    var me = el("img", "climber"); me.src = IMG[deckMon()]; me.alt = ""; tree.appendChild(me);
    var right = el("div", "climbright"); wrap.appendChild(right);
    var t0 = "Climb the Great Tree to reach Jumble! Each branch has a mixed-up sentence. Fix it to climb up.";
    right.appendChild(storyBox(t0, "narr")); speak(t0, "narr");
    var areaEl = el("div"); right.appendChild(areaEl);
    function place() { me.style.bottom = (k * 18 + 2) + "%"; tree.querySelectorAll(".branch").forEach(function (b, i) { b.classList.toggle("done", i < k); }); }
    function round() {
      place(); areaEl.innerHTML = "";
      if (k === list.length) return finishStation("f_climb", miss, null, 20, island);
      sentenceOrder(areaEl, list[k][0], { pic: list[k][1], prompt: "Branch " + (k + 1) + " of 5" }, function (m) {
        miss += m; if (m) { me.classList.remove("wobble"); void me.offsetWidth; me.classList.add("wobble"); }
        k++; tone([400 + k * 120, 600 + k * 120], 0.06); round();
      });
    }
    round();
  }
  function fernBoss() {
    var list = freshSent(SENT3, 5);
    var lines = ["Lucky guess!", "Hmph. You read like a Card Keeper.", "Grr! Stop fixing my sentences!", "This is my BIGGEST mix-up!"], moods = ["wink", "happy", "grumpy", "grumpy", "cheer"];
    sentenceRounds("Sentence Showdown", island, { jumble: true, mood: "cheer", text: "You climbed my tree? Then fix THESE sentences! I mixed them up extra good!" }, list,
      { prompt: function () { return "Fix Jumble's sentence!"; }, between: function (k, head) { if (k > 0 && k < list.length) { head.innerHTML = ""; jumbleSays(head, moods[k], lines[k - 1], null); var u = head.querySelector(".unj"); if (u) u.click(); } } },
      function (miss) {
        var areaEl = app.querySelector(".prog"); if (areaEl) areaEl.remove();
        var head = el("div"); app.appendChild(head);
        jumbleSays(head, "sulk", "No fair! You fixed all my sentences! That's it. I'm calling my BROTHERS!", function () {
          fallLetters(head.querySelector("img"));
          setTimeout(function () {
            S.fern.f_boss = { done: true, perfect: miss === 0 }; S.fernDone = true; addShells(40 + (miss === 0 ? 10 : 0)); save();
            giveCards([{ id: "nutmeg", shiny: miss === 0 }], function () {
              var then = function () {
                var ov = overlay(); ov.box.appendChild(txt("h2", "", "Fernwood is fixed!"));
                var im = el("img", "bob"); im.src = IMG.nutmeg; im.alt = "Nutmeg"; im.style.cssText = "height:160px;display:block;margin:0 auto"; ov.box.appendChild(im);
                var tx = "Nutmeg the squirrel came back to the village. Her shop is open! Spend your seashells on bait, snacks and treasures.";
                ov.box.appendChild(txt("p", "", tx)); speak("Fernwood is fixed! " + tx, "narr");
                var r = el("div", "row"); r.appendChild(btn("To the village!", "", function () { ov.close(); area("f_village"); })); ov.box.appendChild(r);
              };
              if (S.cards.mossbun && !S.cards.fernhorn) evolveTo("mossbun", "fernhorn", "Mossbun is so proud of you, its fern ears start to glow!", then); else then();
            });
          }, 1600);
        });
        head.querySelector(".unj").click();
      });
  }
  function fernBossOpen() { return ["f_sign", "f_mail", "f_shrooms", "f_bun", "f_climb"].every(function (x) { return stationDone(x); }); }
  function growSeed() {
    var helper = lineCard("water");
    if (!helper) { return { msg: "The giant acorn is so dry! If only you had a water Elamon... Someone on Ember Isle's Dock Beach might help." }; }
    sentenceRounds("The Giant Acorn", island, { text: "The brambles are too thorny! But this giant acorn looks thirsty. Tell " + CARDS[helper].name + " what to do." },
      [[CARDS[helper].name + " can water the seed.", "💧"]], { prompt: function () { return "Fix the sentence to ask for help!"; } }, function (miss) {
        S.fern.tree = true; addShells(10); save();
        var ov = overlay(); ov.box.appendChild(txt("h2", "", "Splash!"));
        var im = el("img", "bob"); im.src = IMG[helper]; im.alt = ""; im.style.cssText = "height:150px;display:block;margin:0 auto"; ov.box.appendChild(im);
        var tx = CARDS[helper].name + " sprays water on the acorn. It sprouts... and grows into a tree that bends right over the brambles! Now you can reach the Great Tree.";
        ov.box.appendChild(txt("p", "", tx)); speak(tx, "narr"); tada();
        var r = el("div", "row"); r.appendChild(btn("Climb over!", "", function () { ov.close(); area("f_bramble"); })); ov.box.appendChild(r);
      });
    return null;
  }
  function moonQuest() {
    var list = [["The moon shines on the pool.", "🌙"], ["Glintusk swims down deep.", "🌊"], ["A glowing pearl is at the bottom.", "🫧"]];
    sentenceRounds("Moonpool", island, { text: "Glintusk dives into the Moonpool. Three glowing stones have mixed-up sentences. Fix them to light up the pool!" }, list,
      { prompt: function (k) { return "Glowing stone " + (k + 1) + " of 3"; } }, function (miss) {
        S.fern.moon = true; addShells(20); save();
        evolveTo("glintusk", "tidelance", "The moonlight fills the pool... Glintusk swims in circles faster and faster!", function () { area("f_moon"); });
      });
  }

  // ---------- Nutmeg's shop ----------
  var SHOP = [
    { id: "calm", cat: "Fishing bait", ic: "🪱", name: "Calm Bait", cost: 15, txt: "Fish pull more gently on your next fishing trip.", one: true },
    { id: "glitter", cat: "Fishing bait", ic: "✨", name: "Glitter Bait", cost: 20, txt: "Golden Fins love it! Next trip only.", one: true },
    { id: "hearty", cat: "Snacks", ic: "🥕", name: "Hearty Carrot", cost: 10, txt: "Your Elamon starts the next battle with +5 health.", one: true },
    { id: "cookie", cat: "Snacks", ic: "🍪", name: "Star Cookie", cost: 15, txt: "Start the next battle with 2 stars.", one: true },
    { id: "sunblossom", cat: "Snacks", ic: "🌼", name: "Sunblossom", cost: 60, txt: "A magic flower. Fernhorn would LOVE it...", need: function () { return S.cards.fernhorn && !S.cards.bloomwing; } },
    { id: "spoon", cat: "For Krakatoot", ic: "🥄", name: "Sparkle Spoon", cost: 20, txt: "Krakatoot LOVES shiny spoons. In his battle, toss it to stop one big attack!", one: true, need: function () { return S.frost && S.frost.story && !S.frost.kbeat; } },
    { id: "luckycard", cat: "Move cards", ic: "🍀", name: "Lucky Star card", cost: 25, txt: "Adds one more Lucky Star to Emberpup's battle deck (up to 3).", max: 3 },
    { id: "scarf", cat: "Accessories", ic: "🧣", name: "Leaf Scarf", cost: 40, txt: "Always on: +3 health in every battle.", keep: true },
    { id: "bandana", cat: "Accessories", ic: "⭐", name: "Star Bandana", cost: 45, txt: "Always on: start every battle with 1 star.", keep: true },
    { id: "clover", cat: "Accessories", ic: "☘️", name: "Lucky Clover", cost: 35, txt: "Always on: +1 seashell from every hidden spot.", keep: true },
    { id: "secretmap", cat: "Treasure", ic: "🗺️", name: "Secret Map", cost: 200, txt: "Nutmeg found it in an old acorn crate. It shows an island hidden in the mist...", need: function () { return !S.map; } }
  ];
  function shop() {
    if (S.frost && S.frost.wall && !S.frost.story) return nutmegKraken(shop);
    screen(); topbar("Nutmeg's Shop", island, "Village");
    S.acc = S.acc || {}; S.bag = S.bag || {};
    var head = el("div", "shophead"), im = el("img", "bob"); im.src = IMG.nutmeg; im.alt = "Nutmeg the squirrel"; head.appendChild(im);
    var greet = pick(["Welcome, welcome! What can I get you, Card Keeper?", "Fresh bait and tasty snacks! Have a look!", "Oh! A customer! My favorite kind of visitor!"]);
    head.appendChild(storyBox("Nutmeg: \"" + greet + "\"", "narr")); speak(greet, "narr"); app.appendChild(head);
    var grid = el("div", "shopgrid"); app.appendChild(grid);
    var msg = txt("p", "hint", "Tap an item to buy it with seashells."); app.appendChild(msg);
    function owned(it) { return it.keep ? !!S.acc[it.id] : it.max ? (S.luckyN || 0) >= it.max : it.one ? !!S.bag[it.id] : false; }
    function draw() {
      grid.innerHTML = "";
      var cat = "";
      SHOP.forEach(function (it) {
        if (it.need && !it.need()) return;
        if (it.cat !== cat) { cat = it.cat; grid.appendChild(txt("h3", "shopcat", cat)); }
        var have = owned(it), b = el("button", "shopitem" + (have ? " have" : ""), '<span class="sic">' + it.ic + '</span>'); b.type = "button";
        var t = el("span", "stx"); t.appendChild(txt("b", "", it.name)); t.appendChild(txt("span", "", it.txt)); b.appendChild(t);
        b.appendChild(txt("span", "price", have ? (it.keep ? "Wearing ✓" : it.max ? "Max ✓" : "Ready ✓") : "🐚 " + it.cost));
        b.addEventListener("click", function () { buy(it); });
        grid.appendChild(b);
      });
    }
    function buy(it) {
      if (owned(it)) { msg.textContent = it.keep ? "You already have that! It's always on." : "You already have one ready to use."; speak(msg.textContent, "narr"); return; }
      if (S.shells < it.cost) { buzz(); msg.textContent = "You need " + (it.cost - S.shells) + " more seashells for that. Try fishing or exploring!"; speak(msg.textContent, "narr"); return; }
      S.shells -= it.cost; var sc = document.getElementById("shellcount"); if (sc) sc.textContent = "🐚 " + S.shells;
      if (it.id === "secretmap") { S.map = true; save(); tada(); var t2 = "Nutmeg: \"Ooh, a treasure hunter! Look, the map shows a misty island nobody has visited in years. Someone lives in the old lighthouse there...\" Misty Isle is on your sea map now!"; msg.textContent = t2; speak(t2.replace(/\\"/g, ""), "narr"); draw(); return; }
      if (it.keep) S.acc[it.id] = true; else if (it.max) S.luckyN = (S.luckyN || 0) + 1; else if (it.one) S.bag[it.id] = true;
      save(); tada();
      var t = "Thank you! " + it.name + (it.keep ? " is yours. It's always on!" : it.one ? " is ready for next time." : " added!");
      msg.textContent = t; speak("Nutmeg: " + t, "narr");
      if (it.id === "sunblossom") { setTimeout(function () { evolveTo("fernhorn", "bloomwing", "Fernhorn nibbles the Sunblossom... and its fur starts to sparkle!", shop); }, 700); return; }
      draw();
    }
    draw();
  }

  function fernHint(id) {
    var dark = {
      f_landing: fernBossOpen() ? (S.fernDone ? "Fernwood is fixed! Visit Nutmeg's shop in the village." : "Jumble is waiting at the top of the Great Tree!") : "Fix the mixed-up sentences! Tap the numbers. You can fish off the dock, too.",
      f_village: S.fernDone ? (S.frost && S.frost.wall && !S.frost.story ? "Nutmeg is waving at you! Tap her shop. She knows a secret about the ice wall!" : "Nutmeg's shop is open! Tap the stall.") : "The village mail is all mixed up. And the shop is closed...",
      f_glade: "Hop across the word mushrooms. Something is moving in the glowing hollow...",
      f_pond: stationDone("f_bun") ? "The old frog on the log knows big words. Tap the frog!" : "Something is peeking out of the reeds... Tap the frog for a word game.",
      f_bramble: S.fern.tree ? "The new tree bends over the brambles. On to the Great Tree!" : "Thorny brambles block the way. That giant acorn looks thirsty...",
      f_climb: "The Great Tree! Climb it branch by branch.",
      f_top: stationDone("f_boss") ? "You beat Jumble here! Tap the telescope." : (fernBossOpen() ? "Jumble is here! Tap the number when you're ready." : "Jumble is waiting. Finish the other spots first!"),
      f_moon: S.cards.tidelance ? "The Moonpool glows. Tidelance loves it here." : "The Moonpool! Tap the glowing stones."
    };
    return dark[id];
  }
  function fernDraw(id) {
    var s = "";
    if (id === "f_landing") s += '<g data-act="fish" class="tap"><circle cx="214" cy="146" r="9" fill="#164a6e" stroke="#fff" stroke-width="2"/><text x="214" y="149.5" text-anchor="middle" font-size="10">🎣</text><circle cx="214" cy="146" r="15" fill="transparent"/></g>';
    if (id === "f_village") {
      if (S.fernDone) s += '<g data-act="shop" class="tap"><image href="' + IMG.nutmeg + '" x="250" y="122" width="34" height="40"/><circle cx="244" cy="120" r="8" fill="#ffd23a" stroke="#fff" stroke-width="1.5"/><text x="244" y="123.5" text-anchor="middle" font-size="9">🛒</text><rect x="222" y="112" width="66" height="60" fill="transparent"/></g>';
      else s += '<g data-act="closed" class="tap"><rect x="226" y="148" width="36" height="12" rx="2" fill="#6e4220" stroke="#ffd23a" stroke-width=".8"/><text x="244" y="156.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="6.5" fill="#fff">CLOSED</text></g>';
    }
    if (id === "f_pond") {
      s += '<g data-act="frog" class="tap bob"><circle cx="184" cy="116" r="9" fill="#fff" stroke="#3f8a3a" stroke-width="1.4"/><text x="184" y="120" text-anchor="middle" font-size="11">🐸</text><circle cx="184" cy="116" r="14" fill="transparent"/></g>';
      if (!S.cards.mossbun) s += '<image class="peek" href="' + IMG.mossbun + '" x="352" y="150" width="26" height="36" opacity=".95"/>';
    }
    if (id === "f_bramble") {
      if (S.fern.tree) s += '<g class="grown"><path d="M240 178 C 250 120, 200 70, 140 64" stroke="#6e4220" stroke-width="9" fill="none" stroke-linecap="round"/><path d="M240 178 C 250 120, 200 70, 140 64" stroke="#8a5a2a" stroke-width="5" fill="none" stroke-linecap="round"/>' +
        [[150, 60], [170, 58], [190, 66], [206, 78], [220, 96], [232, 116], [182, 52], [162, 70]].map(function (p) { return '<ellipse cx="' + p[0] + '" cy="' + p[1] + '" rx="11" ry="7" fill="#4caf50" stroke="#2e7d32" stroke-width="1"/>'; }).join("") + '</g>';
      else s += '<g data-act="acorn" class="tap"><circle cx="238" cy="170" r="22" fill="#fff6c9" opacity=".25" class="glow"/><rect x="214" y="150" width="50" height="40" fill="transparent"/></g>';
    }
    if (id === "f_top") {
      if (!stationDone("f_boss")) s += '<image href="' + IMG.j_wink + '" x="166" y="100" width="40" height="46" opacity="' + (fernBossOpen() ? 1 : .7) + '"/>';
      s += '<g data-act="telescope" class="tap"><rect x="196" y="104" width="22" height="30" fill="transparent"/></g>';
    }
    if (id === "f_moon") {
      var sw = lineCard("water");
      if (sw) s += '<g data-act="swimmer" class="tap"><image class="bob" href="' + IMG[sw] + '" x="140" y="150" width="' + (sw === "tidelance" ? 56 : 46) + '" height="' + (sw === "tidelance" ? 56 : 46) + '"/></g>';
      if (!S.fern.moon && S.cards.glintusk) s += '<g data-act="moon" class="tap">' + [[200, 196], [236, 184], [268, 200]].map(function (p) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="6" fill="#bff4ff" class="glow"/>'; }).join("") + '<rect x="190" y="176" width="90" height="34" fill="transparent"/></g>';
    }
    return s;
  }
  function fernAct(a, id, say) {
    if (a === "fish") { tone([500, 700], 0.06); fishing(island); return true; }
    if (a === "shop") { tone([600, 800], 0.06); shop(); return true; }
    if (a === "closed") { say("The shop is closed. A note says: \"Gone hiding from Jumble! Back soon. - Nutmeg\""); return true; }
    if (a === "frog") { tone([300, 200], 0.08); wordMatch("frog"); return true; }
    if (a === "acorn") { var r = growSeed(); if (r) { say(r.msg); buzz(); } return true; }
    if (a === "telescope") { say(stationDone("f_boss") ? "You look through the telescope... Far away, something glitters under the waves. Glimmer Reef!" : "Jumble is standing in front of the telescope. Hmph!"); return true; }
    if (a === "moon") { tone([700, 900], 0.06); moonQuest(); return true; }
    return false;
  }

  // Narwee is tangled in a Grabbager net on Dock Beach (after Jumble is beaten)
  function rescue() {
    screen(); topbar("Tangled in a Net", island, "Island");
    var pool = shuffle([["fish", "🐟"], ["crab", "🦀"], ["shell", "🐚"], ["wave", "🌊"], ["seal", "🦭"], ["boat", "⛵"], ["whale", "🐋"], ["squid", "🦑"], ["star", "⭐"], ["sand", "🏖️"]]).slice(0, 3), k = 0, miss = 0;
    var pic = el("div", "rescuepic"), im = el("img", "shiver"); im.src = IMG.narwee_net; im.alt = "A baby narwhal tangled in a net"; pic.appendChild(im); app.appendChild(pic);
    var knots = txt("p", "knots", ""); app.appendChild(knots);
    var intro = storyBox("A baby narwhal is stuck in a Grabbager net! Each knot has a mixed-up word. Fix all 3 words to untie the net.", "narr"); app.appendChild(intro);
    speak("A baby narwhal is stuck in a Grabbager net! Fix all 3 words to untie it.", "narr");
    var area2 = el("div"); app.appendChild(area2);
    function show() { knots.textContent = "Knots left: " + "🪢".repeat(pool.length - k); }
    function round() {
      area2.innerHTML = ""; show();
      if (k === pool.length) return free();
      tileWord(area2, pool[k][0], { pic: pool[k][1], prompt: "Fix the word to untie this knot!" }, function (m) { miss += m; k++; tone([500, 800], 0.06); round(); });
    }
    function free() {
      area2.innerHTML = ""; intro.remove(); im.src = IMG.narwee; im.alt = "Narwee"; im.className = "bob"; knots.textContent = "The net falls off!";
      tada(); addShells(10);
      var st = storyBox("The net falls off! The baby narwhal is free! It bounces happily. You give it a snack... it wants to come with you!", "narr"); area2.appendChild(st);
      speak("The net falls off! The baby narwhal is free! It wants to come with you!", "narr");
      var r = el("div", "row"); r.appendChild(btn("🐟 Give a snack", "", function () {
        giveCards([{ id: "narwee", shiny: miss === 0 }], function () {
          var ov = overlay(); ov.box.appendChild(txt("h2", "", "Narwee wants to show you something!"));
          var i2 = el("img", "bob"); i2.src = IMG.narwee; i2.alt = "Narwee"; i2.style.cssText = "height:150px;display:block;margin:0 auto"; ov.box.appendChild(i2);
          ov.box.appendChild(txt("p", "", "Narwee knows a secret way into the Hidden Cove: a dark Sea Tunnel next to Dock Beach. Narwee will swim next to your boat from now on!"));
          speak("Narwee knows a secret way into the Hidden Cove! Follow the Sea Tunnel next to Dock Beach.", "narr");
          var r2 = el("div", "row"); r2.appendChild(btn("Let's go!", "", function () { ov.close(); area("beach"); })); ov.box.appendChild(r2);
        });
      }));
      area2.appendChild(r);
    }
    round();
  }
  function evolveTo(from, to, line, after) {
    var ov = overlay();
    ov.box.appendChild(txt("h2", "", "What's happening?"));
    var stage = el("div"); stage.style.cssText = "display:flex;justify-content:center;align-items:center;min-height:240px";
    var a = el("img", "glow"); a.src = IMG[CARDS[from].img]; a.alt = CARDS[from].name; a.style.cssText = "height:220px;transition:transform .5s, opacity .5s";
    stage.appendChild(a); ov.box.appendChild(stage);
    var p = txt("p", "", line); ov.box.appendChild(p); speak(line, "narr");
    var n = 0, iv = setInterval(function () {
      n++; a.style.transform = "scale(" + (n % 2 ? 1.15 : .9) + ")"; tone([400 + n * 80], 0.06);
      if (n > 7) {
        clearInterval(iv); a.src = IMG[CARDS[to].img]; a.alt = CARDS[to].name; a.style.transform = "scale(1.05)"; tada();
        var t = CARDS[from].name + " evolved into " + CARDS[to].name + "!"; p.textContent = t; speak(t, "narr");
        S.cards[to] = { shiny: false }; save();
        var r = el("div", "row"); r.appendChild(btn("Wow!", "", function () { ov.close(); if (after) after(); })); ov.box.appendChild(r);
      }
    }, 380);
  }
  function evolve() {
    var ov = overlay();
    ov.box.appendChild(txt("h2", "", "What's happening?"));
    var stage = el("div"); stage.style.cssText = "display:flex;justify-content:center;align-items:center;min-height:240px";
    var a = el("img", "glow"); a.src = IMG.emberpup; a.alt = "Emberpup"; a.style.cssText = "height:220px;transition:transform .5s, opacity .5s";
    stage.appendChild(a); ov.box.appendChild(stage);
    var p = txt("p", "", "Emberpup is glowing..."); ov.box.appendChild(p);
    speak("Emberpup is glowing!", "narr");
    var n = 0, iv = setInterval(function () {
      n++; a.style.transform = "scale(" + (n % 2 ? 1.15 : .9) + ")"; tone([400 + n * 80], 0.06);
      if (n > 7) {
        clearInterval(iv); a.src = IMG.flarefox; a.alt = "Flarefox"; a.style.transform = "scale(1.05)"; tada();
        p.textContent = "Emberpup evolved into Flarefox!"; speak("Emberpup evolved into Flarefox!", "narr");
        S.cards.flarefox = { shiny: false }; save();
        var r = el("div", "row"); r.appendChild(btn("Wow!", "", function () { ov.close(); var c = overlay(); c.box.appendChild(txt("h2", "", "Ember Isle is fixed!")); c.box.appendChild(txt("p", "", "You got the Flarefox card too. Wait... do you hear that? Someone is crying down on Dock Beach!")); var r2 = el("div", "row"); r2.appendChild(btn("Back to the island", "", function () { c.close(); area("beach"); })); c.box.appendChild(r2); speak("Ember Isle is fixed! Wait, do you hear that? Someone is crying down on Dock Beach!", "narr"); }));
        ov.box.appendChild(r);
      }
    }, 380);
  }

  // =====================================================================
  // ===== NEW (Dec 2026): Sporelet, Misty Isle, Glimmer Reef, Thunder Cliffs
  // =====================================================================
  function isNewIsle(id) { return /^(m|r|t|i|k)_/.test(id); }

  // ---------- new cards ----------
  Object.assign(CARDS, {
    sporelet: { name: "Sporelet", el: "Plant", stage: "Wild Elamon", img: "sporelet", num: "016", fact: "When it giggles, little glowing spores puff out of its cap.", how: "Calm the wild Elamon in the Mushroom Glade's glowing hollow" },
    barnaby: { name: "Captain Barnaby", el: "Friend", stage: "Old sailor", img: "barnaby", num: "F02", fact: "He has sailed every sea, and he still sings sea songs to his wrench.", crew: true, how: "Build the submarine with Captain Barnaby" },
    finnip: { name: "Finnip", el: "Water", stage: "Stage 1 · Old Friend", img: "finnip", num: "017", fact: "Finnip remembers Elex from his very first adventure!", how: "Free the little shark in the Kelp Forest" },
    chompfin: { name: "Chompfin", el: "Water", stage: "Stage 2", img: "chompfin", num: "018", fact: "Its speed stripes glow when it zooms through the water.", how: "Finnip evolves when Glimmer Reef is fixed" },
    megalojaw: { name: "Megalojaw", el: "Water", stage: "Stage 3", img: "megalojaw", num: "019", fact: "It can swim down to the very deepest, darkest part of the sea.", how: "A secret deep in the Trench..." },
    jellop: { name: "Jellop", el: "Water", stage: "Wild Elamon", img: "jellop", num: "020", fact: "It glows softly so little fish never feel scared of the dark.", how: "Calm the glowing jelly in the Glow Cave" },
    shelly: { name: "Old Shelly", el: "Friend", stage: "Wise sea turtle", img: "turtle", num: "F03", fact: "She is 200 years old and knows every word in the ocean.", crew: true, how: "Win Old Shelly's Word Match in the Turtle Grotto" },
    snorkel: { name: "Snorkel Grabbager", el: "Crew", stage: "Jumble's crew", img: "grab_snork", num: "C03", fact: "He wears flippers on the wrong feet. Flap, flap!", crew: true, how: "Catch the Grabbager at the Sunken Ship" },
    bumble: { name: "Bumble", el: "Trickster", stage: "Jumble's brother", img: "b_laugh", num: "J02", fact: "He mixes up his vowel sounds. He calls his boat a \"beet\"!", boss: true, how: "Beat Bumble in his Bubble Lair" },
    zappip: { name: "Zappip", el: "Spark", stage: "Stage 1 · Old Friend", img: "zappip", num: "021", fact: "Zappip remembers Elex from his very first adventure!", how: "Find who is charging up on Cloud Peak" },
    voltwing: { name: "Voltwing", el: "Spark", stage: "Stage 2", img: "voltwing", num: "022", fact: "It can fly right through a thunder cloud and come out sparkling.", how: "Zappip evolves when Thunder Cliffs is fixed" },
    stormfang: { name: "Stormfang", el: "Spark", stage: "Stage 3", img: "stormfang", num: "023", fact: "Lightning stripes glow on its fur when it is ready to help.", how: "A secret crystal cave..." },
    ramsey: { name: "Prof. Ramsey", el: "Friend", stage: "Wise old ram", img: "ram", num: "F04", fact: "He knits a new scarf every time a storm rolls in.", crew: true, how: "Win Professor Ramsey's Word Match in Cliffside Village" },
    raincoat: { name: "Raincoat Grabbager", el: "Crew", stage: "Jumble's crew", img: "grab_rain", num: "C04", fact: "His umbrella blew inside out. Again.", crew: true, how: "Catch the Grabbager on the Lightning Bridge" },
    runner: { name: "Speedy Grabbager", el: "Crew", stage: "Jumble's crew", img: "grab_run", num: "C05", fact: "He is fast, but he always forgets which way he was running.", crew: true, how: "Spot the Grabbager dashing through Cliffside Village" },
    rumble: { name: "Rumble", el: "Trickster", stage: "Jumble's brother", img: "rumble", num: "J03", fact: "He booms everything backwards. \"What a TINY mountain!\"", boss: true, how: "Beat Rumble on Storm Peak" }
  });

  // ---------- new battle families, moves and wild Elamons ----------
  Object.assign(MOVES, {
    sporepuff: { name: "Spore Puff", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    bop: { name: "Bouncy Bop", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    capshield: { name: "Cap Shield", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    giggle: { name: "Giggle Fit", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    munch: { name: "Mushroom Munch", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    sporestorm: { name: "Silly Spore Storm", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    zap: { name: "Zap", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    static: { name: "Static Pounce", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    sparkshield: { name: "Spark Shield", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    charge: { name: "Charge Up", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    recharge: { name: "Recharge", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    thunderbolt: { name: "Thunderbolt", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    chomp: { name: "Chomp", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    finslap: { name: "Fin Slap", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    zoom: { name: "Zoom", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    megachomp: { name: "Mega Chomp", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    sting: { name: "Jelly Sting", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    wobble: { name: "Wobble Bonk", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    glowup: { name: "Glow Up", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    glowstorm: { name: "Glow Storm", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 }
  });
  Object.assign(FAMILY, {
    shroom: { el: "plant", label: "Plant", col: "#3f9a3a", special: "sporestorm", deck: function () { return ["sporepuff", "sporepuff", "sporepuff", "bop", "capshield", "capshield", "giggle", "giggle", "munch", "munch"]; } },
    spark: { el: "spark", label: "Spark", col: "#d9a400", special: "thunderbolt", deck: function () { return ["zap", "zap", "zap", "static", "sparkshield", "sparkshield", "charge", "charge", "recharge", "recharge"]; } },
    shark: { el: "water", label: "Water", col: "#2a8ad0", special: "megachomp", deck: function () { return ["chomp", "chomp", "chomp", "finslap", "bubble", "bubble", "zoom", "zoom", "coolwave", "coolwave"]; } },
    jelly: { el: "water", label: "Water", col: "#2a8ad0", special: "glowstorm", deck: function () { return ["sting", "sting", "sting", "wobble", "bubble", "bubble", "glowup", "glowup", "coolwave", "coolwave"]; } }
  });
  Object.assign(FOES, {
    sporelet: { name: "Wild Sporelet", img: "sporelet", el: "plant", label: "Plant", col: "#3f9a3a", hp: 16, peek: true, ic: "🍄", friend: "sporelet", snack: "🍓 Give a berry", moves: [["Spore Puff", 3], ["Bouncy Bop", 4], ["Giggle Fit", 0, "it giggles so hard it falls over! Nothing happens."]] },
    jellop: { name: "Wild Jellop", img: "jellop", el: "water", label: "Water", col: "#2a8ad0", hp: 18, peek: true, ic: "🪼", friend: "jellop", snack: "🦐 Give a shrimp snack", moves: [["Jelly Sting", 3], ["Wobble Bonk", 4], ["Glow Up", 0, "it glows a pretty purple. Nothing happens!"]] },
    snorkelgrab: { name: "Snorkel Grabbager", img: "grab_snork", el: "crew", label: "Crew", col: "#6b5640", hp: 16, peek: true, crew: true, ic: "🤿", card: "snorkel", moves: [["Flipper Flap", 3], ["Sneaky Swipe", 2]] },
    raingrab: { name: "Raincoat Grabbager", img: "grab_rain", el: "crew", label: "Crew", col: "#6b5640", hp: 16, peek: true, crew: true, ic: "☂️", card: "raincoat", moves: [["Umbrella Poke", 3], ["Sneaky Swipe", 2], ["Umbrella Flip", 0, "the wind blows its umbrella inside out! Nothing happens."]] },
    bumble: { name: "Bumble", img: "b_laugh", el: "trick", label: "Trickster", col: "#2a9a8a", hp: 22, ic: "🫧", moves: [["Bubble Bop", 3], ["Soggy Splash", 4], ["Trip on Robe", 0, "he trips on his long robe! Splat! Nothing happens."]], onWin: bumbleShoreWin }
  });
  // themed crew: first catch gives their card
  ["snorkelgrab", "raingrab"].forEach(function (k) {
    FOES[k].onWin = function (box, say, back, q) {
      var f = FOES[k]; addShells(10);
      say("Eek! You caught the " + f.name + "! He drops 10 seashells."); speak("You caught the " + f.name + "! 10 seashells!", "narr");
      var r3 = el("div", "row"); r3.appendChild(btn("Keep exploring", "", function () { if (!S.cards[f.card]) giveCards([{ id: f.card, shiny: false }], back); else back(); })); box.appendChild(r3);
    };
  });

  // ---------- word lists ----------
  // vowel teams (Glimmer Reef)
  var VT = {
    ee: [["bee", "🐝"], ["tree", "🌳"], ["feet", "🦶"], ["sheep", "🐑"], ["cheese", "🧀"], ["seed", "🌱"], ["queen", "👸"], ["wheel", "🛞"], ["three", "3️⃣"], ["jeep", "🚙"], ["sleep", "😴"], ["teeth", "🦷"]],
    ea: [["sea", "🌊"], ["leaf", "🍃"], ["peach", "🍑"], ["seal", "🦭"], ["beach", "🏖️"], ["tea", "🍵"], ["bean", "🫘"], ["meat", "🍖"], ["read", "📖"], ["eat", "🍽️"], ["team", "🤝"], ["beak", "🐦"]],
    ai: [["rain", "🌧️"], ["snail", "🐌"], ["mail", "📬"], ["sail", "⛵"], ["tail", "🐕"], ["nail", "💅"], ["chain", "⛓️"], ["train", "🚆"], ["paint", "🎨"], ["pail", "🪣"], ["wait", "⏳"]],
    oa: [["boat", "🚤"], ["goat", "🐐"], ["coat", "🧥"], ["road", "🛣️"], ["soap", "🧼"], ["toast", "🍞"], ["foam", "🫧"], ["float", "🛟"], ["oak", "🌳"], ["coach", "📣"], ["toad", "🐸"], ["loaf", "🥖"]]
  };
  var VT_ALL = []; Object.keys(VT).forEach(function (t) { VT[t].forEach(function (w) { VT_ALL.push([w[0], w[1], t]); }); });
  function vtTeam(w) { for (var t in VT) { if (w.indexOf(t) >= 0) return t; } return null; }
  window.__VT = VT_ALL;
  // sh / ch / th (Thunder Cliffs). [word, pic, digraph, "start"|"end"]
  var DG = [
    ["ship", "🚢", "sh", "start"], ["shell", "🐚", "sh", "start"], ["shoe", "👟", "sh", "start"], ["sheep", "🐑", "sh", "start"], ["shark", "🦈", "sh", "start"], ["shirt", "👕", "sh", "start"], ["shop", "🏪", "sh", "start"],
    ["chick", "🐤", "ch", "start"], ["chair", "🪑", "ch", "start"], ["cheese", "🧀", "ch", "start"], ["cherry", "🍒", "ch", "start"], ["chest", "🧰", "ch", "start"], ["chain", "⛓️", "ch", "start"], ["chips", "🍟", "ch", "start"],
    ["thumb", "👍", "th", "start"], ["three", "3️⃣", "th", "start"], ["think", "🤔", "th", "start"], ["thorn", "🌹", "th", "start"], ["throne", "👑", "th", "start"], ["thin", "🥢", "th", "start"],
    ["fish", "🐟", "sh", "end"], ["dish", "🍽️", "sh", "end"], ["brush", "🪥", "sh", "end"], ["wish", "🌠", "sh", "end"], ["bush", "🌳", "sh", "end"], ["cash", "💵", "sh", "end"], ["splash", "💦", "sh", "end"],
    ["bench", "🪑", "ch", "end"], ["lunch", "🥪", "ch", "end"], ["peach", "🍑", "ch", "end"], ["beach", "🏖️", "ch", "end"], ["couch", "🛋️", "ch", "end"], ["torch", "🔦", "ch", "end"], ["inch", "📏", "ch", "end"],
    ["bath", "🛁", "th", "end"], ["teeth", "🦷", "th", "end"], ["math", "➗", "th", "end"], ["mouth", "👄", "th", "end"], ["tooth", "🦷", "th", "end"], ["path", "🛤️", "th", "end"], ["sloth", "🦥", "th", "end"], ["earth", "🌍", "th", "end"]
  ];
  window.__DG = DG;
  function dgSplit(w) { var d = w[2]; return w[3] === "start" ? [d, w[0].slice(2)] : [w[0].slice(0, -2), d]; }
  function battlePools() {
    if (/^r_/.test(CUR)) return [VT_ALL.filter(function (w) { return w[0].length <= 4; }), VT_ALL.filter(function (w) { return w[0].length >= 4; })];
    if (/^t_/.test(CUR)) return [DG.filter(function (w) { return w[0].length <= 4; }), DG.filter(function (w) { return w[0].length >= 4; })];
    return [EASY, MID];
  }
  Object.assign(WM_HOSTS, {
    shelly: { title: "Old Shelly's Word Match", list: function () { return OCEAN_VOCAB; }, intro: "Old Shelly the sea turtle smiles slowly: \"Bumble's bubbles mixed up what my ocean words mean. Put each meaning next to its word, then tap Check.\"", say: "Bumble's bubbles mixed up what my ocean words mean. Put each meaning next to its word, then tap Check.", end: "Old Shelly says: \"Wonderful! You know the words of the sea.\"", back: "r_turtle", backLabel: "Back to the grotto", key: "vocabReef", card: "shelly" },
    ramsey: { title: "Professor Ramsey's Word Match", list: function () { return CLIFF_VOCAB; }, intro: "Professor Ramsey pushes up his glasses: \"Baa! Rumble's thunder shook up what my mountain words mean. Put each meaning next to its word, then tap Check.\"", say: "Baa! Rumble's thunder shook up what my mountain words mean. Put each meaning next to its word, then tap Check.", end: "Professor Ramsey says: \"Baa-rilliant! A real word scholar!\"", back: "t_village", backLabel: "Back to the village", key: "vocabCliff", card: "ramsey" }
  });
  var OCEAN_VOCAB = [
    ["coral", "a hard, colorful home for little sea animals"], ["current", "water that moves like a river in the sea"], ["drift", "float slowly along"], ["tide", "the sea moving up and down the beach"],
    ["shimmer", "shine with a soft, wavy light"], ["glide", "move smoothly and easily"], ["dive", "jump into water head first"], ["sunken", "sunk down to the bottom"],
    ["fin", "the part a fish uses to swim and steer"], ["gills", "what a fish uses to breathe in water"], ["treasure", "gold and jewels people want to find"], ["anchor", "a heavy hook that keeps a boat still"],
    ["bubble", "a little ball of air"], ["reef", "a long line of coral under the sea"], ["deep", "going down a long, long way"], ["float", "stay on top of the water"]
  ];
  var CLIFF_VOCAB = [
    ["steep", "going up sharply, hard to climb"], ["summit", "the very top of a mountain"], ["echo", "a sound that bounces back to you"], ["boulder", "a giant rock"],
    ["gust", "a sudden, strong wind"], ["drizzle", "light, gentle rain"], ["crackle", "make lots of little snapping sounds"], ["ledge", "a narrow flat place on a cliff"],
    ["thunder", "the loud boom after lightning"], ["flash", "a quick, bright light"], ["cliff", "a high, steep wall of rock"], ["shelter", "a safe place out of the storm"],
    ["valley", "low land between hills"], ["rumble", "a long, deep, rolling sound"], ["breeze", "a soft, gentle wind"], ["soaked", "very, very wet"]
  ];
  VOCAB_CLASH.push(["gust", "breeze"], ["thunder", "rumble"], ["flash", "crackle"], ["glide", "drift"], ["float", "drift"], ["reef", "coral"], ["dive", "sunken"], ["deep", "sunken"], ["cliff", "ledge"], ["steep", "cliff"], ["drizzle", "soaked"]);

  // ---------- shared puzzle helpers ----------
  // a character talks in a speech bubble (Barnaby, Shelly, Ramsey, Zappip...)
  function charSay(parent, img, name, text, who, cls) {
    var wrap = el("div", "jsay csay" + (cls ? " " + cls : ""));
    var im = el("img", "pop"); im.src = IMG[img]; im.alt = name; wrap.appendChild(im);
    var bub = el("div", "jbub"); bub.appendChild(txt("span", "who", name)); bub.appendChild(txt("div", "words", text));
    var row = el("div", "row"), say = txt("button", "say", "🔊"); say.type = "button"; say.setAttribute("aria-label", "Read it to me"); say.addEventListener("click", function () { speak(text, who || "narr"); });
    row.appendChild(say); bub.appendChild(row); wrap.appendChild(bub); parent.appendChild(wrap);
    speak(text, who || "narr");
    return wrap;
  }
  // Bumble mixes up his vowel sounds: line like "I will {steel|steal} your {beet|boat}!" -> tap Fix it
  function bumbleSays(parent, mood, line, done) {
    var wrap = el("div", "jsay bsay"), img = el("img", "pop"); img.src = IMG["b_" + mood] || IMG.b_laugh; img.alt = "Bumble"; wrap.appendChild(img);
    var bub = el("div", "jbub"); bub.appendChild(txt("span", "who", "Bumble"));
    var words = el("div", "words"), fixes = [];
    line.split(/(\{[^}]+\})/).forEach(function (part) {
      if (!part) return;
      var m = part.match(/^\{([^|]+)\|([^}]+)\}$/);
      if (m) { var w = txt("span", "w mixed", m[1]); w.dataset.real = m[2]; words.appendChild(w); fixes.push(w); }
      else words.appendChild(document.createTextNode(part));
    });
    bub.appendChild(words);
    var plain = line.replace(/\{([^|]+)\|([^}]+)\}/g, "$2");
    var row = el("div", "row"), fb = txt("button", "unj", "🫧 Fix his words!"); fb.type = "button";
    fb.addEventListener("click", function () {
      tone([500, 700, 900, 1200], 0.06);
      fixes.forEach(function (w, i) { setTimeout(function () { w.textContent = w.dataset.real; w.classList.remove("mixed"); w.classList.add("fixed"); }, i * 120); });
      speak(plain, "bumble"); row.innerHTML = "";
      var sb = txt("button", "say", "🔊"); sb.setAttribute("aria-label", "Hear it again"); sb.addEventListener("click", function () { speak(plain, "bumble"); }); row.appendChild(sb);
      if (done) setTimeout(done, 300);
    });
    row.appendChild(fb); if (!fixes.length) { row.innerHTML = ""; speak(plain, "bumble"); if (done) setTimeout(done, 300); }
    bub.appendChild(row); wrap.appendChild(bub); parent.appendChild(wrap);
    return wrap;
  }
  // Rumble booms in big letters (and says everything backwards)
  function rumbleSays(parent, mood, line) {
    var wrap = el("div", "jsay rsay"), img = el("img", "pop"); img.src = IMG[mood === "main" ? "rumble" : "r_" + mood] || IMG.rumble; img.alt = "Rumble"; wrap.appendChild(img);
    var bub = el("div", "jbub"); bub.appendChild(txt("span", "who", "Rumble")); bub.appendChild(txt("div", "words", line));
    var row = el("div", "row"), sb = txt("button", "say", "🔊"); sb.type = "button"; sb.setAttribute("aria-label", "Hear it"); sb.addEventListener("click", function () { speak(line, "rumble"); }); row.appendChild(sb);
    bub.appendChild(row); wrap.appendChild(bub); parent.appendChild(wrap);
    tone([90, 70], 0.18); speak(line, "rumble");
    return wrap;
  }
  // multiple choice. o: {pic, big, prompt, choices:[], ans, say, wrongMsg(c), rightMsg, cls}
  function choicePuzzle(parent, o, done) {
    var box = el("div", "puzzle " + (o.cls || "")), miss = 0; parent.appendChild(box);
    if (o.pic || o.big) {
      var top = el("div", "cptop");
      if (o.pic) top.appendChild(txt("div", "pic", o.pic));
      if (o.big) top.appendChild(el("div", "bigword", o.big));
      if (o.say) { var sb = txt("button", "say", "🔊"); sb.type = "button"; sb.setAttribute("aria-label", "Hear it"); sb.addEventListener("click", function () { speak(o.say, o.who || "slow"); }); top.appendChild(sb); }
      box.appendChild(top);
    }
    if (o.prompt) box.appendChild(txt("p", "pmsg", o.prompt));
    var ch = el("div", "choices" + (o.grid ? " cgrid" : "")), msg = txt("p", "pmsg", "");
    o.choices.forEach(function (c) {
      var b = el("button", "choice" + (o.small ? " csm" : ""), o.label ? o.label(c) : null); b.type = "button"; if (!o.label) b.textContent = c;
      if (c === o.ans) b.dataset.ok = "1";
      b.addEventListener("click", function () {
        if (box.dataset.done || b.disabled) return;
        if (c === o.ans) {
          box.dataset.done = 1; b.classList.add("ok"); ding(); var m = o.rightMsg || pick(["Yes!", "That's it!", "Great listening!", "You got it!"]);
          msg.textContent = m; if (o.onRight) o.onRight(box); speak(o.rightSay || m, "narr");
          setTimeout(function () { box.remove(); done(miss); }, o.wait || 1300);
        } else {
          miss++; b.classList.add("no"); b.disabled = true; buzz(); var w = o.wrongMsg ? o.wrongMsg(c) : "Not that one. Look again!";
          msg.textContent = w; speak(w, "narr");
        }
      });
      ch.appendChild(b);
    });
    box.appendChild(ch); box.appendChild(msg);
    if (o.say && o.autoSay !== false) setTimeout(function () { speak(o.say, o.who || "slow"); }, 250);
    return box;
  }
  // build a word from chunk tiles (vowel teams and sh/ch/th are ONE tile)
  function chunkWord(parent, chunks, extra, opts, done) {
    var box = el("div", "puzzle chunk"); parent.appendChild(box); box.dataset.ans = chunks.join("|");
    var word = chunks.join(""), miss = 0, placed = [];
    var top = el("div", "cptop"); if (opts.pic) top.appendChild(txt("div", "pic", opts.pic));
    var sb = txt("button", "say", "🔊"); sb.type = "button"; sb.setAttribute("aria-label", "Hear the word"); sb.addEventListener("click", function () { speak(word, "slow"); }); top.appendChild(sb);
    box.appendChild(top);
    var slots = el("div", "slots"), tiles = el("div", "tiles"); box.appendChild(slots); box.appendChild(tiles);
    var msg = txt("p", "pmsg", opts.prompt || "Tap the tiles to build the word."); box.appendChild(msg);
    var sEls = chunks.map(function () { var s = el("div", "sl wide"); slots.appendChild(s); return s; });
    var all = shuffle(chunks.concat(extra || []));
    all.forEach(function (c) {
      var t = txt("button", "tile" + (c.length > 1 ? " two" : ""), c); t.type = "button"; t.dataset.c = c;
      t.addEventListener("click", function () {
        if (box.dataset.done || t.classList.contains("used")) return;
        var need = chunks[placed.length];
        if (c === need) {
          t.classList.add("used"); sEls[placed.length].textContent = c; sEls[placed.length].className = "sl wide ok"; placed.push(c); tone([600 + placed.length * 100], 0.05);
          if (placed.length === chunks.length) { box.dataset.done = 1; ding(); speak(word, "narr"); msg.textContent = pick(["Yes! " + word + "!", "You built " + word + "!"]); setTimeout(function () { box.remove(); done(miss); }, 1200); }
        } else {
          miss++; buzz(); t.classList.remove("shake"); void t.offsetWidth; t.classList.add("shake");
          var h = opts.hint ? opts.hint(c, need, placed.length) : "Not that one. Say the word slowly: " + word + ". What sound comes next?";
          msg.textContent = h; speak(h, "narr");
        }
      });
      tiles.appendChild(t);
    });
    if (opts.autoSay !== false) setTimeout(function () { speak(word, "slow"); }, 250);
    return box;
  }
  // a station made of rounds: header (speech), progress, then each round
  function roundsScreen(title, n, introFn, roundFn, finish, backFn) {
    screen(); topbar(title, backFn || island, "Island");
    var head = el("div"); app.appendChild(head);
    if (introFn) introFn(head);
    var setP = progress(app, n), areaEl = el("div"); app.appendChild(areaEl);
    var k = 0, miss = 0;
    function next() { areaEl.innerHTML = ""; setP(k); if (k === n) return finish(miss, head, areaEl); roundFn(k, areaEl, function (m) { miss += m; k++; next(); }, head); }
    next();
  }
  function stationsDone(ids) { return ids.every(function (x) { return stationDone(x); }); }
  function bigOverlay(titleT, imgKey, textT, label, after, imgCls) {
    var ov = overlay(); ov.box.appendChild(txt("h2", "", titleT));
    if (imgKey) { var im = el("img", imgCls || "bob"); im.src = IMG[imgKey]; im.alt = ""; im.style.cssText = "height:170px;max-width:90%;object-fit:contain;display:block;margin:0 auto"; ov.box.appendChild(im); }
    ov.box.appendChild(txt("p", "", textT)); speak(textT.replace(/\\"/g, ""), "narr");
    var r = el("div", "row"); r.appendChild(btn(label || "OK", "", function () { ov.close(); if (after) after(); })); ov.box.appendChild(r);
    return ov;
  }
  function gapWord(w, part, gap) { return w.replace(part, '<span class="gap">' + (gap || "_ _") + '</span>'); }
  // =================== Misty Isle: the submarine side quest ===================
  function M() { S.misty = S.misty || {}; S.misty.bp = S.misty.bp || {}; S.misty.hinted = S.misty.hinted || {}; return S.misty; }
  var BP_SPOTS = { h_palm: "e", h_fvbridge: "f", h_mwreck: "m1", h_mlrocks: "m2" };
  var BP_WORDS = { e: ["gear", "⚙️"], f: ["bolt", "🔩"], m1: ["wheel", "🛞"], m2: ["lamp", "💡"] };
  function bpCount() { var b = M().bp; return ["e", "f", "m1", "m2"].filter(function (k) { return b[k]; }).length; }
  function allParts() { var m = M(); return bpCount() === 4 && m.dome && m.prop; }
  function needPropeller() { var m = M(); return m.met && !m.prop; }
  function partsList(parent) {
    var m = M(), ul = el("div", "partlist");
    [[bpCount() === 4, "📜", "Blueprint pieces: " + bpCount() + " of 4"], [m.dome, "🫧", "Glass Dome"], [m.prop, "🌀", "Golden Propeller"], [m.beaten ? true : m.stolen ? "stolen" : m.met ? "work" : false, "⚙️", "Bubble Engine"]].forEach(function (r) {
      var row = el("div", "part" + (r[0] === true ? " got" : ""));
      row.appendChild(txt("span", "pic2", r[1])); row.appendChild(txt("span", "pn", r[2]));
      row.appendChild(txt("span", "pk", r[0] === true ? "✅" : r[0] === "work" ? "🔧 Barnaby is building it" : r[0] === "stolen" ? "😱 Bumble took it!" : "⬜"));
      ul.appendChild(row);
    });
    parent.appendChild(ul); return ul;
  }
  // hidden spots that hold quest things (blueprint pieces, the crystal cave crack)
  function secretFind(hid, say) {
    var key = BP_SPOTS[hid], m = M();
    if (key && m.met && !m.bp[key]) {
      tone([700, 1000, 1300], 0.07); say("You found a torn piece of paper! It's part of Captain Barnaby's blueprint!");
      var ov = overlay(); ov.box.appendChild(txt("h2", "", "A blueprint piece!"));
      ov.box.appendChild(txt("p", "", "The storm smudged a word on it. Fix the word to save the piece."));
      var holder = el("div"); ov.box.appendChild(holder);
      var w = BP_WORDS[key];
      tileWord(holder, w[0], { pic: w[1], prompt: "Fix the word on the blueprint!" }, function (miss) {
        m.bp[key] = true; addShells(5); save(); tada();
        holder.innerHTML = ""; var n = bpCount();
        var t = n === 4 ? "That's all 4 blueprint pieces! Take them to Captain Barnaby." : "Blueprint pieces: " + n + " of 4. Keep looking!";
        holder.appendChild(txt("p", "", "📜 " + t)); speak(t, "narr");
        var r = el("div", "row"); r.appendChild(btn("OK", "", function () { ov.close(); })); holder.appendChild(r);
      });
      return true;
    }
    if (hid === "h_tcrack" && !S.thunder.cave) {
      S.thunder.cave = true; save(); tone([500, 800, 1200, 1600], 0.08);
      say("Look! Behind the giant ear there is a crack... and something sparkles inside. A secret Crystal Cave!");
      setTimeout(function () { area(CUR); }, 2200);
      return true;
    }
    if (hid === "h_iswatch" && !F().aurora) {
      F().aurora = true; save(); tone([500, 800, 1200, 1600], 0.08);
      say("Look! Behind the old watchtower there's a secret path... and the sky up there glows green and purple! Aurora Ridge!");
      setTimeout(function () { area(CUR); }, 2400);
      return true;
    }
    return false;
  }
  var HINTS = [
    ["e", "One blueprint piece blew all the way to Ember Isle. Look with your magnifying glass under the tall palm tree on Dock Beach."],
    ["f", "One piece landed in Fernwood's Treehouse Village. Look near the little rope bridge between the trees."],
    ["m1", "One piece is stuck in the old shipwreck right here on Shipwreck Beach. Try your magnifying glass on the wreck!"],
    ["m2", "The last piece is by the big rocks in the Misty Lagoon."],
    ["dome", "My Glass Dome sank with my old boat in the Misty Lagoon. You can see the mast sticking up! A strong water Elamon could dive down for it."],
    ["prop", "The Golden Propeller is tangled in the lagoon weeds. Golden things love Glitter Bait! Buy some from Nutmeg in Fernwood, then fish in the Misty Lagoon."]
  ];
  var HINT_COST = [10, 20, 40, 60];
  function nextHint() { var m = M(); for (var i = 0; i < HINTS.length; i++) { var k = HINTS[i][0]; if (k === "dome" ? !m.dome : k === "prop" ? !m.prop : !m.bp[k]) return HINTS[i]; } return null; }
  function barnabyTalk() {
    var m = M();
    if (!m.met) return barnabyIntro();
    if (m.built && S.frost && S.frost.story && !S.frost.kbeat && !S.frost.barn) { S.frost.barn = true; S.bag = S.bag || {}; S.bag.hearty = true; save(); tada(); return bigOverlay("Captain Barnaby", "barnaby", "\"Krakatoot? Arr, I know him! He took my best spoon once. Here, take this Hearty Carrot for your Elamon. And when he grabs you, don't rush. Think about the words!\" (You got a free Hearty Carrot!)", "Thanks, Captain!"); }
    if (m.built) return bigOverlay("Captain Barnaby", "barnaby", pick(["\"Ahoy, Card Keeper! How's my submarine running?\"", "\"The reef is waiting! Watch out for that Bumble.\"", "\"Back in my day, I sailed with a narwhal named Gus!\""]), "Bye!");
    if (m.beaten) return buildSub();
    if (m.stolen) return bigOverlay("Captain Barnaby", "barnaby", "\"Bumble ran off with my engine! He went toward the Lighthouse Shore. Hurry, Card Keeper!\"", "I'll get it back!");
    if (allParts()) return engineStolen();
    // the parts list and hints
    var ov = overlay(); ov.box.appendChild(txt("h2", "", "Submarine Parts"));
    var head = el("div"); ov.box.appendChild(head);
    charSay(head, "barnaby_eng", "Captain Barnaby", pick(["Clang, clang! The engine is coming along. How is your hunt going?", "Find the parts and I'll make your boat dive like a dolphin!", "Need a hint? I know these islands like the back of my flipper."]), "barnaby");
    partsList(ov.box);
    var nh = nextHint(), r = el("div", "row"), cost = HINT_COST[Math.min(m.hints || 0, HINT_COST.length - 1)];
    if (nh) {
      if (m.hinted[nh[0]]) r.appendChild(btn("💬 Hear the hint again", "", function () { showHint(nh); }));
      else r.appendChild(btn("💬 Buy a hint (🐚 " + cost + ")", "", function () {
        if (S.shells < cost) { buzz(); var t = "That hint costs " + cost + " seashells. You have " + S.shells + "."; this.textContent = t; speak(t, "narr"); return; }
        addShells(-cost); m.hints = (m.hints || 0) + 1; m.hinted[nh[0]] = true; save(); tone([600, 900], 0.06); showHint(nh);
      }));
    }
    r.appendChild(btn("Close", "quiet", function () { ov.close(); }));
    ov.box.appendChild(r);
    if (nh && !m.hinted[nh[0]]) ov.box.appendChild(txt("p", "hint", "Each hint costs more than the last one. Try exploring first!"));
    function showHint(h) {
      ov.close(); var o2 = overlay(); o2.box.appendChild(txt("h2", "", "Barnaby's hint"));
      var hh = el("div"); o2.box.appendChild(hh); charSay(hh, "barnaby", "Captain Barnaby", h[1], "barnaby");
      var r2 = el("div", "row"); r2.appendChild(btn("Thanks!", "", function () { o2.close(); })); o2.box.appendChild(r2);
    }
  }
  function barnabyIntro() {
    var pages = [
      ["barnaby", "Ahoy there! A visitor! I'm Captain Barnaby. Nobody has found my misty island in years!"],
      ["barnaby", "Long ago, my boat, the Bubbly Betty, sank right here in the Misty Lagoon. She could dive under the waves like a submarine!"],
      ["barnaby_eng", "I'm building a new Bubble Engine. With it, I can turn YOUR boat into a submarine. Then you can dive to Glimmer Reef!"],
      ["barnaby_eng", "But I need parts. Jumble's storm tore my blueprint into 4 pieces and blew them across Ember Isle, Fernwood and Misty Isle. Use your magnifying glass on secret spots!"],
      ["barnaby", "I also need my Glass Dome, which sank with the Bubbly Betty, and a Golden Propeller from the lagoon. Bring everything back here. I'll keep working on the engine!"]
    ];
    var i = 0;
    var ov = overlay(); ov.box.classList.add("wide");
    function page() {
      ov.box.innerHTML = ""; ov.box.appendChild(txt("h2", "", i === 0 ? "Captain Barnaby" : "Barnaby's quest"));
      var h = el("div"); ov.box.appendChild(h); charSay(h, pages[i][0], "Captain Barnaby", pages[i][1], "barnaby");
      if (i === pages.length - 1) partsList(ov.box);
      var r = el("div", "row");
      r.appendChild(btn(i < pages.length - 1 ? "Next" : "I'll find them!", "", function () {
        i++; if (i < pages.length) return page();
        var m = M(); m.met = true; save(); ov.close(); tada();
        area(CUR);
      }));
      ov.box.appendChild(r);
    }
    page();
  }
  function engineStolen() {
    var ov = overlay(); ov.box.classList.add("wide");
    ov.box.appendChild(txt("h2", "", "You found everything!"));
    var h = el("div"); ov.box.appendChild(h);
    charSay(h, "barnaby_eng", "Captain Barnaby", "Blueprint, dome AND propeller! Shiver my whiskers, you did it! And the Bubble Engine is finished. Let's build your sub...", "barnaby");
    var r = el("div", "row"); ov.box.appendChild(r);
    r.appendChild(btn("Yay!", "", function () {
      ov.box.innerHTML = ""; ov.box.appendChild(txt("h2", "", "SPLASH! Who's that?"));
      var h2 = el("div"); ov.box.appendChild(h2); tone([300, 500, 200], 0.12);
      bumbleSays(h2, "laugh", "Hee hee! I'm Bumble, Jumble's brother! I'll take that bubble {ingoon|engine}! Now you can't get to my {roof|reef}!", function () {
        var im = el("img", "pop"); im.src = IMG.b_run; im.alt = "Bumble running away with the engine"; im.className = "runoff"; ov.box.appendChild(im);
        var t = "Bumble grabs the Bubble Engine and runs out the door! He's heading for the Lighthouse Shore!";
        ov.box.appendChild(txt("p", "", t)); speak(t, "narr");
        var m = M(); m.stolen = true; m.chase = true; save();
        var r2 = el("div", "row"); r2.appendChild(btn("Chase him!", "", function () { ov.close(); area("m_shore"); })); ov.box.appendChild(r2);
      });
    }));
  }
  function bumbleShoreWin(box, say, back, q) {
    var m = M(); m.beaten = true; save(); addShells(25);
    q(".imFoe").src = IMG.b_sulk;
    say("Bumble slips and lands in a puddle!"); speak("Bumble slips and lands in a puddle! Splat!", "narr");
    var h = el("div"); box.appendChild(h);
    bumbleSays(h, "sulk", "No fair! Here, take your soggy {ingoon|engine}. But I'll be waiting at Glimmer {Roof|Reef}. Come find me, if you {daer|dare}!", function () {
      var r = el("div", "row"); r.appendChild(btn("Get the engine back!", "", function () {
        bigOverlay("You got the Bubble Engine!", "b_sulk", "Bumble hops into the waves and swims away. Splash! You carry the Bubble Engine back to Captain Barnaby. +25 seashells!", "To the lighthouse!", function () { area("m_workshop"); }, "");
      })); box.appendChild(r);
    });
  }
  // build the submarine: put Barnaby's steps in order (First, Next, Then, Last), then follow them
  var SUB_STEPS = [
    ["First, lay the blueprint on the deck.", "📜", "blueprint"],
    ["Next, put the Bubble Engine in the back.", "⚙️", "engine"],
    ["Then, put the Glass Dome on top.", "🫧", "dome"],
    ["Last, add the Golden Propeller.", "🌀", "propeller"]
  ];
  function buildSub() {
    var welder = lineCard("lava"), wn = welder ? CARDS[welder].name : "Barnaby";
    roundsScreen("Build the Submarine", 2, function (head) {
      charSay(head, "barnaby_eng", "Captain Barnaby", "You got the engine back! Now let's build. I wrote the steps on cards, but the wind mixed them up. Order words help: First, Next, Then, Last!", "barnaby");
    }, function (k, areaEl, done) {
      if (k === 0) {
        var box = el("div", "puzzle steps"), miss = 0, at = 0; areaEl.appendChild(box);
        box.appendChild(txt("p", "pmsg", "Tap the step cards in order. Look at the first word of each card!"));
        var list = el("div", "steplist"), line = el("div", "stepdone"); box.appendChild(line); box.appendChild(list);
        var msg = txt("p", "pmsg", ""); box.appendChild(msg);
        shuffle(SUB_STEPS.map(function (s, i) { return i; })).forEach(function (i) {
          var b = el("button", "stepcard"); b.type = "button"; b.dataset.i = i; b.dataset.ok = i === 0 ? "1" : "";
          b.appendChild(txt("span", "", SUB_STEPS[i][0]));
          var sb = txt("span", "say sm", "🔊"); sb.addEventListener("click", function (e) { e.stopPropagation(); speak(SUB_STEPS[i][0], "narr"); }); b.appendChild(sb);
          b.addEventListener("click", function () {
            if (b.disabled) return;
            if (i === at) {
              b.disabled = true; b.classList.add("ok"); line.appendChild(b); at++; tone([500 + at * 120], 0.06); speak(SUB_STEPS[i][0], "narr");
              list.querySelectorAll(".stepcard").forEach(function (x) { x.dataset.ok = +x.dataset.i === at ? "1" : ""; });
              if (at === 4) { msg.textContent = "First, Next, Then, Last. Perfect order!"; ding(); setTimeout(function () { done(miss); }, 1600); }
            } else {
              miss++; buzz(); b.classList.remove("shake"); void b.offsetWidth; b.classList.add("shake");
              var want = ["First", "Next", "Then", "Last"][at], t = "Not yet. Look for the card that starts with \"" + want + "\".";
              msg.textContent = t; speak(t, "narr");
            }
          });
          list.appendChild(b);
        });
      } else {
        // follow each step: read it, tap the right part
        var j = 0, miss2 = 0;
        (function step() {
          areaEl.innerHTML = "";
          if (j === 4) return done(miss2);
          var st = SUB_STEPS[j];
          var parts = [["blueprint", "📜"], ["engine", "⚙️"], ["dome", "🫧"], ["propeller", "🌀"]];
          choicePuzzle(areaEl, { big: st[0], prompt: "Read the step. Which part do you need?", say: st[0], who: "narr", choices: shuffle(parts.map(function (p) { return p[0]; })), ans: st[2], small: true, grid: true,
            label: function (c) { var p = parts.filter(function (x) { return x[0] === c; })[0]; return '<span class="cic">' + p[1] + '</span><span>' + c + '</span>'; },
            rightMsg: j === 1 || j === 3 ? wn + " welds it on with " + (welder ? "lava heat! Sizzle!" : "a big wrench! Clang!") : "Clunk! It fits!",
            wrongMsg: function (c) { return "Hmm, read the step again. Which part does it say?"; } }, function (m) { miss2 += m; j++; step(); });
        })();
      }
    }, function (miss) {
      var m = M(); m.built = true; S.subDone = true; addShells(30 + (miss === 0 ? 10 : 0)); save();
      var ov = overlay(); ov.box.appendChild(txt("h2", "", "Your boat is a submarine!"));
      var sv = el("div", "subpic"); sv.innerHTML = '<svg viewBox="0 0 400 260" role="img" aria-label="Elex\'s boat with a glass dome and a golden propeller">' + subArt(70, 10, .34) + '</svg>'; ov.box.appendChild(sv);
      var t = "It has a Glass Dome, a Bubble Engine and a Golden Propeller! Now you can dive to Glimmer Reef." + (miss === 0 ? " Perfect building: +10 bonus seashells!" : "");
      ov.box.appendChild(txt("p", "", t)); speak("Your boat is a submarine! " + t, "narr"); tada();
      var r = el("div", "row"); r.appendChild(btn("Yay!", "", function () {
        ov.close();
        giveCards([{ id: "barnaby", shiny: miss === 0 }], function () {
          var o2 = overlay(); o2.box.appendChild(txt("h2", "", "Dive now?"));
          var h = el("div"); o2.box.appendChild(h); charSay(h, "barnaby", "Captain Barnaby", "Glimmer Reef is on your sea map now. Want to dive right away? Watch out for Bumble down there!", "barnaby");
          var r2 = el("div", "row");
          r2.appendChild(btn("🫧 Dive to Glimmer Reef!", "", function () { o2.close(); diveScene(function () { arrive("reef"); }); }));
          r2.appendChild(btn("Maybe later", "quiet", function () { o2.close(); area("m_workshop"); }));
          o2.box.appendChild(r2);
        });
      })); ov.box.appendChild(r);
    });
  }
  // the boat drawn as a submarine (glass dome + golden propeller), in a 400-wide scene
  function subArt(x, y, sc) {
    return '<g transform="translate(' + x + ',' + y + ') scale(' + sc + ')">' + boatArt({ anchored: true }) +
      '<ellipse cx="352" cy="330" rx="230" ry="190" fill="#bff4ff" opacity=".28" stroke="#ffffff" stroke-width="10"/><path d="M200 230 q60 -60 150 -70" stroke="#fff" stroke-width="14" fill="none" opacity=".7" stroke-linecap="round"/>' +
      '<g transform="translate(30,610)"><circle r="22" fill="#d4a017"/><g class="spin"><ellipse rx="16" ry="58" fill="#ffd23a" stroke="#b8860b" stroke-width="5"/><ellipse rx="58" ry="16" fill="#ffd23a" stroke="#b8860b" stroke-width="5"/></g></g></g>';
  }
  function diveScene(after) {
    screen();
    var sc = el("div", "scene");
    var bubbles = ""; for (var i = 0; i < 18; i++) bubbles += '<circle class="rise" style="animation-delay:' + (i * 0.17).toFixed(2) + 's" cx="' + (60 + (i * 53) % 290) + '" cy="300" r="' + (3 + i % 4 * 2) + '" fill="none" stroke="#dff8ff" stroke-width="1.6"/>';
    sc.innerHTML = '<svg viewBox="0 0 400 300" role="img" aria-label="The submarine dives under the waves"><defs><linearGradient id="dive" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3aa0dc"/><stop offset=".5" stop-color="#14608f"/><stop offset="1" stop-color="#062a45"/></linearGradient></defs>' +
      '<rect width="400" height="300" fill="url(#dive)"/><g class="divesub">' + subArt(110, -40, .26) + '</g>' + bubbles + '<g opacity=".5"><path d="M0 290 q40 -20 80 0 t80 0 t80 0 t80 0 t80 0 V300 H0 Z" fill="#e6d49a"/></g></svg>';
    app.appendChild(sc);
    var t = "Down, down, down we go... to Glimmer Reef!";
    app.appendChild(storyBox(t, "narr")); speak(t, "narr");
    tone([400, 350, 300, 250, 200], 0.18);
    var g = sc.querySelector(".divesub"), t0 = null;
    function f(ts) { if (t0 == null) t0 = ts; var k = Math.min(1, (ts - t0) / 2600); g.setAttribute("transform", "translate(" + Math.sin(k * 6) * 6 + "," + (k * 150) + ")"); if (k < 1 && g.isConnected) requestAnimationFrame(f); }
    requestAnimationFrame(f);
    var r = el("div", "row"); var b = btn("Arrive!", "", function () { after(); }); r.appendChild(b); app.appendChild(r);
    setTimeout(function () { if (b.isConnected) b.classList.add("glow"); }, 2400);
  }
  function propellerCatch(word, after) {
    var m = M(); m.prop = true; addShells(10); save(); tada();
    var ov = overlay(); ov.box.appendChild(txt("h2", "", "Something shiny is on your hook!"));
    var sv = el("div"); sv.innerHTML = '<svg viewBox="-60 -60 120 120" class="catchpic" role="img" aria-label="The Golden Propeller"><circle r="44" fill="#fff3a0" opacity=".35" class="glow"/><circle r="12" fill="#d4a017"/><g class="spin"><ellipse rx="10" ry="40" fill="#ffd23a" stroke="#b8860b" stroke-width="3"/><ellipse rx="40" ry="10" fill="#ffd23a" stroke="#b8860b" stroke-width="3"/></g></svg>'; ov.box.appendChild(sv);
    var t = "\"" + word + "\" was right! And look... the fish was tangled in something gold. It's the Golden Propeller! +10 seashells.";
    ov.box.appendChild(txt("p", "", t)); speak("It's the Golden Propeller!", "narr");
    var r = el("div", "row"); r.appendChild(btn("Yay!", "", function () { ov.close(); after(); })); ov.box.appendChild(r);
  }
  function domeDive() {
    var m = M(), w = lineCard("water");
    if (w !== "tidelance") return { msg: w ? "The old boat is too deep for " + CARDS[w].name + ". It needs to grow stronger first!" : "The old boat is way down deep. You need a strong water Elamon to dive for it." };
    sentenceRounds("Dive for the Dome", island, { text: "The Bubbly Betty is way down deep. Tell Tidelance what to do. Fix each sentence!" },
      [["Tidelance dives down deep.", "🌊"], ["The glass dome is in the old boat.", "🫧"]], { prompt: function (k) { return k ? "Now find the dome!" : "Tell Tidelance to dive!"; } }, function (miss) {
        m.dome = true; addShells(15); save();
        bigOverlay("The Glass Dome!", "tidelance", "Tidelance dives down, down, down... and comes back up with the Glass Dome on its horn! +15 seashells. " + (allParts() ? "That's everything! Take the parts to Captain Barnaby." : ""), "Great job, Tidelance!", function () { area("m_lagoon"); });
      });
    return null;
  }
  // =================== new areas ===================
  function R() { return S.reef = S.reef || {}; }
  function T() { return S.thunder = S.thunder || {}; }
  var REEF_SIX = ["r_signs", "r_shells", "r_finnip", "r_chest", "r_jelly", "r_ride"], THUNDER_FIVE = ["t_sign", "t_drums", "t_echo", "t_bridge", "t_sort"];
  Object.assign(AREAS, {
    // ---- Misty Isle ----
    m_beach: { name: "Shipwreck Beach", img: "mi_beach", h: 225, mon: [172, 164, 32],
      nav: [{ to: "m_workshop", label: "Lighthouse ➜", x: 330, y: 150 }, { to: "m_lagoon", label: "⬅ Misty Lagoon", x: 58, y: 212 }],
      search: [{ id: "mb_drift", x: 268, y: 196, r: 12 }, { id: "mb_flowers", x: 30, y: 200, r: 12 }],
      hidden: [{ id: "h_mwreck", x: 232, y: 132, r: 14 }, { id: "h_mcrates", x: 108, y: 182, r: 12 }, { id: "h_mbarrel", x: 316, y: 184, r: 10 }, { id: "h_mrocks", x: 58, y: 150, r: 14 }] },
    m_workshop: { name: "Lighthouse Workshop", img: "mi_workshop", h: 225, mon: [130, 176, 30],
      nav: [{ to: "m_beach", label: "⬅ Shipwreck Beach", x: 62, y: 212 }, { to: "m_shore", label: "Lighthouse Shore ➜", x: 326, y: 212, need: function () { return M().chase; } }],
      search: [{ id: "mw_rope", x: 120, y: 190, r: 11 }],
      hidden: [{ id: "h_wwheel", x: 215, y: 88, r: 12 }, { id: "h_wbarrel", x: 382, y: 192, r: 10 }, { id: "h_wport", x: 330, y: 62, r: 14 }, { id: "h_wlamp", x: 80, y: 38, r: 10 }] },
    m_lagoon: { name: "Misty Lagoon", img: "mi_lagoon", h: 225, mon: [188, 176, 30],
      nav: [{ to: "m_beach", label: "Shipwreck Beach ➜", x: 336, y: 212 }],
      search: [{ id: "ml_sand", x: 150, y: 200, r: 12 }, { id: "ml_fern", x: 360, y: 165, r: 12 }],
      hidden: [{ id: "h_mlrocks", x: 310, y: 128, r: 14 }, { id: "h_mlflower", x: 333, y: 176, r: 10 }, { id: "h_mllog", x: 25, y: 155, r: 10 }, { id: "h_mlgull", x: 262, y: 45, r: 10 }] },
    m_shore: { name: "Lighthouse Shore", img: "mi_shore", h: 225, mon: [140, 176, 32], lock: function () { return M().chase ? null : "Thick fog covers the path to the shore."; },
      nav: [{ to: "m_workshop", label: "⬅ Lighthouse", x: 56, y: 212 }],
      search: [{ id: "ms_grass", x: 100, y: 178, r: 12 }],
      hidden: [{ id: "h_msrock", x: 370, y: 205, r: 14 }, { id: "h_mslog", x: 240, y: 188, r: 12 }, { id: "h_mslight", x: 268, y: 66, r: 10 }],
      battle: { foe: "bumble", x: 302, y: 150, label: "Stop Bumble!", need: function () { var m = M(); return m.chase && !m.beaten; } } },
    // ---- Glimmer Reef ----
    r_gate: { name: "Coral Gate", img: "gr_gate", h: 225, mon: [300, 170, 30],
      nav: [{ to: "r_garden", label: "Coral Garden ➜", x: 200, y: 140 }],
      search: [{ id: "rg_sand", x: 330, y: 196, r: 12 }, { id: "rg_star", x: 150, y: 205, r: 11 }],
      hidden: [{ id: "h_rgarch", x: 150, y: 50, r: 14 }, { id: "h_rgbrain", x: 70, y: 176, r: 12 }, { id: "h_rgstar", x: 280, y: 205, r: 10 }] },
    r_garden: { name: "Coral Garden", img: "gr_garden", h: 225, mon: [300, 192, 28],
      nav: [{ to: "r_gate", label: "⬅ Coral Gate", x: 52, y: 212 }, { to: "r_kelp", label: "Kelp Forest ➜", x: 342, y: 212 }, { to: "r_glow", label: "Glow Cave", x: 62, y: 80 }],
      search: [{ id: "rga_sand", x: 60, y: 200, r: 12 }, { id: "rga_coral", x: 322, y: 168, r: 12 }],
      hidden: [{ id: "h_rgclam", x: 240, y: 125, r: 12 }, { id: "h_rgconch", x: 180, y: 146, r: 10 }, { id: "h_rgscallop", x: 253, y: 186, r: 10 }, { id: "h_rgcoral", x: 355, y: 135, r: 12 }] },
    r_kelp: { name: "Kelp Forest", img: "gr_kelp", h: 225, mon: [100, 180, 28],
      nav: [{ to: "r_garden", label: "⬅ Coral Garden", x: 56, y: 212 }, { to: "r_ship", label: "Sunken Ship ➜", x: 342, y: 212 }, { to: "r_trench", label: "The Trench ⬇", x: 200, y: 212, need: function () { return stationDone("r_finnip"); } }],
      search: [{ id: "rk_sand", x: 262, y: 200, r: 12 }, { id: "rk_kelp", x: 360, y: 150, r: 12 }],
      hidden: [{ id: "h_rkurchin", x: 55, y: 170, r: 12 }, { id: "h_rkstar", x: 140, y: 205, r: 9 }, { id: "h_rkrock", x: 320, y: 188, r: 12 }] },
    r_ship: { name: "Sunken Ship", img: "gr_ship", h: 225, mon: [180, 190, 28],
      nav: [{ to: "r_kelp", label: "⬅ Kelp Forest", x: 56, y: 212 }],
      search: [{ id: "rs_sand", x: 140, y: 205, r: 12 }, { id: "rs_coral", x: 375, y: 190, r: 11 }],
      hidden: [{ id: "h_rsmast", x: 240, y: 60, r: 14 }, { id: "h_rsport", x: 170, y: 120, r: 12 }, { id: "h_rscoral", x: 330, y: 180, r: 12 }],
      battle: { foe: "snorkelgrab", x: 88, y: 176, label: "Rattling barrel" } },
    r_glow: { name: "Glow Cave", img: "gr_glow", h: 225, mon: [130, 180, 28], dark: function () { return !R().lit; }, onLight: function () { R().lit = true; },
      nav: [{ to: "r_garden", label: "⬅ Coral Garden", x: 56, y: 212 }, { to: "r_turtle", label: "Turtle Grotto ➜", x: 342, y: 212 }],
      search: [{ id: "rc_sand", x: 150, y: 205, r: 12 }, { id: "rc_anem", x: 330, y: 195, r: 12 }],
      hidden: [{ id: "h_rcrys1", x: 80, y: 30, r: 14 }, { id: "h_rcrys2", x: 335, y: 135, r: 12 }, { id: "h_rcrys3", x: 40, y: 120, r: 12 }, { id: "h_rcstar", x: 260, y: 205, r: 9 }],
      battle: { foe: "jellop", x: 300, y: 112, label: "Glowing jelly", need: function () { return !!R().lit; } } },
    r_turtle: { name: "Turtle Grotto", img: "gr_turtle", h: 225, mon: [80, 185, 28],
      nav: [{ to: "r_glow", label: "⬅ Glow Cave", x: 52, y: 212 }],
      search: [{ id: "rt_sand", x: 240, y: 196, r: 12 }],
      hidden: [{ id: "h_rtclam1", x: 70, y: 165, r: 12 }, { id: "h_rtclam2", x: 320, y: 170, r: 12 }, { id: "h_rtshroom", x: 355, y: 55, r: 10 }, { id: "h_rtarch", x: 200, y: 20, r: 14 }] },
    r_trench: { name: "The Trench", img: "gr_trench", h: 225, mon: [80, 162, 28], lock: function () { return stationDone("r_finnip") ? null : "The Trench is blocked by Bumble's bubble net!"; },
      nav: [{ to: "r_kelp", label: "⬅ Kelp Forest", x: 56, y: 212 }, { to: "r_lair", label: "Bumble's Lair ⬇", x: 330, y: 212, need: function () { return stationDone("r_ride"); } }],
      search: [{ id: "rtr_sand", x: 120, y: 205, r: 12 }],
      hidden: [{ id: "h_rtrbrain", x: 330, y: 205, r: 14 }, { id: "h_rtrcoral", x: 30, y: 70, r: 12 }, { id: "h_rtrstar", x: 270, y: 170, r: 9 }] },
    r_lair: { name: "Bumble's Bubble Lair", img: "gr_lair", h: 225, mon: [110, 188, 28], lock: function () { return stationDone("r_ride") ? null : "Ride the bubbles down the Trench first!"; },
      nav: [{ to: "r_trench", label: "⬆ The Trench", x: 56, y: 212 }],
      search: [{ id: "rl_sand", x: 300, y: 205, r: 12 }],
      hidden: [{ id: "h_rlclock", x: 320, y: 185, r: 10 }, { id: "h_rlpot", x: 130, y: 180, r: 12 }, { id: "h_rlcup", x: 100, y: 212, r: 9 }] },
    // ---- Thunder Cliffs ----
    t_landing: { name: "Stormy Landing", img: "tc_landing", h: 225, mon: [60, 178, 28],
      nav: [{ to: "t_village", label: "Cliffside Village ➜", x: 336, y: 212 }],
      search: [{ id: "tl_rocks", x: 330, y: 168, r: 12 }, { id: "tl_grass", x: 30, y: 208, r: 11 }],
      hidden: [{ id: "h_tlrod", x: 68, y: 95, r: 12 }, { id: "h_tlrock", x: 290, y: 186, r: 12 }, { id: "h_tlstairs", x: 185, y: 110, r: 10 }] },
    t_village: { name: "Cliffside Village", img: "tc_village", h: 225, mon: [130, 194, 28],
      nav: [{ to: "t_landing", label: "⬅ Stormy Landing", x: 60, y: 212 }, { to: "t_drums", label: "Thunder Drums ➜", x: 340, y: 196 }],
      search: [{ id: "tv_path", x: 200, y: 205, r: 12 }],
      hidden: [{ id: "h_tvmill", x: 30, y: 35, r: 14 }, { id: "h_tvwater", x: 140, y: 160, r: 10 }, { id: "h_tvgoat", x: 360, y: 210, r: 10 }, { id: "h_tvchim", x: 355, y: 80, r: 9 }] },
    t_drums: { name: "Thunder Drums", img: "tc_drums", h: 225, mon: [290, 180, 28],
      nav: [{ to: "t_village", label: "⬅ Village", x: 46, y: 212 }, { to: "t_echo", label: "Echo Canyon ➜", x: 344, y: 212 }],
      search: [{ id: "td_flowers", x: 120, y: 205, r: 12 }],
      hidden: [{ id: "h_tdfar", x: 180, y: 70, r: 12 }, { id: "h_tdcairn", x: 225, y: 110, r: 9 }, { id: "h_tdrod", x: 375, y: 130, r: 10 }] },
    t_echo: { name: "Echo Canyon", img: "tc_echo", h: 225, mon: [240, 160, 28],
      nav: [{ to: "t_drums", label: "⬅ Thunder Drums", x: 56, y: 212 }, { to: "t_bridge", label: "Lightning Bridge ➜", x: 336, y: 196 }, { to: "t_cave", label: "✨ Crystal Cave", x: 140, y: 150, need: function () { return T().cave; } }],
      search: [{ id: "te_flowers", x: 60, y: 190, r: 12 }],
      hidden: [{ id: "h_tcrack", x: 140, y: 138, r: 14 }, { id: "h_tesmall", x: 290, y: 120, r: 12 }, { id: "h_tecairn", x: 318, y: 175, r: 9 }, { id: "h_tebird", x: 240, y: 55, r: 10 }] },
    t_bridge: { name: "Lightning Bridge", img: "tc_bridge", h: 225, mon: [110, 185, 28],
      nav: [{ to: "t_echo", label: "⬅ Echo Canyon", x: 56, y: 212 }, { to: "t_peak", label: "Cloud Peak ➜", x: 350, y: 110, need: function () { return stationDone("t_bridge"); } }],
      search: [{ id: "tb_flowers", x: 30, y: 205, r: 12 }],
      hidden: [{ id: "h_tbrain", x: 275, y: 60, r: 14 }, { id: "h_tbsign", x: 40, y: 125, r: 10 }, { id: "h_tbrock", x: 330, y: 180, r: 12 }],
      battle: { foe: "raingrab", x: 62, y: 172, label: "Flapping umbrella" } },
    t_peak: { name: "Cloud Peak", img: "tc_peak", h: 225, mon: [250, 186, 28], lock: function () { return stationDone("t_bridge") ? null : "The bridge is broken! Fix it first."; },
      nav: [{ to: "t_bridge", label: "⬅ Lightning Bridge", x: 60, y: 212 }, { to: "t_storm", label: "Storm Peak ➜", x: 330, y: 200 }],
      search: [{ id: "tp_flowers", x: 60, y: 190, r: 12 }],
      hidden: [{ id: "h_tprod", x: 145, y: 40, r: 12 }, { id: "h_tpcairn", x: 80, y: 105, r: 10 }, { id: "h_tpcloud", x: 280, y: 110, r: 14 }] },
    t_storm: { name: "Storm Peak", img: "tc_storm", h: 225, mon: [110, 176, 28], lock: function () { return stationDone("t_bridge") ? null : "The bridge is broken! Fix it first."; },
      nav: [{ to: "t_peak", label: "⬅ Cloud Peak", x: 52, y: 212 }],
      search: [{ id: "ts_grass", x: 300, y: 200, r: 12 }],
      hidden: [{ id: "h_tsrod", x: 355, y: 100, r: 12 }, { id: "h_tsrock", x: 30, y: 120, r: 12 }, { id: "h_tsflowers", x: 70, y: 205, r: 9 }] },
    t_cave: { name: "Secret Crystal Cave", img: "tc_cave", h: 225, mon: [140, 176, 28], lock: function () { return T().cave ? null : "Solid rock. Hmm..."; },
      nav: [{ to: "t_echo", label: "⬅ Echo Canyon", x: 56, y: 212 }],
      search: [{ id: "tc_water", x: 200, y: 205, r: 12 }, { id: "tc_stones", x: 240, y: 150, r: 11 }],
      hidden: [{ id: "h_tccrys", x: 55, y: 110, r: 12 }, { id: "h_tccrys2", x: 355, y: 40, r: 12 }, { id: "h_tclamp", x: 100, y: 115, r: 9 }] }
  });
  STATIONS.push(
    { id: "r_signs", isle: "reef", name: "Bubble Signs", area: "r_gate", x: 106, y: 178, ic: "🪧", play: reefSigns },
    { id: "r_shells", isle: "reef", name: "Singing Shells", area: "r_garden", x: 186, y: 196, ic: "🐚", play: reefShells },
    { id: "r_finnip", isle: "reef", name: "Who's in the Net?", area: "r_kelp", x: 200, y: 128, ic: "🦈", play: reefFinnip },
    { id: "r_chest", isle: "reef", name: "Sunken Treasure", area: "r_ship", x: 300, y: 150, ic: "🧰", play: reefChest, lock: function () { return !S.cards.finnip; }, lockMsg: "A thick chain is wrapped around the chest. Someone with strong teeth could help... Is anyone stuck in the Kelp Forest?" },
    { id: "r_jelly", isle: "reef", name: "Jelly Jump", area: "r_glow", x: 200, y: 176, ic: "🪼", play: reefJelly, lock: function () { return !R().lit; }, lockMsg: "It's too dark to see! A glowing water Elamon could light the cave." },
    { id: "r_ride", isle: "reef", name: "Bubble Ride", area: "r_trench", x: 200, y: 150, ic: "🫧", play: reefRide },
    { id: "r_boss", isle: "reef", name: "Bubble Showdown", area: "r_lair", x: 254, y: 190, ic: "🎩", play: reefBoss, lock: function () { return !stationsDone(REEF_SIX); }, lockMsg: "Bumble's door is sealed with six bubbles. Fix the other six spots on Glimmer Reef first!" },
    { id: "t_sign", isle: "thunder", name: "Thunder-Struck Sign", area: "t_landing", x: 106, y: 136, ic: "🪧", play: thunderSign },
    { id: "t_drums", isle: "thunder", name: "Thunder Drums", area: "t_drums", x: 232, y: 170, ic: "🥁", play: thunderDrums },
    { id: "t_echo", isle: "thunder", name: "Echo Canyon", area: "t_echo", x: 204, y: 170, ic: "👂", play: thunderEcho },
    { id: "t_bridge", isle: "thunder", name: "Fix the Bridge", area: "t_bridge", x: 160, y: 160, ic: "🌉", play: thunderBridge },
    { id: "t_sort", isle: "thunder", name: "Lightning Sort", area: "t_peak", x: 182, y: 168, ic: "⚡", play: thunderSort },
    { id: "t_boss", isle: "thunder", name: "Thunder Showdown", area: "t_storm", x: 200, y: 176, ic: "🎩", play: thunderBoss, lock: function () { return !stationsDone(THUNDER_FIVE); }, lockMsg: "Rumble is waiting. Fix the other five spots on Thunder Cliffs first!" }
  );

  // draw extra things on the new areas
  function xDraw(id) {
    if (/^(i|k)_/.test(id)) return frostDraw(id);
    var s = "", m = M();
    if (id === "m_beach") s += mist(m.met ? .25 : .6);
    if (id === "m_lagoon") s += mist(m.met ? .2 : .5);
    if (id === "m_workshop") {
      var bimg = m.stolen && !m.beaten ? "barnaby" : "barnaby_eng";
      s += '<g data-act="barnaby" class="tap"><image href="' + IMG[bimg] + '" x="186" y="100" width="62" height="80"/>' + (m.built ? '' : '<circle cx="246" cy="104" r="7" fill="#ffd23a" stroke="#fff" stroke-width="1.5"/><text x="246" y="107.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="9" fill="#164a6e">!</text>') + '<rect x="180" y="96" width="74" height="88" fill="transparent"/></g>';
      var n = bpCount(); for (var i = 0; i < n; i++) s += '<rect x="' + (286 + i * 13) + '" y="' + (146 - (i % 2) * 3) + '" width="12" height="9" fill="#e9dcb2" stroke="#6e8ab8" stroke-width=".8" transform="rotate(' + (i * 7 - 10) + ' ' + (292 + i * 13) + ' 150)"/>';
      if (m.dome) s += '<ellipse cx="350" cy="140" rx="12" ry="9" fill="#bff4ff" opacity=".7" stroke="#fff"/>';
      if (m.prop) s += '<g transform="translate(320,170)"><circle r="3" fill="#d4a017"/><ellipse rx="3" ry="9" fill="#ffd23a" stroke="#b8860b"/><ellipse rx="9" ry="3" fill="#ffd23a" stroke="#b8860b"/></g>';
    }
    if (id === "m_lagoon") {
      s += '<g data-act="wreck" class="tap"><circle cx="238" cy="84" r="14" fill="#fff6c9" opacity=".22" class="glow"/><circle cx="238" cy="84" r="18" fill="transparent"/></g>';
      s += fishSpot(92, 170);
    }
    if (id === "m_shore" && m.chase && !m.beaten) s += '<image href="' + IMG.b_laugh + '" x="286" y="104" width="34" height="46"/>';
    if (id === "r_gate") s += '<g class="bob">' + subArt(-6, 112, .1) + '</g>';
    if (id === "r_kelp" && !S.cards.finnip) s += '<g data-act="finnipnet" class="tap"><image class="shiver" href="' + IMG.finnip + '" x="178" y="70" width="44" height="46" opacity=".9"/><rect x="176" y="68" width="48" height="50" fill="transparent"/></g>';
    if (id === "r_turtle") s += '<g data-act="shelly" class="tap"><image class="bob" href="' + IMG.turtle + '" x="168" y="102" width="64" height="50"/><circle cx="232" cy="104" r="7" fill="#fff" stroke="#2a8ad0" stroke-width="1.4"/><text x="232" y="107.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="9" fill="#164a6e">?</text><rect x="166" y="98" width="70" height="56" fill="transparent"/></g>';
    if (id === "r_trench" && S.cards.chompfin && !S.cards.megalojaw) s += '<g data-act="deep" class="tap"><circle cx="195" cy="200" r="16" fill="#7ff3ff" opacity=".25" class="glow"/><circle cx="195" cy="200" r="20" fill="transparent"/></g>';
    if (id === "r_lair" && !stationDone("r_boss")) s += '<image href="' + IMG.b_cast + '" x="190" y="126" width="46" height="46" opacity="' + (stationsDone(REEF_SIX) ? 1 : .75) + '"/>';
    if (id === "t_landing") s += fishSpot(244, 166);
    if (id === "t_village") {
      s += '<g data-act="ramsey" class="tap"><image href="' + IMG.ram + '" x="64" y="150" width="32" height="36"/><circle cx="94" cy="150" r="7" fill="#fff" stroke="#6b5640" stroke-width="1.4"/><text x="94" y="153.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="9" fill="#6b5640">?</text><rect x="60" y="144" width="42" height="46" fill="transparent"/></g>';
      if (!S.cards.runner) s += '<g data-act="runner" class="tap"><image class="dash" href="' + IMG.grab_run + '" x="236" y="150" width="24" height="25"/><rect x="230" y="146" width="36" height="32" fill="transparent"/></g>';
    }
    if (id === "t_storm" && !stationDone("t_boss")) s += '<image href="' + IMG.rumble + '" x="180" y="54" width="40" height="54" opacity="' + (stationsDone(THUNDER_FIVE) ? 1 : .75) + '"/>';
    if (id === "t_peak" && S.cards.zappip) s += '<image class="bob" href="' + IMG[lineCard("spark")] + '" x="200" y="64" width="30" height="24"/>';
    if (id === "t_cave") s += '<g data-act="chimes" class="tap"><circle cx="330" cy="150" r="20" fill="#bff4ff" opacity=".2" class="glow"/><rect x="306" y="120" width="50" height="60" fill="transparent"/></g>';
    return s;
  }
  function mist(op) {
    return '<g class="mist" pointer-events="none" opacity="' + op + '"><ellipse class="mistdrift" cx="120" cy="150" rx="170" ry="34" fill="#f3f7f8"/><ellipse class="mistdrift d2" cx="320" cy="110" rx="150" ry="28" fill="#eef4f6"/><ellipse class="mistdrift d3" cx="200" cy="200" rx="220" ry="26" fill="#f6fafb"/></g>';
  }
  function fishSpot(x, y) { return '<g data-act="fish" class="tap"><circle cx="' + x + '" cy="' + y + '" r="9" fill="#164a6e" stroke="#fff" stroke-width="2"/><text x="' + x + '" y="' + (y + 3.5) + '" text-anchor="middle" font-size="10">🎣</text><circle cx="' + x + '" cy="' + y + '" r="15" fill="transparent"/></g>'; }
  function xHint(id, dark, swimmer) {
    if (/^(i|k)_/.test(id)) return frostHint(id);
    var m = M();
    var H = {
      m_beach: !m.met ? "A spooky, misty beach... The old lighthouse has a light on. Someone lives there!" : allParts() && !m.stolen ? "You have every part! Hurry to Captain Barnaby at the lighthouse." : m.built ? "Your submarine is ready! Dive to Glimmer Reef from the sea map." : "Look for blueprint pieces with your magnifying glass.",
      m_workshop: !m.met ? "Someone is tinkering in here. Tap them!" : m.built ? "Captain Barnaby's workshop. Your boat is a submarine now!" : m.beaten ? "You got the engine back! Tap Captain Barnaby to build the submarine." : m.stolen ? "Bumble stole the engine! Chase him to the Lighthouse Shore!" : allParts() ? "You have everything! Tap Captain Barnaby." : "Tap Captain Barnaby to see the parts list or buy a hint.",
      m_lagoon: m.met && !m.dome ? "Barnaby's old boat sank here. See the mast? Tap it. You can fish in the lagoon, too." : "The Misty Lagoon. You can fish here.",
      m_shore: m.chase && !m.beaten ? "There's Bumble with the Bubble Engine! Tap Stop Bumble!" : "The Lighthouse Shore. The waves splash on the rocks.",
      r_gate: stationDone("r_signs") ? "Swim through the Coral Gate to the garden!" : "Bumble popped the vowel teams out of the signs! Tap 1.",
      r_garden: "Singing shells! Something glows in a cave nearby, too.",
      r_kelp: S.cards.finnip ? "The Kelp Forest. The net is gone!" : "Someone is stuck in that bubble net! Tap them.",
      r_ship: S.cards.finnip ? "The treasure chest is wrapped in a chain. Finnip can help!" : "A treasure chest... with a thick chain. Hmm.",
      r_glow: dark ? (swimmer ? "It's too dark to see! Tap " + CARDS[swimmer].name + " to light the cave." : "It's too dark! A glowing water Elamon could help.") : "The jellies glow! Play Jelly Jump. A wild jelly is floating by, too...",
      r_turtle: "Old Shelly the sea turtle knows lots of ocean words. Tap her!",
      r_trench: S.cards.chompfin && !S.cards.megalojaw ? "Something glows at the very bottom of the Trench..." : "Ride the bubbles down to Bumble's Lair!",
      r_lair: stationDone("r_boss") ? "Bumble's lair is empty. He swam off to Jumble's Tower!" : stationsDone(REEF_SIX) ? "Bumble is here! Tap the number when you're ready." : "Bumble is waiting. Fix the other spots first!",
      t_landing: stationDone("t_sign") ? "Up the path to Cliffside Village! You can fish off the dock." : "Rumble's thunder broke the sign! Tap 1 to fix it.",
      t_village: "Mountain goats! Professor Ramsey the ram loves words. Tap him!",
      t_drums: "BOOM! Listen to the word and drum the right sound.",
      t_echo: T().cave ? "Echo Canyon. The secret Crystal Cave is behind the giant ear!" : "The giant ears hear everything. Listen carefully... and maybe look carefully, too!",
      t_bridge: stationDone("t_bridge") ? "The bridge is fixed! On to Cloud Peak!" : "The bridge is missing planks. Build words to fix it!",
      t_peak: "Cloud Peak! Lightning zaps the rods. Sort the words!",
      t_storm: stationDone("t_boss") ? "Rumble's throne is empty. He stomped off to Jumble's Tower!" : stationsDone(THUNDER_FIVE) ? "Rumble is here! Tap the number when you're ready." : "Rumble is waiting on his throne. Fix the other spots first!",
      t_cave: S.cards.stormfang ? "The crystals hum happily. Stormfang loves it here." : "The crystals hum... Tap the big blue crystals."
    };
    return H[id];
  }
  function xButtons(id, dark) {
    if (/^(i|k)_/.test(id)) return frostButtons(id);
    var m = M(), b = [];
    if (id === "m_workshop") b.push(["🦭", "Captain Barnaby", "barnaby"]);
    if (id === "m_workshop" && m.met) b.push(["📋", "Parts list", "parts"]);
    if (id === "m_lagoon") { b.push(["🎣", "Fish in the lagoon", "fish"]); if (m.met && !m.dome) b.push(["⚓", "Sunken boat", "wreck"]); }
    if (id === "r_turtle") b.push(["🐢", "Old Shelly's Word Match", "shelly"]);
    if (id === "r_trench" && S.cards.chompfin && !S.cards.megalojaw) b.push(["✨", "The deep glow", "deep"]);
    if (id === "t_landing") b.push(["🎣", "Fish off the dock", "fish"]);
    if (id === "t_village") b.push(["🐏", "Professor Ramsey's Word Match", "ramsey"]);
    if (id === "t_cave") b.push(["💎", "Crystal Chimes", "chimes"]);
    return b;
  }
  function xAct(a, id, say) {
    if (/^(i|k)_/.test(id) && frostAct(a, id, say)) return true;
    if (a === "barnaby") { tone([300, 400], 0.08); barnabyTalk(); return true; }
    if (a === "parts") { var ov = overlay(); ov.box.appendChild(txt("h2", "", "Submarine Parts")); partsList(ov.box); var r = el("div", "row"); r.appendChild(btn("Close", "", function () { ov.close(); })); ov.box.appendChild(r); return true; }
    if (a === "fish") { tone([500, 700], 0.06); fishing(island, id === "t_landing" ? "dig" : id === "i_lake" ? "cw" : null); return true; }
    if (a === "wreck") { var m = M(); if (!m.met) { say("The top of an old mast sticks out of the water."); return true; } if (m.dome) { say("The old Bubbly Betty rests at the bottom of the lagoon."); return true; } var res = domeDive(); if (res) { say(res.msg); buzz(); } return true; }
    if (a === "finnipnet") { tone([700, 900], 0.06); reefFinnip(); return true; }
    if (a === "shelly") { tone([300, 200], 0.08); wordMatch("shelly"); return true; }
    if (a === "ramsey") { tone([300, 200], 0.08); wordMatch("ramsey"); return true; }
    if (a === "deep") { megaQuest(); return true; }
    if (a === "chimes") { crystalChimes(say); return true; }
    if (a === "runner") {
      tone([900, 600, 1200], 0.08); say("A Grabbager dashes by... and trips! \"Oops!\" He drops his card!"); addShells(5);
      setTimeout(function () { giveCards([{ id: "runner", shiny: false }], island); }, 600); return true;
    }
    return false;
  }

  // =================== Glimmer Reef stations ===================
  function vtPick(n, teams) { var pool = VT_ALL.filter(function (w) { return !teams || teams.indexOf(w[2]) >= 0; }); return freshWords(pool, n); }
  function reefSigns() {
    var words = vtPick(5);
    roundsScreen("Bubble Signs", words.length, function (head) {
      bumbleSays(head, "laugh", "Hee hee! I popped the {vawel|vowel} teams out of every sign! Now nobody can {reed|read} them!");
    }, function (k, areaEl, done) {
      var w = words[k], team = vtTeam(w[0]), others = ["ee", "ea", "ai", "oa"].filter(function (t) { return t !== team && !(k < 3 && (team === "ee" || team === "ea") && (t === "ee" || t === "ea")); });
      var ch = shuffle([team].concat(shuffle(others).slice(0, 2)));
      choicePuzzle(areaEl, { pic: w[1], big: gapWord(w[0], team), prompt: "Which vowel team goes in the bubble?", say: w[0], choices: ch, ans: team,
        rightMsg: "Yes! " + w[0] + " has " + team.split("").join(" ") + ".", rightSay: w[0] + "! " + team.split("").join(" ") + ".",
        onRight: function (box) { var g = box.querySelector(".gap"); if (g) { g.textContent = team; g.classList.add("fill"); } },
        wrongMsg: function (c) { return "Hmm, " + w[0].replace(team, c) + " isn't how we spell it. Look at the picture and try again."; } }, done);
    }, function (miss) { finishStation("r_signs", miss, null, 15, island); });
  }
  var SHELL_COL = { ee: "#2fa866", ea: "#4a90d9", ai: "#ff8fb1", oa: "#ff9a3a" }, SHELL_TONE = { ee: [660, 880], ea: [600, 800], ai: [520, 700], oa: [440, 600] };
  function reefShells() {
    var words = shuffle(vtPick(2, ["ee"]).concat(vtPick(1, ["ea"]), vtPick(2, ["ai"]), vtPick(1, ["oa"])));
    roundsScreen("Singing Shells", words.length, function (head) {
      head.appendChild(storyBox("Each shell sings one vowel team. Read the word, find its vowel team, and tap the shell that matches!", "narr")); speak("Each shell sings one vowel team. Read the word, find its vowel team, and tap the shell that matches!", "narr");
    }, function (k, areaEl, done) {
      var w = words[k], team = vtTeam(w[0]);
      choicePuzzle(areaEl, { pic: w[1], big: w[0], prompt: "Which shell sings this word's vowel team?", say: w[0], choices: ["ee", "ea", "ai", "oa"], ans: team, grid: true,
        label: function (c) { return '<span class="shellic" style="background:' + SHELL_COL[c] + '">🐚</span><span>' + c + '</span>'; },
        rightMsg: "La la la! The " + team + " shell sings " + w[0] + "!", onRight: function () { tone(SHELL_TONE[team], 0.12); },
        wrongMsg: function (c) { return "That's the " + c + " shell. Look at the middle of " + w[0] + ". Which two letters are together?"; } }, done);
    }, function (miss) { finishStation("r_shells", miss, null, 15, island); });
  }
  var LOOKALIKE = [
    ["I can ___ the boat.", "see", "sea", "👀"], ["Waves splash in the ___.", "sea", "see", "🌊"], ["Let's ___ at the beach.", "meet", "meat", "🤝"], ["The dog eats the ___.", "meat", "meet", "🍖"],
    ["The dog wags its ___.", "tail", "tale", "🐕"], ["Read me a fairy ___.", "tale", "tail", "📖"], ["The wind fills the ___.", "sail", "sale", "⛵"], ["The shop has a big ___.", "sale", "sail", "🏷️"],
    ["Cars drive on the ___.", "road", "rode", "🛣️"], ["I ___ my bike home.", "rode", "road", "🚲"], ["Fill the ___ with sand.", "pail", "pale", "🪣"], ["There are seven days in a ___.", "week", "weak", "📅"],
    ["A ___ makes honey.", "bee", "be", "🐝"], ["I ___ a book.", "read", "reed", "📖"]
  ];
  function reefFinnip() {
    if (stationDone("r_finnip")) return area("r_kelp");
    var list = shuffle(LOOKALIKE).slice(0, 3);
    roundsScreen("Who's in the Net?", list.length, function (head) {
      var t = "Someone is stuck in Bumble's bubble net! Bumble wrote silly words on each bubble. Pick the word that makes sense to pop it.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
      var im = el("img", "shiver netpic"); im.src = IMG.finnip; im.alt = "A little shark in a net"; head.appendChild(im);
    }, function (k, areaEl, done) {
      var L = list[k], sent = L[0];
      choicePuzzle(areaEl, { pic: L[3], big: sent.replace("___", '<span class="gap">___</span>'), prompt: "These words sound the same! Which one makes sense?", say: sent.replace("___", "blank"), who: "narr", choices: shuffle([L[1], L[2]]), ans: L[1],
        rightMsg: "Pop! \"" + sent.replace("___", L[1]) + "\"", rightSay: sent.replace("___", L[1]), onRight: function (box) { var g = box.querySelector(".gap"); if (g) { g.textContent = L[1]; g.classList.add("fill"); } },
        wrongMsg: function (c) { return "\"" + c + "\" sounds right, but it means something else. Read the sentence again!"; } }, done);
    }, function (miss) {
      R(); S.reef.r_finnip = { done: true, perfect: miss === 0 }; addShells(20 + (miss === 0 ? 5 : 0)); save();
      var ov = overlay(); ov.box.appendChild(txt("h2", "", "It's Finnip!"));
      var im = el("img", "bob"); im.src = IMG.finnip; im.alt = "Finnip"; im.style.cssText = "height:170px;display:block;margin:0 auto"; ov.box.appendChild(im);
      var tx = "The net pops! It's Finnip, the little shark from your very first adventure! Finnip remembers you and does a happy flip. \"Elex! You came back! I'll help you stop Bumble!\"";
      ov.box.appendChild(txt("p", "", tx)); speak("The net pops! It's Finnip, the little shark from your very first adventure! Finnip remembers you!", "narr"); tada();
      var r = el("div", "row"); r.appendChild(btn("🐟 Welcome back, Finnip!", "", function () { ov.close(); giveCards([{ id: "finnip", shiny: miss === 0 }], function () { area("r_kelp"); }); })); ov.box.appendChild(r);
    });
  }
  function vtChunks(w) { var t = vtTeam(w), i = w.indexOf(t), out = []; w.slice(0, i).split("").forEach(function (c) { out.push(c); }); out.push(t); w.slice(i + 2).split("").forEach(function (c) { out.push(c); }); return out; }
  function reefChest() {
    var words = vtPick(3).filter(function (w) { return w[0].length <= 5; });
    while (words.length < 3) words.push(pick(VT_ALL.filter(function (w) { return w[0].length === 4; })));
    roundsScreen("Sunken Treasure", 3, function (head) {
      var t = "The chest has 3 word locks. Vowel teams stick together on one tile! Build each word to open a lock.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var w = words[k], ch = vtChunks(w[0]), team = vtTeam(w[0]), dec = ["ee", "ea", "ai", "oa"].filter(function (t) { return t !== team; });
      chunkWord(areaEl, ch, [pick(dec)], { pic: w[1], prompt: "Lock " + (k + 1) + " of 3: build the word!", hint: function (c, need) { return need.length === 2 ? "Listen to the middle sound. Which vowel team makes it?" : "Say it slowly: " + w[0] + ". What sound comes next?"; } }, done);
    }, function (miss, head, areaEl) {
      var t = "Click, click, click! The locks open... but the chain is still wrapped tight! Finnip swims up. CHOMP! Finnip bites right through the chain!";
      head.innerHTML = ""; var im = el("img", "pop"); im.src = IMG[lineCard("shark") || "finnip"]; im.alt = ""; im.style.cssText = "height:150px;display:block;margin:0 auto"; areaEl.appendChild(im);
      areaEl.appendChild(storyBox(t, "narr")); speak(t, "narr"); tone([200, 900], 0.1);
      var r = el("div", "row"); r.appendChild(btn("Open the chest!", "", function () { finishStation("r_chest", miss, null, 30, island); })); areaEl.appendChild(r);
    });
  }
  function reefJelly() {
    var rounds = [["ai", "rain", "🌧️"], ["oa", "boat", "🚤"], ["e", "bee", "🐝"]];
    roundsScreen("Jelly Jump", rounds.length, function (head) {
      var t = "Hop across on the jellies! Tap only the jellies with the sound you hear. There are two in each round.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var R0 = rounds[k], teams = R0[0] === "e" ? ["ee", "ea"] : [R0[0]];
      var good = shuffle(VT_ALL.filter(function (w) { return teams.indexOf(w[2]) >= 0 && w[0] !== R0[1]; })).slice(0, 2);
      var bad = shuffle(VT_ALL.filter(function (w) { return teams.indexOf(w[2]) < 0; })).slice(0, 3);
      var box = el("div", "puzzle jelly"), miss = 0, got = 0; areaEl.appendChild(box);
      var top = el("div", "cptop"); top.appendChild(txt("div", "pic", R0[2]));
      var label = R0[0] === "e" ? "the long e sound, like bee (ee or ea)" : "the " + R0[0] + " sound, like " + R0[1];
      top.appendChild(el("div", "bigword small", "Find " + label));
      var sb = txt("button", "say", "🔊"); sb.type = "button"; sb.addEventListener("click", function () { speak("Find the words with " + label.replace("(ee or ea)", ""), "narr"); }); top.appendChild(sb);
      box.appendChild(top);
      var grid = el("div", "jellies"), msg = txt("p", "pmsg", ""); box.appendChild(grid); box.appendChild(msg);
      shuffle(good.map(function (w) { return [w, true]; }).concat(bad.map(function (w) { return [w, false]; }))).forEach(function (p, i) {
        var b = el("button", "jellyb"); b.type = "button"; b.style.animationDelay = (i * -0.6) + "s"; if (p[1]) b.dataset.ok = "1";
        b.innerHTML = '<img alt="" src="' + IMG.jellop + '"><span>' + p[0][0] + '</span>';
        b.addEventListener("click", function () {
          if (b.disabled) return; b.disabled = true;
          if (p[1]) { got++; b.classList.add("ok"); tone([700 + got * 200], 0.06); speak(p[0][0], "narr"); if (got === 2) { msg.textContent = "Boing boing! You made it across!"; ding(); setTimeout(function () { done(miss); }, 1300); } }
          else { miss++; b.classList.add("no"); buzz(); var t = "Splash! " + p[0][0] + " has " + p[0][2] + ". Listen for " + label.replace(/ \(.*\)/, "") + "."; msg.textContent = t; speak(t, "narr"); }
        });
        grid.appendChild(b);
      });
      setTimeout(function () { speak("Find the words with " + label.replace("(ee or ea)", ""), "narr"); }, 250);
    }, function (miss) { finishStation("r_jelly", miss, null, 20, island); });
  }
  var RIDE_SENTS = [["The goat ate a green leaf.", "🐐"], ["A snail sat on the boat.", "🐌"], ["We eat toast and cheese.", "🍞"], ["The seal can swim in the sea.", "🦭"], ["Rain falls on my coat.", "🌧️"],
    ["The queen has a gold chain.", "👸"], ["I see three sheep.", "🐑"], ["The train goes down the road.", "🚆"], ["Bees buzz in the tree.", "🐝"], ["My boat has a big sail.", "⛵"]];
  window.__SENTS = window.__SENTS.concat(RIDE_SENTS);
  function reefRide() {
    sentenceRounds("Bubble Ride", island, { text: "Hop in a bubble and ride down the Trench! Each bubble has a mixed-up sentence. Fix it to sink deeper." },
      freshSent(RIDE_SENTS, 3), { prompt: function (k) { return "Bubble " + (k + 1) + " of 3: fix the sentence!"; } }, function (miss) { finishStation("r_ride", miss, null, 20, island); });
  }
  var BOSS_VT = [["My {boat} floats on the water.", "⛵"], ["A {snail} is very slow.", "🐌"], ["The {goat} eats grass.", "🐐"], ["Waves crash on the {beach}.", "🏖️"], ["Three {sheep} sleep in the barn.", "🐑"], ["I put on my {coat}.", "🧥"],
    ["The {train} goes fast.", "🚆"], ["A {seal} swims by.", "🦭"], ["I eat a {peach}.", "🍑"], ["Wash with {soap}.", "🧼"], ["Plant a {seed}.", "🌱"], ["The {rain} is wet.", "🌧️"]];
  function swapTeam(w, t2) { var t = vtTeam(w); return w.replace(t, t2); }
  function reefBoss() {
    var list = shuffle(BOSS_VT).slice(0, 5), taunts = ["Lucky {gooss|guess}!", "Hmph. Not {bod|bad}.", "Stop fixing my {bubbels|bubbles}!", "This is my {beggest|biggest} {bobble|bubble} yet!"], moods = ["cast", "laugh", "surprised", "surprised", "cast"];
    roundsScreen("Bubble Showdown", list.length, function (head) {
      bumbleSays(head, "cast", "You found my lair? I'll mix up the {vawels|vowels} in ALL my {sentunces|sentences}! Splish splash!");
    }, function (k, areaEl, done, head) {
      if (k > 0) { head.innerHTML = ""; var bs = bumbleSays(head, moods[k], taunts[k - 1]); var u = bs.querySelector(".unj"); if (u) u.click(); }
      var L = list[k], right = L[0].match(/\{(\w+)\}/)[1], team = vtTeam(right);
      var wrongTeams = ["ee", "ea", "ai", "oa"].filter(function (t) { return t !== team && !((team === "ee" || team === "ea") && (t === "ee" || t === "ea")); });
      var wrong = swapTeam(right, pick(wrongTeams)), sentence = L[0].replace("{" + right + "}", right);
      var box = el("div", "puzzle"), miss = 0; areaEl.appendChild(box);
      var top = el("div", "cptop"); top.appendChild(txt("div", "pic", L[1])); box.appendChild(top);
      var msg = txt("p", "pmsg", "Bumble mixed up one word. Tap the word that's wrong!");
      var line = el("div", "tapsent"); box.appendChild(line); box.appendChild(msg);
      L[0].replace("{" + right + "}", "@@").split(" ").forEach(function (w) {
        var isW = w.indexOf("@@") >= 0, shown = isW ? w.replace("@@", wrong) : w;
        var b = txt("button", "tw", shown); b.type = "button"; if (isW) b.dataset.ok = "1";
        b.addEventListener("click", function () {
          if (box.dataset.step) return;
          if (isW) { box.dataset.step = 1; b.classList.add("found"); tone([800, 600], 0.06); fix(b, shown, w); }
          else { miss++; buzz(); b.classList.add("no"); setTimeout(function () { b.classList.remove("no"); }, 600); msg.textContent = "\"" + w.replace(/[.,!]/, "") + "\" is right. Look for a word that looks funny!"; speak(msg.textContent, "narr"); }
        });
        line.appendChild(b);
      });
      speak(sentence.replace(right, wrong), "bumble");
      function fix(b, shown, raw) {
        var opts = shuffle([right, wrong, swapTeam(right, pick(wrongTeams.filter(function (t) { return wrong.indexOf(t) < 0; })) || "oa")]);
        opts = opts.filter(function (o, i) { return opts.indexOf(o) === i; });
        var cp = el("div"); box.appendChild(cp);
        choicePuzzle(cp, { prompt: "How do you spell it the right way?", choices: opts, ans: right, rightMsg: "Fixed! \"" + sentence + "\"", rightSay: sentence,
          onRight: function () { b.textContent = raw.replace("@@", right); b.classList.remove("found"); b.classList.add("fixed"); },
          wrongMsg: function (c) { return "Not that one. Look at the picture. Which vowel team spells it?"; } }, function (m) { miss += m; setTimeout(function () { done(miss); }, 200); });
      }
    }, function (miss, head, areaEl) {
      head.innerHTML = "";
      bumbleSays(head, "sulk", "My {bobbles|bubbles}! You fixed them ALL! I'm swimming to my brother's tower! Jumble will be so {mod|mad}...", function () {
        setTimeout(function () {
          S.reef.r_boss = { done: true, perfect: miss === 0 }; S.reefDone = true; addShells(40 + (miss === 0 ? 10 : 0)); save();
          giveCards([{ id: "bumble", shiny: miss === 0 }], function () {
            var then = function () { bigOverlay("Glimmer Reef is fixed!", "b_sulk", "Bumble swims away in a trail of soggy bubbles. The reef sparkles again! Old Shelly says something still glows deep in the Trench...", "Hooray!", function () { area("r_lair"); }, ""); };
            if (S.cards.finnip && !S.cards.chompfin) evolveTo("finnip", "chompfin", "Finnip is so proud of you, its fins start to shine!", then); else then();
          });
        }, 1200);
      });
      var u = head.querySelector(".unj"); if (u) u.click();
    });
  }
  function megaQuest() {
    if (!S.cards.chompfin || S.cards.megalojaw) return;
    sentenceRounds("The Deep Glow", island, { text: "Chompfin swims down to the very bottom of the Trench. Something glows down there! Fix the sentences to light the way." },
      [["Chompfin swims down deep.", "🦈"], ["The sea is dark and cold.", "🌊"], ["A bright pearl glows at the bottom.", "🫧"]], { prompt: function (k) { return "Deeper! " + (k + 1) + " of 3"; } }, function (miss) {
        addShells(25); save();
        evolveTo("chompfin", "megalojaw", "Chompfin touches the glowing pearl... a giant swirl of water spins around it!", function () { area("r_trench"); });
      });
  }

  // =================== Thunder Cliffs stations ===================
  function dgPick(n, pos) { return freshWords(DG.filter(function (w) { return !pos || w[3] === pos; }), n); }
  function dgGap(w) { var p = dgSplit(w); return w[3] === "start" ? '<span class="gap">_ _</span>' + p[1] : p[0] + '<span class="gap">_ _</span>'; }
  function thunderSign() {
    var words = dgPick(3, "start").concat(dgPick(2, "end"));
    roundsScreen("Thunder-Struck Sign", words.length, function (head) {
      rumbleSays(head, "main", "HA HA! My thunder knocked the sounds off every sign! What a QUIET storm! (That means LOUD!)");
    }, function (k, areaEl, done) {
      var w = words[k];
      choicePuzzle(areaEl, { pic: w[1], big: dgGap(w), prompt: w[3] === "start" ? "Which sound starts the word?" : "Which sound ends the word?", say: w[0], choices: ["sh", "ch", "th"], ans: w[2],
        rightMsg: "Yes! " + w[0] + "!", rightSay: w[0] + "!", onRight: function (box) { var g = box.querySelector(".gap"); if (g) { g.textContent = w[2]; g.classList.add("fill"); } },
        wrongMsg: function (c) { return "Say it slowly: " + w[0] + ". Does it sound like " + c + "? Try again!"; } }, done);
    }, function (miss) { finishStation("t_sign", miss, null, 15, island); });
  }
  function thunderDrums() {
    var words = dgPick(3, "start").concat(dgPick(3, "end"));
    roundsScreen("Thunder Drums", words.length, function (head) {
      var t = "Listen to the word, then BOOM the drum with the right sound! First the beginning sound, then the ending sound.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var w = words[k], end = w[3] === "end";
      choicePuzzle(areaEl, { pic: w[1], prompt: (end ? "How does " : "How does ") + "the word " + (end ? "END" : "START") + "? Tap 🔊 to hear it again.", say: w[0], choices: ["sh", "ch", "th"], ans: w[2], cls: "drums",
        label: function (c) { return '<span class="drum">🥁</span><span>' + c + '</span>'; },
        rightMsg: "BOOM! " + w[0] + (end ? " ends with " : " starts with ") + w[2] + "!", rightSay: w[0] + (end ? " ends with " : " starts with ") + w[2].split("").join(" ") + "!",
        onRight: function (box) { tone([110, 80], 0.15); var bw = el("div", "bigword", end ? dgSplit(w)[0] + '<span class="hl">' + w[2] + '</span>' : '<span class="hl">' + w[2] + '</span>' + dgSplit(w)[1]); box.insertBefore(bw, box.querySelector(".choices")); },
        wrongMsg: function (c) { return "Listen again: " + w[0] + ". " + (end ? "Listen to the very end." : "Listen to the very start."); } }, done);
    }, function (miss) { finishStation("t_drums", miss, null, 15, island); });
  }
  var ECHO_SETS = [["ship", "chip"], ["shop", "chop"], ["chin", "thin", "shin"], ["sheep", "cheap"], ["math", "mash"], ["bath", "bash"], ["shoe", "chew"], ["sheet", "cheat"], ["shore", "chore"], ["thick", "chick"], ["share", "chair"], ["wish", "with"]];
  function thunderEcho() {
    var sets = shuffle(ECHO_SETS).slice(0, 5);
    roundsScreen("Echo Canyon", sets.length, function (head) {
      var t = "The giant ears echo every word. Listen carefully and tap the word you hear! The words look almost the same, so read every letter.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var set = sets[k], ans = pick(set);
      choicePuzzle(areaEl, { pic: "👂", prompt: "Which word did the echo say? Tap 🔊 to hear it again.", say: ans + "... " + ans, choices: shuffle(set), ans: ans,
        rightMsg: "Yes! The echo said " + ans + "!", rightSay: ans + "!", wrongMsg: function (c) { return "That says " + c + ". Listen again to the first sound... or the last sound!"; } }, done);
    }, function (miss) { finishStation("t_echo", miss, null, 15, island); });
  }
  function thunderBridge() {
    var words = dgPick(2, "start").concat(dgPick(2, "end")).filter(function (w) { return w[0].length <= 6; });
    roundsScreen("Fix the Bridge", words.length, function (head) {
      var t = "The bridge is missing planks! sh, ch and th stick together on one tile. Build each word to lay a plank.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var w = words[k], p = dgSplit(w), ch = w[3] === "start" ? [w[2]].concat(p[1].split("")) : p[0].split("").concat([w[2]]);
      if (w[0] === "shell") ch = ["sh", "e", "l", "l"];
      var dec = ["sh", "ch", "th"].filter(function (d) { return d !== w[2]; });
      chunkWord(areaEl, ch, [pick(dec)], { pic: w[1], prompt: "Plank " + (k + 1) + " of " + words.length + ": build the word!", hint: function (c, need) { return need.length === 2 ? "Listen: " + w[0] + ". Is it sh, ch or th?" : "Say it slowly: " + w[0] + ". What sound comes next?"; } }, done);
    }, function (miss) { finishStation("t_bridge", miss, null, 20, function () { bigOverlay("The bridge is fixed!", null, "All the planks are back! Now you can cross to Cloud Peak.", "Cross it!", function () { area("t_bridge"); }); }); });
  }
  function thunderSort() {
    var A = shuffle(dgPick(2, null).concat(dgPick(2, null), dgPick(2, null))).slice(0, 6);
    var B = dgPick(2, "start").concat(dgPick(2, "end"));
    var all = A.concat(shuffle(B).slice(0, 3));
    roundsScreen("Lightning Sort", all.length, function (head) {
      var t = "Lightning is zapping words everywhere! First, zap each word into its cloud. Then tell me where the sound is.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var w = all[k];
      if (k < 6) {
        choicePuzzle(areaEl, { pic: w[1], big: w[0], prompt: "Which cloud does this word go in?", say: w[0], choices: ["sh", "ch", "th"], ans: w[2], cls: "clouds",
          label: function (c) { return '<span class="cloud">☁️</span><span>' + c + '</span>'; }, rightMsg: "ZAP! " + w[0] + " has " + w[2] + "!", onRight: function () { tone([1600, 300], 0.06); },
          wrongMsg: function (c) { return "Look at " + w[0] + " again. Find the two letters that make one sound."; } }, done);
      } else {
        choicePuzzle(areaEl, { pic: w[1], big: w[3] === "start" ? '<span class="hl">' + w[2] + '</span>' + dgSplit(w)[1] : dgSplit(w)[0] + '<span class="hl">' + w[2] + '</span>', prompt: "Is the " + w[2] + " at the BEGINNING or the END?", say: w[0], choices: ["⬅ Beginning", "End ➡"], ans: w[3] === "start" ? "⬅ Beginning" : "End ➡",
          rightMsg: "Yes! " + w[2] + " is at the " + (w[3] === "start" ? "beginning" : "end") + " of " + w[0] + ".", wrongMsg: function () { return "Look again. Where is " + w[2] + " in " + w[0] + "?"; } }, done);
      }
    }, function (miss) {
      finishStation("t_sort", miss, null, 20, function () {
        if (S.cards.zappip) return island();
        var ov = overlay(); ov.box.appendChild(txt("h2", "", "Who's that on the lightning rod?"));
        var im = el("img", "bob"); im.src = IMG.zappip; im.alt = "Zappip"; im.style.cssText = "height:160px;display:block;margin:0 auto"; ov.box.appendChild(im);
        var tx = "A little yellow Elamon is charging up on the lightning rod. Bzzzt! It's Zappip, your friend from your very first adventure! Zappip squeaks and zooms into your arms. \"Elex! Let's stop Rumble together!\"";
        ov.box.appendChild(txt("p", "", tx)); speak("It's Zappip, your friend from your very first adventure! Zappip remembers you!", "narr"); tada();
        var r = el("div", "row"); r.appendChild(btn("⚡ Welcome back, Zappip!", "", function () { ov.close(); giveCards([{ id: "zappip", shiny: miss === 0 }], function () { area("t_peak"); }); })); ov.box.appendChild(r);
      });
    });
  }
  var OPPOSITES = [["What a TINY mountain!", "TINY", "huge", "🏔️"], ["This storm is so QUIET!", "QUIET", "loud", "⛈️"], ["The sun is so COLD today!", "COLD", "hot", "☀️"], ["My rain cloud is so DRY!", "DRY", "wet", "🌧️"],
    ["You are so SLOW, Elex!", "SLOW", "fast", "🏃"], ["Look how DARK the lightning is!", "DARK", "bright", "⚡"], ["My hat is so SHORT!", "SHORT", "tall", "🎩"], ["My mountain is so FLAT!", "FLAT", "steep", "⛰️"], ["The ocean is so EMPTY!", "EMPTY", "full", "🌊"], ["My thunder is so SOFT!", "SOFT", "loud", "🥁"]];
  var OPP_DECOY = ["sad", "red", "wet", "slow", "tiny", "soft", "cold", "happy", "round"];
  function thunderBoss() {
    var dw = shuffle(dgPick(2, "start").concat(dgPick(2, "end"))).slice(0, 3), op = shuffle(OPPOSITES).slice(0, 3), seq = [];
    for (var i = 0; i < 3; i++) { seq.push(["w", dw[i]]); seq.push(["o", op[i]]); }
    var moods = ["main", "grumpy", "wink", "grumpy", "cheer", "main"];
    roundsScreen("Thunder Showdown", seq.length, function (head) {
      rumbleSays(head, "cheer", "BOOM! I'm Rumble, Jumble's brother! I say everything BACKWARDS, and my thunder breaks words. You'll NEVER fix them! (That means you will...)");
    }, function (k, areaEl, done, head) {
      var R0 = seq[k];
      if (R0[0] === "w") {
        if (k > 0) { head.innerHTML = ""; rumbleSays(head, moods[k], pick(["KABOOM! Fix THIS word, if you can!", "My thunder is SO weak! (It's strong!)", "Ha! This one is EASY! (It's hard!)"])); }
        var w = R0[1];
        choicePuzzle(areaEl, { pic: w[1], big: dgGap(w), prompt: "Rumble's thunder broke the word! Which sound is missing?", say: w[0], choices: ["sh", "ch", "th"], ans: w[2], rightMsg: "Fixed! " + w[0] + "!", rightSay: w[0] + "!",
          onRight: function (box) { var g = box.querySelector(".gap"); if (g) { g.textContent = w[2]; g.classList.add("fill"); } }, wrongMsg: function (c) { return "Say it slowly: " + w[0] + ". Listen for " + (w[3] === "start" ? "the first" : "the last") + " sound."; } }, done);
      } else {
        var o = R0[1]; head.innerHTML = ""; rumbleSays(head, moods[k], o[0]);
        var decs = shuffle(OPP_DECOY.filter(function (d) { return d !== o[2] && d !== o[1].toLowerCase(); })).slice(0, 1);
        choicePuzzle(areaEl, { pic: o[3], prompt: "Rumble says everything BACKWARDS! He said \"" + o[1].toLowerCase() + ".\" What does he REALLY mean?", say: "Rumble said " + o[1].toLowerCase() + ". What does he really mean?", who: "narr", choices: shuffle([o[2], o[1].toLowerCase()].concat(decs)), ans: o[2], small: true,
          rightMsg: "Yes! The opposite of " + o[1].toLowerCase() + " is " + o[2] + "!", wrongMsg: function (c) { return c === o[1].toLowerCase() ? "That's what Rumble SAID. He always says the opposite! What's the opposite of " + c + "?" : "Hmm. What is the opposite of " + o[1].toLowerCase() + "?"; } }, done);
      }
    }, function (miss, head, areaEl) {
      head.innerHTML = ""; rumbleSays(head, "beaten", "Oh, GREAT. I'm SO happy you won! (I'm not.) I'm going to my brother's tower. Jumble won't like this one bit... and that's NOT backwards!");
      setTimeout(function () {
        S.thunder.t_boss = { done: true, perfect: miss === 0 }; S.thunderDone = true; addShells(40 + (miss === 0 ? 10 : 0)); save();
        var r = el("div", "row"); r.appendChild(btn("Yay!", "", function () {
          giveCards([{ id: "rumble", shiny: miss === 0 }], function () {
            var then = function () { bigOverlay("Thunder Cliffs is fixed!", "r_beaten", "Rumble stomps off under his little rain cloud. The storm clears and a rainbow comes out! Professor Ramsey says the crystals in Echo Canyon have been humming...", "Hooray!", function () { area("t_storm"); }, ""); };
            if (S.cards.zappip && !S.cards.voltwing) evolveTo("zappip", "voltwing", "Zappip is SO proud of you, sparks start to fly from its wings!", then); else then();
          });
        })); areaEl.appendChild(r);
      }, 400);
    });
  }
  var CHIME_SENTS = [["The ship has a big chest.", "🚢"], ["Three fish swim by the shell.", "🐟"], ["I wish for a peach.", "🍑"], ["The sheep sat on the bench.", "🐑"], ["Brush your teeth after lunch.", "🪥"], ["The chick is in the bath.", "🐤"]];
  function crystalChimes(say) {
    if (S.cards.stormfang) { tone([1200, 1500, 1800], 0.1); return say("The crystals chime a happy song for Stormfang."); }
    if (!S.cards.voltwing) { tone([400, 300], 0.1); return say("The crystals hum... but nothing happens. Maybe they need a stronger spark. Come back after you beat Rumble!"); }
    sentenceRounds("Crystal Chimes", island, { text: "Voltwing's wings crackle near the crystals! Each crystal has a mixed-up sentence. Fix them to make the crystals chime." },
      freshSent(CHIME_SENTS, 3), { prompt: function (k) { return "Crystal " + (k + 1) + " of 3"; } }, function (miss) {
        addShells(25); save();
        evolveTo("voltwing", "stormfang", "The crystals chime and flash! Lightning swirls around Voltwing...", function () { area("t_cave"); });
      });
  }

  // =================== sh / ch / th fishing ===================
  var FISH_MODES = {
    dig: {
      target: function () { var d = pick(["sh", "ch", "th"]), pos = Math.random() < .55 ? "start" : "end", ex = pick(DG.filter(function (w) { return w[2] === d && w[3] === pos; })); return { d: d, pos: pos, word: ex[0], pic: ex[1] }; },
      small: function (t) { return "Catch a fish whose word " + (t.pos === "start" ? "STARTS" : "ENDS") + " with"; },
      big: function (t) { return t.d; },
      say: function (t) { return "Catch a fish whose word " + (t.pos === "start" ? "starts" : "ends") + " like " + t.word + "!"; },
      pickMsg: function (t) { return "Tap a fish whose word " + (t.pos === "start" ? "starts" : "ends") + " with " + t.d + ", like " + t.word + "."; },
      words: function (t) {
        var good = shuffle(DG.filter(function (w) { return w[2] === t.d && w[3] === t.pos && w[0] !== t.word; })).slice(0, 1 + (Math.random() < .4 ? 1 : 0)).map(function (w) { return w[0]; });
        var bad = shuffle(DG.filter(function (w) { return w[3] === t.pos && w[2] !== t.d; })).slice(0, 4 - good.length).map(function (w) { return w[0]; });
        return shuffle(good.map(function (w) { return [w, true]; }).concat(bad.map(function (w) { return [w, false]; })));
      },
      wrong: function (t, w) { var x = DG.filter(function (d) { return d[0] === w; })[0]; return "\"" + w + "\" " + (t.pos === "start" ? "starts" : "ends") + " with " + (x ? x[2] : "a different sound") + ", not " + t.d + ". The fish swims away."; },
      right: function (t, w) { return "\"" + w + "\" " + (t.pos === "start" ? "starts" : "ends") + " with " + t.d + "!"; }
    }
  };

  // =================== Jumble calls his brothers ===================
  function brothersIntro() {
    if (S.bros) return; S.bros = true; save();
    var ov = overlay(); ov.box.classList.add("wide"); ov.box.appendChild(txt("h2", "", "Uh oh... Jumble is back!"));
    var h = el("div"); ov.box.appendChild(h);
    jumbleSays(h, "grumpy", "You fixed Ember Isle AND Fernwood? That's it! I'm calling my BROTHERS!", function () {
      setTimeout(function () {
        var bros = el("div", "bros");
        [["b_laugh", "Bumble"], ["rumble", "Rumble"]].forEach(function (b) { var f = el("figure"); var im = el("img", "pop"); im.src = IMG[b[0]]; im.alt = b[1]; f.appendChild(im); f.appendChild(txt("figcaption", "", b[1])); bros.appendChild(f); });
        ov.box.appendChild(bros);
        var t = "Jumble has brothers! Bumble mixes up vowel sounds. Rumble booms everything backwards. Thunder Cliffs is open on your sea map! And psst... Nutmeg in Fernwood just found a Secret Map.";
        ov.box.appendChild(txt("p", "", t)); speak(t, "narr"); tone([200, 150, 120], 0.2);
        var r = el("div", "row"); r.appendChild(btn("Let's go!", "", function () { ov.close(); })); ov.box.appendChild(r);
      }, 500);
    });
  }

  // =====================================================================
  // ===== NEW (Dec 29, 2026): the icebreaker quest (Krakatoot) and Frostcap Isle
  // =====================================================================
  function F() { return S.frost = S.frost || {}; }
  var FROST_FIVE = ["i_sign", "i_snowman", "i_math", "i_sled", "i_cave"];

  // ---------- new cards ----------
  Object.assign(EL, { Rock: "#8a7560", Ice: "#3f9fd0" });
  Object.assign(CARDS, {
    pebblet: { name: "Pebblet", el: "Rock", stage: "Stage 1 · Old Friend", img: "pebblet", num: "024", fact: "Pebblet remembers Elex from his very first adventure!", how: "Free the friend frozen in the Ice Cave" },
    craggle: { name: "Craggle", el: "Rock", stage: "Stage 2", img: "craggle", num: "025", fact: "The cracks in its stones glow orange when it gets excited.", how: "Pebblet evolves when Frostcap is fixed" },
    terraquake: { name: "Terraquake", el: "Rock", stage: "Stage 3", img: "terraquake", num: "026", fact: "A tiny mountain grows on its back. Little birds like to nest there.", how: "A secret under the northern lights..." },
    flurrby: { name: "Flurrby", el: "Ice", stage: "Wild Elamon", img: "flurrby", num: "027", fact: "It rolls down hills on purpose so it gets bigger and fluffier.", how: "Calm the wild snowball in Snowman Meadow" },
    krakit: { name: "Krakit", el: "Water", stage: "Baby Kraken", img: "krakit", num: "028", fact: "It wears a bottle cap hat and never lets go of its lucky gold coin.", how: "Krakatoot's baby joins you after the big battle" },
    puffles: { name: "Auntie Puffles", el: "Friend", stage: "Cocoa maker", img: "puffles", num: "F05", fact: "Her cocoa has exactly seven marshmallows. Always seven.", crew: true, how: "Win Auntie Puffles' Word Match in Snowglobe Village" },
    krakatoot: { name: "Krakatoot", el: "Friend", stage: "Gentle sea giant", img: "krak_happy", num: "F06", fact: "He has 300 shiny spoons, and he knows the name of every one.", crew: true, how: "Calm Krakatoot in Kraken's Deep" },
    sledgrab: { name: "Sled Grabbager", el: "Crew", stage: "Jumble's crew", img: "grab_sled", num: "C06", fact: "He can't steer. He just yells WHEEE and hopes for the best.", crew: true, how: "Catch the Grabbager on Sled Hill" },
    snowgrab: { name: "Snowsuit Grabbager", el: "Crew", stage: "Jumble's crew", img: "grab_snow", num: "C07", fact: "His snowsuit is so puffy he can't put his arms down.", crew: true, how: "Spot the Grabbager hiding in Snowglobe Village" },
    wjumble: { name: "Winter Jumble", el: "Trickster", stage: "The Trickster", img: "j_w_cheer", num: "J04", fact: "He wears earmuffs so he can't hear you fixing his words.", boss: true, how: "Beat Jumble in his Ice Palace" }
  });
  PAGES.push({ id: "frost", name: "Frostcap Isle", cards: ["pebblet", "craggle", "terraquake", "flurrby", "krakit", "puffles", "krakatoot", "sledgrab", "snowgrab", "wjumble"] });
  LINES_OWNED.rock = ["terraquake", "craggle", "pebblet"]; LINES_OWNED.ice = ["flurrby"]; LINES_OWNED.kraken = ["krakit"];
  SWIMMERS.push("kraken");
  Object.assign(DECKSIZE, { pebblet: [220, 425, 104, 100], craggle: [210, 398, 112, 127], terraquake: [200, 388, 124, 137], flurrby: [218, 425, 104, 100] });

  // ---------- battle families, moves, foes ----------
  Object.assign(MOVES, {
    pebtoss: { name: "Pebble Toss", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    boulder: { name: "Boulder Bash", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    stonewall: { name: "Stone Wall", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    grit: { name: "Get Gritty", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    mossnap: { name: "Mossy Nap", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    landslide: { name: "Landslide", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    snowpuff: { name: "Snow Puff", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    frostbonk: { name: "Frosty Bonk", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    fluffshield: { name: "Fluff Shield", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    chillout: { name: "Chill Out", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    cocoasip: { name: "Cocoa Sip", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    blizzard: { name: "Blizzard Burst", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 },
    inksplat: { name: "Ink Splat", kind: "atk", fx: "Hit for 2. Perfect: 4!", lo: 2, hi: 4 },
    tickle: { name: "Tentacle Tickle", kind: "atk", fx: "Hit for 2. Perfect: 5!", lo: 2, hi: 5 },
    bcshield: { name: "Bottle Cap Shield", kind: "sup", fx: "Block 2. Perfect: block it all!", act: "shield" },
    shinyhunt: { name: "Shiny Hunt", kind: "sup", fx: "Next attack +1. Perfect: +4!", act: "boost" },
    seasnack: { name: "Seaweed Snack", kind: "heal", fx: "Heal 2. Perfect: heal 5!", lo: 2, hi: 5 },
    tornado: { name: "Treasure Tornado", kind: "special", fx: "Hit for 5. Perfect: 9!", lo: 5, hi: 9 }
  });
  Object.assign(FAMILY, {
    rock: { el: "rock", label: "Rock", col: "#8a7560", special: "landslide", deck: function () { return ["pebtoss", "pebtoss", "pebtoss", "boulder", "stonewall", "stonewall", "grit", "grit", "mossnap", "mossnap"]; } },
    ice: { el: "ice", label: "Ice", col: "#3f9fd0", special: "blizzard", deck: function () { return ["snowpuff", "snowpuff", "snowpuff", "frostbonk", "fluffshield", "fluffshield", "chillout", "chillout", "cocoasip", "cocoasip"]; } },
    kraken: { el: "water", label: "Water", col: "#2a8ad0", special: "tornado", deck: function () { return ["inksplat", "inksplat", "inksplat", "tickle", "bcshield", "bcshield", "shinyhunt", "shinyhunt", "seasnack", "seasnack"]; } }
  });
  BEATS.fire.push("ice"); BEATS.rock.push("ice"); BEATS.ice = ["plant"];
  function crewCatchWin(k) {
    return function (box, say, back) {
      var f = FOES[k]; addShells(10);
      say("Eek! You caught the " + f.name + "! He drops 10 seashells."); speak("You caught the " + f.name + "! 10 seashells!", "narr");
      var r3 = el("div", "row"); r3.appendChild(btn("Keep exploring", "", function () { if (!S.cards[f.card]) giveCards([{ id: f.card, shiny: false }], back); else back(); })); box.appendChild(r3);
    };
  }
  Object.assign(FOES, {
    flurrby: { name: "Wild Flurrby", img: "flurrby", el: "ice", label: "Ice", col: "#3f9fd0", hp: 18, peek: true, ic: "❄️", friend: "flurrby", snack: "☕ Give a sip of cocoa", moves: [["Snow Puff", 3], ["Frosty Bonk", 4], ["Roly-Poly", 0, "it rolls away... and rolls right back! Nothing happens."]] },
    sledgrab: { name: "Sled Grabbager", img: "grab_sled", el: "crew", label: "Crew", col: "#6b5640", hp: 16, peek: true, crew: true, ic: "🛷", card: "sledgrab", moves: [["Sled Slam", 3], ["Sneaky Swipe", 2], ["Wipeout", 0, "he crashes into a snowbank! Nothing happens."]] },
    // the boss: big, grabs every 3rd turn (make a compound word to wiggle free), stronger when angry,
    // and a little easier after each loss (see battle()). Tuned with a simulation: Flarefox and no
    // upgrades wins about 4 in 10; with Nutmeg's gear about 9 in 10; Spark or Plant about 3 in 4.
    krakatoot: { name: "Krakatoot", img: "krak_angry", el: "water", label: "Water", col: "#2a6aa0", hp: 50, big: true, grab: 3, enrage: true, mercy: true, ic: "🐙",
      tip: "Nutmeg's tip: Spark and Plant Elamons are extra strong against sea monsters!",
      moves: [["Tentacle Slap", 4], ["Ink Squirt", 5], ["Whirlpool Spin", 6], ["Ooh, Shiny!", 0, "he stops to stare at a shiny coin. Ooooh! Nothing happens."]] }
  });
  FOES.sledgrab.onWin = crewCatchWin("sledgrab");
  FOES.krakatoot.onWin = function (box, say, back, q) { krakWin(box, say, back, q); };

  // ---------- compound words ----------
  // [word, picture, first half, second half]
  var CW = [
    ["snowman", "⛄", "snow", "man"], ["snowflake", "❄️", "snow", "flake"], ["snowball", "⚪", "snow", "ball"], ["sunflower", "🌻", "sun", "flower"], ["rainbow", "🌈", "rain", "bow"],
    ["cupcake", "🧁", "cup", "cake"], ["football", "🏈", "foot", "ball"], ["popcorn", "🍿", "pop", "corn"], ["butterfly", "🦋", "butter", "fly"], ["ladybug", "🐞", "lady", "bug"],
    ["toothbrush", "🪥", "tooth", "brush"], ["raincoat", "🧥", "rain", "coat"], ["sailboat", "⛵", "sail", "boat"], ["mailbox", "📫", "mail", "box"], ["pancake", "🥞", "pan", "cake"],
    ["cowboy", "🤠", "cow", "boy"], ["jellyfish", "🪼", "jelly", "fish"], ["seashell", "🐚", "sea", "shell"], ["snowboard", "🏂", "snow", "board"], ["sunglasses", "🕶️", "sun", "glasses"],
    ["backpack", "🎒", "back", "pack"], ["goldfish", "🐠", "gold", "fish"], ["bathtub", "🛁", "bath", "tub"], ["airplane", "✈️", "air", "plane"], ["hotdog", "🌭", "hot", "dog"],
    ["teapot", "🫖", "tea", "pot"], ["watermelon", "🍉", "water", "melon"], ["sunset", "🌅", "sun", "set"], ["bedroom", "🛏️", "bed", "room"], ["doorbell", "🔔", "door", "bell"],
    ["starfish", "⭐", "star", "fish"], ["pinecone", "🌲", "pine", "cone"], ["skateboard", "🛹", "skate", "board"]
  ];
  window.__CW = CW;
  var CW_PIC = CW.filter(function (w) { return ["snowball", "starfish", "pinecone"].indexOf(w[0]) < 0; });
  // real words a "wrong" choice must never make
  var KNOWN = CW.map(function (w) { return w[0]; }).concat(("snowfall snowstorm snowdrift snowplow snowshoe snowcone snowbank sunshine sunlight sunrise sunburn sunfish sunbeam sunroom sunbath sunhat " +
    "raindrop rainfall rainstorm raincloud cupboard footprint footstep footstool footman backyard backbone backboard backroom backset seaweed seahorse seaside seafood seaman seabed seabird seaboard " +
    "starlight starman starboard goldfinch goldmine hotcake hotbed hotpot hotshot hotel hothouse popcorn popgun mailman mailbag mailboat cowgirl cowbell cowhand cowman bathrobe bathroom airport airline airbag airman airboat airbed " +
    "doghouse dogfish dogsled teacup teaspoon teabag teaset waterfall watermelon waterbed waterman bedtime bedbug bedpan bedset doorway doormat doorknob doorman pineapple buttercup butterball jellybean jellyroll " +
    "sailfish boathouse fishbowl catfish toothpaste toothpick handbag basketball baseball eyeball meatball moonlight flashlight lighthouse fireman firefly fireplace mushroom playroom upset inset sandbox toolbox lunchbox " +
    "shellfish swordfish panfish pancakes ladyfish skatepark manhole snowmen sunset airball popfly hotbox seabed sunbed").split(" "));
  function isCW(w) { return KNOWN.indexOf(w) >= 0; }
  var CW_SECONDS = [], CW_FIRSTS = [];
  CW.forEach(function (w) { if (CW_SECONDS.indexOf(w[3]) < 0) CW_SECONDS.push(w[3]); if (CW_FIRSTS.indexOf(w[2]) < 0) CW_FIRSTS.push(w[2]); });
  function cwBad(first, n, not) { return shuffle(CW_SECONDS.filter(function (c) { return (!not || not.indexOf(c) < 0) && !isCW(first + c); })).slice(0, n); }
  function cwBadFirst(second, n, not) { return shuffle(CW_FIRSTS.filter(function (c) { return (!not || not.indexOf(c) < 0) && !isCW(c + second); })).slice(0, n); }
  function cwPick(pool, n) {
    var recent = S.recentCW || [], out = shuffle(pool.filter(function (w) { return recent.indexOf(w[0]) < 0; }));
    if (out.length < n) out = out.concat(shuffle(pool.filter(function (w) { return out.indexOf(w) < 0; })));
    out = out.slice(0, n); S.recentCW = recent.concat(out.map(function (w) { return w[0]; })).slice(-18); save(); return out;
  }
  // picture math: [first, pic, second, pic, word, pic]
  var CW_MATH = [["sun", "☀️", "flower", "🌸", "sunflower", "🌻"], ["rain", "🌧️", "bow", "🎀", "rainbow", "🌈"], ["cup", "🥤", "cake", "🎂", "cupcake", "🧁"], ["foot", "🦶", "ball", "⚽", "football", "🏈"],
    ["snow", "❄️", "man", "👨", "snowman", "⛄"], ["pan", "🍳", "cake", "🎂", "pancake", "🥞"], ["tooth", "🦷", "brush", "🖌️", "toothbrush", "🪥"], ["rain", "🌧️", "coat", "🧥", "raincoat", "🧥"],
    ["mail", "✉️", "box", "📦", "mailbox", "📫"], ["cow", "🐄", "boy", "👦", "cowboy", "🤠"], ["sea", "🌊", "shell", "🐚", "seashell", "🐚"], ["sun", "☀️", "glasses", "👓", "sunglasses", "🕶️"],
    ["gold", "🥇", "fish", "🐟", "goldfish", "🐠"], ["hot", "🔥", "dog", "🐶", "hotdog", "🌭"], ["tea", "🍵", "pot", "🍲", "teapot", "🫖"], ["star", "⭐", "fish", "🐟", "starfish", "⭐"],
    ["butter", "🧈", "fly", "🪰", "butterfly", "🦋"], ["water", "💧", "melon", "🍈", "watermelon", "🍉"], ["door", "🚪", "bell", "🔔", "doorbell", "🔔"], ["sail", "⛵", "boat", "🚤", "sailboat", "⛵"], ["air", "💨", "plane", "✈️", "airplane", "✈️"]];
  // words with only one place to split (no "seas + hell" or "sung + lasses")
  var CW_CHOP = CW_PIC.filter(function (w) { return ["seashell", "sunglasses"].indexOf(w[0]) < 0; });
  var WINTER_VOCAB = [
    ["blizzard", "a big snowstorm with lots of wind"], ["frosty", "very cold and covered in ice"], ["shiver", "shake because you are cold"], ["cozy", "warm and comfy"],
    ["slippery", "so smooth you might slide and fall"], ["icicle", "a pointy stick of ice that hangs down"], ["mitten", "a warm glove with one spot for all your fingers"], ["hibernate", "sleep all winter long"],
    ["frozen", "turned hard and icy"], ["sled", "a ride that slides down snowy hills"], ["melt", "turn from ice into water"], ["snowflake", "one tiny piece of falling snow"],
    ["chilly", "a little bit cold"], ["igloo", "a house made of snow blocks"], ["cocoa", "a warm chocolate drink"], ["avalanche", "a huge pile of snow sliding down a mountain"]
  ];
  VOCAB_CLASH.push(["frosty", "frozen"], ["frosty", "chilly"], ["shiver", "chilly"], ["blizzard", "snowflake"], ["melt", "frozen"], ["icicle", "frozen"], ["cozy", "cocoa"], ["avalanche", "blizzard"], ["sled", "slippery"]);
  WM_HOSTS.puffles = { title: "Auntie Puffles' Word Match", list: function () { return WINTER_VOCAB; }, intro: "Auntie Puffles stirs her cocoa: \"Oh, dearie! Jumble chopped up my winter words and now nothing makes sense. Put each meaning next to its word, then tap Check.\"", say: "Oh, dearie! Jumble chopped up my winter words and now nothing makes sense. Put each meaning next to its word, then tap Check.", end: "Auntie Puffles says: \"Wonderful! That deserves a cup of cocoa. With seven marshmallows!\"", back: "i_village", backLabel: "Back to the village", key: "vocabFrost", card: "puffles" };
  FISH_MODES.cw = {
    target: function () { var f0 = pick(["snow", "sun", "rain", "jelly", "gold", "back", "cup", "foot", "hot", "sea", "star", "mail", "pan", "tea", "door"]); return { first: f0, word: f0, pic: "🧩" }; },
    small: function () { return "Catch a fish that finishes"; },
    big: function (t) { return t.first + " ___"; },
    say: function (t) { return "Catch a fish that finishes " + t.first + ". " + t.first + ", plus what, makes one big word?"; },
    pickMsg: function (t) { return "Tap a fish whose word goes after " + t.first + " to make one big real word."; },
    words: function (t) {
      var good = shuffle(CW.filter(function (w) { return w[2] === t.first; }).map(function (w) { return w[3]; })).slice(0, 1 + (Math.random() < .4 ? 1 : 0));
      var bad = cwBad(t.first, 4 - good.length, good);
      return shuffle(good.map(function (w) { return [w, true]; }).concat(bad.map(function (w) { return [w, false]; })));
    },
    wrong: function (t, w) { return "\"" + t.first + w + "\" isn't a real word. The fish swims away."; },
    right: function (t, w) { return t.first + " + " + w + " = " + t.first + w + "!"; }
  };

  // ---------- the icebreaker: ice wall, Nutmeg's story, Kraken's Deep ----------
  // the ice-cutting blade, drawn on the front of the boat (boat units: 705 x 748)
  function bladeArt() {
    return '<g class="blade"><defs><linearGradient id="bladeG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#eef3f7"/><stop offset=".5" stop-color="#9fb1bf"/><stop offset="1" stop-color="#5d6f7d"/></linearGradient></defs>' +
      '<path d="M540 526 L704 596 L552 672 Q532 600 540 526 Z" fill="url(#bladeG)" stroke="#3d4a55" stroke-width="7" stroke-linejoin="round"/>' +
      '<path d="M558 552 L676 598" stroke="#fff" stroke-width="7" opacity=".7" stroke-linecap="round"/>' +
      '<circle cx="560" cy="576" r="7" fill="#c9a24a" stroke="#6e4c18" stroke-width="3"/><circle cx="562" cy="632" r="7" fill="#c9a24a" stroke="#6e4c18" stroke-width="3"/><circle cx="606" cy="602" r="6" fill="#c9a24a" stroke="#6e4c18" stroke-width="3"/>' +
      '<circle cx="584" cy="646" r="5" fill="#d8d0b8" stroke="#8a7e60" stroke-width="2"/><circle cx="598" cy="652" r="4" fill="#d8d0b8" stroke="#8a7e60" stroke-width="2"/></g>';
  }
  function iceWall() {
    var fr = F(); fr.wall = true; save();
    screen(); topbar("The Ice Wall", seaMap, "Map");
    var sc = el("div", "scene", '<svg viewBox="0 0 400 225" role="img" aria-label="A giant wall of ice blocks the way to Frostcap Isle"><image href="' + IMG.ice_wall + '" x="0" y="0" width="400" height="225" preserveAspectRatio="xMidYMid slice"/>' +
      '<g transform="translate(30,128) scale(.12)"><g class="bob">' + boatArt({ anchored: false, pup: true }) + '</g></g><rect x="0" y="206" width="400" height="20" fill="#0d3d5e" opacity=".35"/></svg>');
    app.appendChild(sc);
    var t = fr.kbeat ? "" : fr.story ? "The ice is still too thick! Win the ice-cutting blade from Krakatoot in Kraken's Deep. It's on your sea map!" : "Brrr! A giant wall of ice! The ice is too thick. Your boat can't get through! Who knows lots of secrets? Maybe Nutmeg in Fernwood can help.";
    app.appendChild(storyBox(t, "narr")); speak(t, "narr"); tone([300, 240, 200], 0.15);
    var r = el("div", "big-buttons");
    if (!fr.story) r.appendChild(bigBtn("🐿️", "Sail to Nutmeg in Fernwood", function () { CUR = "f_village"; VISIT = {}; island(); }));
    else r.appendChild(bigBtn("🌀", "Sail to Kraken's Deep", function () { arrive("kraken"); }));
    r.appendChild(bigBtn("🗺️", "Back to the sea map", seaMap));
    app.appendChild(r);
  }
  function bigBtn(ic, label, fn) { var b = el("button", "bigb", '<span class="ic">' + ic + '</span>'); b.type = "button"; b.appendChild(txt("span", "", label)); b.addEventListener("click", function () { tone([600], 0.05); fn(); }); return b; }
  function pagesTalk(title, pages, done) {
    var i = 0, ov = overlay(); ov.box.classList.add("wide");
    function page() {
      ov.box.innerHTML = ""; ov.box.appendChild(txt("h2", "", typeof title === "function" ? title(i) : title));
      var h = el("div"); ov.box.appendChild(h); charSay(h, pages[i][0], pages[i][1], pages[i][2], pages[i][3] || "narr");
      var r = el("div", "row");
      r.appendChild(btn(i < pages.length - 1 ? "Next" : (pages[i][4] || "OK!"), "", function () { i++; if (i < pages.length) return page(); ov.close(); if (done) done(); }));
      ov.box.appendChild(r);
    }
    page();
  }
  function nutmegKraken(after) {
    pagesTalk("Nutmeg knows a secret", [
      ["nutmeg", "Nutmeg", "A wall of ice in front of Frostcap? Oh my acorns! Only one thing can cut through ice that thick: an ice-cutting blade."],
      ["nutmeg", "Nutmeg", "Long ago, a big ship had one. But it sank in a giant whirlpool called Kraken's Deep. That's where Krakatoot lives!"],
      ["nutmeg", "Nutmeg", "Krakatoot is a deep-sea monster with eight long tentacles. He LOVES shiny metal. Spoons, coins, keys... he grabs anything that shines!"],
      ["nutmeg", "Nutmeg", "Take this Shiny Lure. Toss it in the whirlpool and he'll come up. But get ready, he's BIG! Scarves, bandanas and snacks from my shop make your Elamon stronger."],
      ["nutmeg", "Nutmeg", "One more secret: Spark and Plant Elamons are extra strong against sea monsters. And when he grabs you, think hard about the words!", "narr", "Thanks, Nutmeg!"]
    ], function () {
      var fr = F(); fr.story = true; fr.lure = true; save(); tada();
      bigOverlay("You got the Shiny Lure!", null, "✨🎣 Kraken's Deep is on your sea map now. Nutmeg also has a new Sparkle Spoon in her shop...", "OK!", after);
    });
  }
  function krakIntro() {
    pagesTalk("Krakatoot!", [
      ["krak_angry", "Krakatoot", "WHO is splashing in MY whirlpool? Ooooh... a shiny lure! MINE! And everything shiny on your boat is MINE too!", "rumble"],
      ["krak_angry", "Krakatoot", "You want my ice blade? HA! You'll have to beat me first. I have EIGHT tentacles, little Card Keeper!", "rumble", "⚔️ Battle!"]
    ], function () {
      if (!F().krakRules) {
        F().krakRules = true; save();
        bigOverlay("Boss battle!", "krak_angry", "Krakatoot is a BOSS. Every third turn his tentacle grabs your Elamon. Make a real word to wiggle free! If he wins, you get stronger for the next try.", "I'm ready!", function () { battle("krakatoot", function () { area("k_deep"); }); });
      } else battle("krakatoot", function () { area("k_deep"); });
    });
  }
  function krakWin(box, say, back, q) {
    var fr = F(); q(".imFoe").src = IMG.krak_beaten; fr.kbeat = true; fr.kTries = 0; addShells(40); save();
    say("Krakatoot's tentacles are tied in a big knot! He's dizzy... and he looks sad. +40 seashells!"); speak("Krakatoot's tentacles are tied in a big knot! He looks dizzy, and a little sad.", "narr");
    var r = el("div", "row"); r.appendChild(btn("🐙 Talk to Krakatoot", "", krakFriend)); box.appendChild(r);
  }
  function krakFriend() {
    pagesTalk(function (i) { return i < 3 ? "Krakatoot" : "Who's that?"; }, [
      ["krak_beaten", "Krakatoot", "Ow... my tentacles are all knotted up. Sniff. I'm sorry I was grumpy, little Card Keeper.", "rumble"],
      ["krak_beaten", "Krakatoot", "Nobody ever visits me. Sailors see me and sail away! I just like shiny things. They keep me company down in the deep.", "rumble"],
      ["krak_happy", "Krakatoot", "You were brave AND kind. Will you be my friend? Here, this old blade is for you. It can cut through ice!", "rumble"],
      ["krakit", "Krakit", "Hi hi HI! I'm Krakit, Krakatoot's baby! Can I come on your boat? I'm SUPER good at finding shiny things!", "pup", "Yes! Come aboard!"]
    ], function () { giveCards([{ id: "krakatoot", shiny: false }, { id: "krakit", shiny: false }], krakWeld); });
  }
  function boatPic(label) { return '<svg viewBox="0 0 400 260" role="img" aria-label="' + label + '"><g transform="translate(70,6) scale(.34)">' + boatArt({ anchored: false, pup: true }) + '</g></svg>'; }
  function krakWeld() {
    var w = lineCard("lava"), fr = F(); fr.breaker = true; save();
    var ov = overlay(); ov.box.appendChild(txt("h2", "", "Your boat is an ICEBREAKER!"));
    var sv = el("div", "subpic"); sv.innerHTML = boatPic("Elex's boat with a shiny ice-cutting blade on the front"); ov.box.appendChild(sv);
    var t = (w ? CARDS[w].name + " heats up the old bolts and welds the ice-cutting blade onto the front of your boat. Sizzle! " : "Krakatoot uses his strong tentacles to bolt the ice-cutting blade onto the front of your boat. Clank! ") + "Now you can break through the ice to Frostcap Isle!";
    ov.box.appendChild(txt("p", "", t)); speak(t, "narr"); tada();
    var r = el("div", "row");
    r.appendChild(btn("🧊 Break through the ice!", "", function () { ov.close(); iceBreak(); }));
    r.appendChild(btn("Maybe later", "quiet", function () { ov.close(); area("k_deep"); }));
    ov.box.appendChild(r);
  }
  function iceBreak() {
    screen(); topbar("Full speed ahead!", seaMap, "Map");
    var cracks = '<g class="icecracks" stroke="#ffffff" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0"><path d="M200 150 L180 120 L190 95 L172 70"/><path d="M200 150 L226 124 L218 98 L240 76"/><path d="M200 150 L150 140 L120 150 L90 132"/><path d="M200 150 L252 144 L286 154 L320 136"/><path d="M200 150 L198 110"/></g>';
    var sc = el("div", "scene", '<svg viewBox="0 0 400 225" role="img" aria-label="The icebreaker smashes through the ice wall"><image class="wallimg" href="' + IMG.ice_wall + '" x="0" y="0" width="400" height="225" preserveAspectRatio="xMidYMid slice"/>' + cracks +
      '<rect class="iceflash" width="400" height="225" fill="#fff" opacity="0"/><g class="breakboat" transform="translate(20,128) scale(.12)"><g class="bob">' + boatArt({ anchored: false, pup: true }) + '</g></g></svg>');
    app.appendChild(sc);
    var t = "Full speed ahead! The icebreaker races toward the ice wall...";
    var sb = storyBox(t, "narr"); app.appendChild(sb); speak(t, "narr");
    var svg = sc.querySelector("svg"), b = svg.querySelector(".breakboat"), t0 = null;
    function f(ts) {
      if (!svg.isConnected) return; if (t0 == null) t0 = ts; var k = Math.min(1, (ts - t0) / 2200);
      b.setAttribute("transform", "translate(" + (20 + k * 120) + "," + (128 - k * 22) + ") scale(" + (.12 - k * .03) + ")");
      if (k < 1) requestAnimationFrame(f); else smash();
    }
    requestAnimationFrame(f);
    function smash() {
      tone([140, 100, 70], 0.18); svg.querySelector(".icecracks").setAttribute("opacity", "1");
      setTimeout(function () {
        if (!svg.isConnected) return; tone([1800, 900, 300], 0.06);
        var fl = svg.querySelector(".iceflash"); fl.style.transition = "opacity .25s"; fl.setAttribute("opacity", ".9");
        setTimeout(function () { fl.style.transition = "opacity 1.2s"; fl.setAttribute("opacity", "0"); svg.querySelector(".icecracks").setAttribute("opacity", "0"); svg.querySelector(".wallimg").setAttribute("href", IMG.fc_harbor); b.setAttribute("transform", "translate(110,104) scale(.1)"); }, 260);
        var t2 = "CRUNCH! CRACK! KA-SMASH! The icebreaker smashes right through the ice! Welcome to Frostcap Isle!";
        sb.querySelector("p").textContent = t2; speak(t2, "narr"); F().arrived = true; save();
        var r = el("div", "row"); r.appendChild(btn("Arrive!", "glow", function () { arrive("frost"); })); app.appendChild(r);
      }, 700);
    }
  }

  // ---------- areas ----------
  Object.assign(AREAS, {
    k_deep: { name: "Kraken's Deep", img: "kraken_deep", h: 225, mon: [-60, 0, 1], nav: [], search: [],
      hidden: [{ id: "h_kbell", x: 300, y: 182, r: 12 }, { id: "h_kkey", x: 150, y: 190, r: 10 }, { id: "h_kcomp", x: 318, y: 154, r: 10 }, { id: "h_kship", x: 138, y: 76, r: 14 }, { id: "h_kship2", x: 290, y: 72, r: 14 }] },
    i_harbor: { name: "Frozen Harbor", img: "fc_harbor", h: 225, mon: [198, 110, 26],
      nav: [{ to: "i_village", label: "Snowglobe Village ➜", x: 330, y: 84 }],
      search: [{ id: "ih_ice", x: 40, y: 132, r: 12 }, { id: "ih_rope", x: 186, y: 147, r: 10 }],
      hidden: [{ id: "h_ihlamp", x: 252, y: 104, r: 9 }, { id: "h_ihcrate", x: 234, y: 116, r: 10 }, { id: "h_ihberg", x: 350, y: 162, r: 14 }, { id: "h_ihtown", x: 236, y: 60, r: 12 }] },
    i_village: { name: "Snowglobe Village", img: "fc_village", h: 225, mon: [150, 168, 26],
      nav: [{ to: "i_harbor", label: "⬅ Frozen Harbor", x: 56, y: 212 }, { to: "i_meadow", label: "Snowman Meadow ➜", x: 340, y: 212 }, { to: "i_lake", label: "Frozen Lake ⬆", x: 196, y: 126 }],
      search: [{ id: "iv_fire", x: 200, y: 160, r: 12 }, { id: "iv_barrel", x: 128, y: 176, r: 10 }],
      hidden: [{ id: "h_ivtower", x: 80, y: 42, r: 10 }, { id: "h_ivchim", x: 35, y: 68, r: 8 }, { id: "h_ivsign", x: 56, y: 170, r: 10 }, { id: "h_ivbench", x: 240, y: 176, r: 10 }] },
    i_meadow: { name: "Snowman Meadow", img: "fc_meadow", h: 225, mon: [96, 166, 28],
      nav: [{ to: "i_village", label: "⬅ Snowglobe Village", x: 62, y: 212 }, { to: "i_sled", label: "Sled Hill ➜", x: 346, y: 212 }],
      search: [{ id: "im_ball", x: 52, y: 162, r: 12 }, { id: "im_ball2", x: 352, y: 190, r: 10 }],
      hidden: [{ id: "h_imtower", x: 117, y: 55, r: 10 }, { id: "h_imbench", x: 322, y: 124, r: 10 }, { id: "h_imsign", x: 297, y: 106, r: 8 }, { id: "h_imsled", x: 258, y: 183, r: 9 }],
      battle: { foe: "flurrby", x: 278, y: 146, label: "Rolling snowball" } },
    i_lake: { name: "Frozen Lake", img: "fc_lake", h: 225, mon: [170, 150, 26],
      nav: [{ to: "i_village", label: "⬅ Snowglobe Village", x: 62, y: 212 }],
      search: [{ id: "il_reeds", x: 40, y: 136, r: 12 }, { id: "il_reeds2", x: 382, y: 136, r: 10 }],
      hidden: [{ id: "h_ildock", x: 255, y: 112, r: 10 }, { id: "h_iltower", x: 117, y: 55, r: 10 }, { id: "h_illamp", x: 320, y: 176, r: 8 }, { id: "h_ilrock", x: 362, y: 132, r: 10 }] },
    i_sled: { name: "Sled Hill", img: "fc_sled", h: 225, mon: [214, 176, 28],
      nav: [{ to: "i_meadow", label: "⬅ Snowman Meadow", x: 60, y: 212 }, { to: "i_cave", label: "Ice Cave ➜", x: 346, y: 212 }, { to: "i_palace", label: "Ice Palace ⬆", x: 252, y: 112 },
        { to: "i_aurora", label: "✨ Aurora Ridge", x: 126, y: 74, need: function () { return !!F().aurora; } }],
      search: [{ id: "is_hay", x: 82, y: 190, r: 12 }, { id: "is_hay2", x: 360, y: 190, r: 12 }],
      hidden: [{ id: "h_iswatch", x: 126, y: 40, r: 12 }, { id: "h_issled", x: 58, y: 45, r: 10 }, { id: "h_isrock", x: 186, y: 140, r: 10 }, { id: "h_istree", x: 350, y: 90, r: 12 }],
      battle: { foe: "sledgrab", x: 300, y: 162, label: "Swishing sled" } },
    i_cave: { name: "Ice Cave", img: "fc_cave", h: 225, mon: [246, 172, 26],
      nav: [{ to: "i_sled", label: "⬅ Sled Hill", x: 60, y: 212 }],
      search: [{ id: "ic_pool", x: 300, y: 195, r: 12 }, { id: "ic_snow", x: 60, y: 192, r: 12 }],
      hidden: [{ id: "h_iccrys", x: 40, y: 165, r: 12 }, { id: "h_icicle", x: 310, y: 60, r: 12 }, { id: "h_icstal", x: 330, y: 128, r: 10 }, { id: "h_icpool", x: 232, y: 160, r: 10 }] },
    i_aurora: { name: "Aurora Ridge", img: "fc_aurora", h: 225, mon: [196, 176, 28], lock: function () { return F().aurora ? null : "Deep snow. Hmm..."; },
      nav: [{ to: "i_sled", label: "⬅ Sled Hill", x: 60, y: 212 }],
      search: [{ id: "ia_snow", x: 90, y: 190, r: 12 }],
      hidden: [{ id: "h_iamoon", x: 241, y: 34, r: 8 }, { id: "h_ialamp", x: 162, y: 50, r: 8 }, { id: "h_iarock", x: 360, y: 192, r: 12 }] },
    i_palace: { name: "Jumble's Ice Palace", img: "fc_palace", h: 225, mon: [100, 186, 26],
      nav: [{ to: "i_sled", label: "⬅ Sled Hill", x: 60, y: 212 }],
      search: [{ id: "ip_snow", x: 330, y: 196, r: 12 }],
      hidden: [{ id: "h_ipbridge", x: 305, y: 186, r: 10 }, { id: "h_ipbench", x: 356, y: 188, r: 8 }, { id: "h_iparch", x: 254, y: 160, r: 10 }, { id: "h_ipsign", x: 118, y: 182, r: 8 }] }
  });
  STATIONS.push(
    { id: "i_sign", isle: "frost", name: "Snowdrift Sign", area: "i_harbor", x: 297, y: 128, ic: "🪧", play: frostSign },
    { id: "i_snowman", isle: "frost", name: "Build-a-Snowman", area: "i_meadow", x: 172, y: 186, ic: "⛄", play: frostSnowman },
    { id: "i_math", isle: "frost", name: "Picture Math", area: "i_lake", x: 100, y: 172, ic: "➕", play: frostMath },
    { id: "i_sled", isle: "frost", name: "Sled Chop", area: "i_sled", x: 150, y: 150, ic: "🛷", play: frostSled },
    { id: "i_cave", isle: "frost", name: "Frozen Friend", area: "i_cave", x: 132, y: 168, ic: "🧊", play: frostCave },
    { id: "i_boss", isle: "frost", name: "Mix-Up Showdown", area: "i_palace", x: 200, y: 178, ic: "🎩", play: frostBoss, lock: function () { return !stationsDone(FROST_FIVE); }, lockMsg: "Jumble's door is frozen shut. Fix the other five spots on Frostcap first!" }
  );
  function frostDraw(id) {
    var s = "", fr = F();
    if (id === "k_deep") {
      s += '<g transform="translate(4,120) scale(.13)"><g class="bob">' + boatArt({ anchored: true, pup: true }) + '</g></g>';
      if (!fr.kbeat) s += '<g data-act="lure" class="tap"><circle cx="210" cy="158" r="22" fill="#7ff3ff" opacity=".22" class="glow"/><circle cx="210" cy="158" r="30" fill="transparent"/></g>';
      else s += '<g data-act="krak" class="tap"><image class="bob" href="' + IMG.krak_happy + '" x="166" y="66" width="86" height="106"/><rect x="166" y="66" width="86" height="106" fill="transparent"/></g>';
    }
    if (id === "i_harbor") s += '<g transform="translate(112,98) scale(.1)"><g class="bob">' + boatArt({ anchored: true }) + '</g></g>';
    if (id === "i_village") {
      s += '<g data-act="puffles" class="tap"><image href="' + IMG.puffles + '" x="238" y="104" width="26" height="44"/><circle cx="262" cy="106" r="7" fill="#fff" stroke="#b8763a" stroke-width="1.4"/><text x="262" y="109.5" text-anchor="middle" font-family="Fredoka, sans-serif" font-weight="700" font-size="9" fill="#6b4020">?</text><rect x="232" y="100" width="38" height="52" fill="transparent"/></g>';
      if (!S.cards.snowgrab) s += '<g data-act="snowgrab" class="tap"><image class="bob" href="' + IMG.grab_snow + '" x="300" y="138" width="20" height="22"/><rect x="294" y="134" width="32" height="30" fill="transparent"/></g>';
    }
    if (id === "i_meadow" && stationDone("i_snowman")) s += '<g class="snowhead"><circle cx="205" cy="109" r="15" fill="#fbfdff" stroke="#c9d6e3" stroke-width="1.2"/><circle cx="200" cy="106" r="1.8" fill="#222"/><circle cx="210" cy="106" r="1.8" fill="#222"/><path d="M205 110 l12 3 l-12 2 z" fill="#f08a24"/><path d="M199 115 q6 4 12 0" stroke="#222" stroke-width="1.2" fill="none"/><path d="M193 96 l3 -14 h18 l3 14 z" fill="#9a6a3a" stroke="#5e3a1f" stroke-width="1.2"/><rect x="192" y="94" width="26" height="4" rx="1" fill="#7a7a80"/></g>';
    if (id === "i_lake") s += fishSpot(246, 182);
    if (id === "i_cave" && !S.cards.pebblet) s += '<g data-act="pebice" class="tap"><image class="shiver" href="' + IMG.pebblet + '" x="118" y="98" width="34" height="36" opacity=".8"/><ellipse cx="135" cy="116" rx="22" ry="24" fill="#bfeaff" opacity=".35"/><rect x="108" y="90" width="54" height="56" fill="transparent"/></g>';
    if (id === "i_palace" && !stationDone("i_boss")) s += '<image href="' + IMG.j_w_cheer + '" x="178" y="84" width="40" height="46" opacity="' + (stationsDone(FROST_FIVE) ? 1 : .75) + '"/>';
    if (id === "i_aurora") s += '<g data-act="lights" class="tap"><circle cx="290" cy="60" r="26" fill="#9fffc8" opacity=".15" class="glow"/><rect x="250" y="20" width="90" height="80" fill="transparent"/></g>';
    return s;
  }
  function frostHint(id) {
    var fr = F();
    return {
      k_deep: fr.kbeat ? "Krakatoot waves all eight tentacles at you. He's your friend now! Look for shiny treasure with your magnifying glass." : "The whirlpool swirls with shiny treasure... Toss the Shiny Lure to call Krakatoot!",
      i_harbor: stationDone("i_sign") ? "Follow the path up to Snowglobe Village!" : "Brrr! Snow covered half of every word on the sign. Tap 1 to fix it!",
      i_village: "Auntie Puffles makes cocoa and loves winter words. Tap her!" + (S.cards.snowgrab ? "" : " Is something orange hiding by the cabins?"),
      i_meadow: stationDone("i_snowman") ? "What a great snowman! Something fluffy is rolling around the snowballs..." : "The snowman has no head! Stack the word snowballs to finish him.",
      i_lake: "A frozen lake! Try Picture Math, or go ice fishing at the hole.",
      i_sled: fr.aurora ? "Whee! The secret path to Aurora Ridge is up by the watchtower." : "Whee! Chop the long words on the sled track. Hmm, that old watchtower looks interesting...",
      i_cave: S.cards.pebblet ? "The Ice Cave sparkles. Pebblet is free!" : "Someone is frozen inside the giant ice block! Tap them!",
      i_aurora: S.cards.terraquake ? "The northern lights dance across the sky for Terraquake." : S.cards.craggle ? "The northern lights! Craggle's crystals are glowing. Tap the lights!" : "The northern lights shimmer. Come back after you beat Jumble!",
      i_palace: stationDone("i_boss") ? "The Ice Palace is quiet. Jumble slid away to his tower!" : stationsDone(FROST_FIVE) ? "Jumble is here! Tap 6 when you're ready." : "Jumble is waiting in his Ice Palace. Fix the other five spots first!"
    }[id];
  }
  function frostButtons(id) {
    var b = [], fr = F();
    if (id === "k_deep") b.push(fr.kbeat ? ["🐙", "Say hi to Krakatoot", "krak"] : ["✨", "Toss the Shiny Lure", "lure"]);
    if (id === "i_village") b.push(["🐧", "Auntie Puffles' Word Match", "puffles"]);
    if (id === "i_lake") b.push(["🎣", "Ice fishing", "fish"]);
    if (id === "i_aurora") b.push(["✨", "Northern Lights", "lights"]);
    return b;
  }
  function frostAct(a, id, say) {
    if (a === "lure") { tone([900, 1200, 600], 0.08); krakIntro(); return true; }
    if (a === "krak") { tone([200, 300], 0.1); say("Krakatoot: \"" + pick(["Ahoy, little friend! Look, I found another spoon!", "Is Krakit being good on your boat?", "Come back soon! I'm saving the shiniest coins for you!", "Did you know I can juggle eight things at once?"]) + "\"", "rumble"); return true; }
    if (a === "puffles") { tone([300, 200], 0.08); wordMatch("puffles"); return true; }
    if (a === "snowgrab") { tone([900, 600, 1200], 0.08); say("A Grabbager in a puffy snowsuit! He's so puffy he can't run. \"Oof!\" He drops his card!"); addShells(5); setTimeout(function () { giveCards([{ id: "snowgrab", shiny: false }], island); }, 600); return true; }
    if (a === "pebice") { tone([700, 900], 0.06); frostCave(); return true; }
    if (a === "lights") { auroraLights(say); return true; }
    return false;
  }

  // ---------- Frostcap stations ----------
  function frostSign() {
    var words = cwPick(CW_PIC, 5);
    roundsScreen("Snowdrift Sign", words.length, function (head) {
      var t = "Brrr! Jumble's snow covered half of every word on the sign. Look at the picture. Which little word is hiding under the snow?";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var w = words[k], hideFirst = k >= 3, part = hideFirst ? w[2] : w[3];
      var big = hideFirst ? '<span class="gap">❄❄</span>' + w[3] : w[2] + '<span class="gap">❄❄</span>';
      var bad = hideFirst ? cwBadFirst(w[3], 2, [w[2]]) : cwBad(w[2], 2, [w[3]]);
      choicePuzzle(areaEl, { pic: w[1], big: big, prompt: "Which word is hiding under the snow?", say: w[0], choices: shuffle([part].concat(bad)), ans: part,
        rightMsg: (hideFirst ? part + " + " + w[3] : w[2] + " + " + part) + " = " + w[0] + "!", rightSay: w[0] + "!",
        onRight: function (box) { var g = box.querySelector(".gap"); if (g) { g.textContent = part; g.classList.add("fill"); } },
        wrongMsg: function (c) { return "\"" + (hideFirst ? c + w[3] : w[2] + c) + "\" isn't a real word. Look at the picture: " + w[0] + "!"; } }, done);
    }, function (miss) { finishStation("i_sign", miss, null, 15, island); });
  }
  function frostSnowman() {
    var words = cwPick(CW_PIC, 4);
    roundsScreen("Build-a-Snowman", words.length, function (head) {
      var t = "Let's build a snowman! Each snowball has half a word. Pick the top snowball that makes ONE real word with the bottom one.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var w = words[k];
      choicePuzzle(areaEl, { big: '<div class="sman"><div class="sball top"><span class="gap">?</span></div><div class="sball bot">' + w[2] + '</div></div>', prompt: "Which snowball goes on top of " + w[2] + "?", say: w[2] + ", plus what?", who: "narr",
        choices: shuffle([w[3]].concat(cwBad(w[2], 2, [w[3]]))), ans: w[3], small: true, cls: "balls",
        label: function (c) { return '<span class="ballic"></span><span>' + c + '</span>'; },
        rightMsg: w[2] + " + " + w[3] + " = " + w[0] + "! " + w[1], rightSay: w[0] + "!",
        onRight: function (box) { var g = box.querySelector(".gap"); if (g) { g.textContent = w[3]; g.classList.add("fill"); } tone([600, 800], 0.05); },
        wrongMsg: function (c) { return "\"" + w[2] + c + "\"? That's not a real word. Try another snowball!"; } }, done);
    }, function (miss) {
      finishStation("i_snowman", miss, null, 15, function () { bigOverlay("The snowman is finished!", null, "⛄ You stacked every word! Look, the snowman got his head, a bucket hat and a carrot nose!", "Let's see!", function () { area("i_meadow"); }); });
    });
  }
  function frostMath() {
    var list = shuffle(CW_MATH).slice(0, 5);
    roundsScreen("Picture Math", list.length, function (head) {
      var t = "Picture Math! Add the two little words together. Which big word do they make?";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var m = list[k], same = CW.filter(function (w) { return w[0] !== m[4] && (w[2] === m[0] || w[3] === m[2]); }).map(function (w) { return w[0]; });
      var others = shuffle(same).slice(0, 2); while (others.length < 2) { var x = pick(CW)[0]; if (x !== m[4] && others.indexOf(x) < 0) others.push(x); }
      choicePuzzle(areaEl, { big: '<div class="mrow"><span><i>' + m[1] + '</i>' + m[0] + '</span><b>+</b><span><i>' + m[3] + '</i>' + m[2] + '</span><b>=</b><span><i class="q">?</i></span></div>', prompt: "Which word do they make together?", say: m[0] + ", plus " + m[2] + ", makes...", who: "narr",
        choices: shuffle([m[4]].concat(others)), ans: m[4], small: true,
        rightMsg: m[0] + " + " + m[2] + " = " + m[4] + "! " + m[5], rightSay: m[0] + " plus " + m[2] + " makes " + m[4] + "!",
        onRight: function (box) { var q = box.querySelector(".mrow .q"); if (q) { q.textContent = m[5]; q.classList.remove("q"); } },
        wrongMsg: function (c) { return "That says " + c + ". Read every part of the word. Does it have " + m[0] + " AND " + m[2] + "?"; } }, done);
    }, function (miss) { finishStation("i_math", miss, null, 15, island); });
  }
  function sledChop(parent, w, done) {
    var box = el("div", "puzzle chop"), miss = 0; parent.appendChild(box); box.dataset.ans = String(w[2].length);
    var top = el("div", "cptop"); top.appendChild(txt("div", "pic", w[1]));
    var sb = txt("button", "say", "🔊"); sb.type = "button"; sb.setAttribute("aria-label", "Hear the word"); sb.addEventListener("click", function () { speak(w[0], "slow"); }); top.appendChild(sb);
    box.appendChild(top);
    box.appendChild(txt("p", "pmsg", "Tap the spot where the big word splits into two little words!"));
    var row = el("div", "choprow"); box.appendChild(row);
    var msg = txt("p", "pmsg", ""); box.appendChild(msg);
    w[0].split("").forEach(function (ch, i) {
      if (i > 0) {
        var g = el("button", "chopgap"); g.type = "button"; g.setAttribute("aria-label", "Split after " + w[0].slice(0, i)); if (i === w[2].length) g.dataset.ok = "1";
        g.addEventListener("click", function () { tap(i, g); }); row.appendChild(g);
      }
      row.appendChild(txt("span", "chopl", ch));
    });
    function tap(i, g) {
      if (box.dataset.done || g.disabled) return;
      if (i === w[2].length) {
        box.dataset.done = 1; g.classList.add("ok"); row.classList.add("split"); ding(); tone([1200, 600], 0.05);
        var t = w[2] + " + " + w[3] + " = " + w[0] + "!"; msg.textContent = t; speak(w[2] + "... " + w[3] + ". " + w[0] + "!", "narr");
        setTimeout(function () { box.remove(); done(miss); }, 1600);
      } else {
        miss++; buzz(); g.classList.add("no"); g.disabled = true;
        var t2 = "\"" + w[0].slice(0, i) + "\" and \"" + w[0].slice(i) + "\"? Those aren't both real words. Say it slowly: " + w[0] + ".";
        msg.textContent = t2; speak(t2, "narr");
      }
    }
    setTimeout(function () { speak(w[0], "slow"); }, 250);
  }
  function frostSled() {
    var words = cwPick(CW_CHOP, 5);
    roundsScreen("Sled Chop", words.length, function (head) {
      var t = "Long words are stuck on the sled track! Every big word is made of two little words. Tap the spot between them to chop it and clear the track.";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) { sledChop(areaEl, words[k], done); },
    function (miss) { finishStation("i_sled", miss, null, 15, island); });
  }
  function frostCave() {
    var words = cwPick(CW_PIC.filter(function (w) { return w[0].length <= 9; }), 4), ice;
    roundsScreen("Frozen Friend", words.length, function (head) {
      var wrap = el("div", "iceblock"); wrap.innerHTML = '<img src="' + IMG.pebblet_ice + '" alt="Someone frozen in a block of ice"><svg viewBox="0 0 100 120" class="icecr"><g stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round">' +
        '<path class="c1" d="M50 20 L44 38 L52 50 L46 66"/><path class="c2" d="M30 60 L42 66 L38 80 L48 92"/><path class="c3" d="M72 48 L62 60 L70 74 L60 88"/><path class="c4" d="M20 92 L36 98 L50 110 L66 100 L82 104"/></g></svg>';
      head.appendChild(wrap); ice = wrap;
      var t = "Someone is frozen inside the ice! Build a big word from two little words. Every word you build cracks the ice!";
      head.appendChild(storyBox(t, "narr")); speak(t, "narr");
    }, function (k, areaEl, done) {
      var w = words[k]; if (ice) ice.className = "iceblock k" + k;
      if (k > 0) tone([1500, 400], 0.05);
      chunkWord(areaEl, [w[2], w[3]], cwBad(w[2], 1, [w[3]]), { pic: w[1], prompt: "Build the word! (" + (k + 1) + " of " + words.length + ")",
        hint: function (c, need, n) { return n === 0 ? "Say it slowly: " + w[0] + ". Which little word comes first?" : "\"" + w[2] + c + "\" isn't a real word. Look at the picture: " + w[0] + "!"; } }, done);
    }, function (miss) {
      if (ice) ice.className = "iceblock k4";
      tone([1800, 900, 300], 0.06);
      finishStation("i_cave", miss, null, 20, function () {
        if (S.cards.pebblet) return island();
        var ov = overlay(); ov.box.appendChild(txt("h2", "", "CRACK! The ice breaks open!"));
        var im = el("img", "bob"); im.src = IMG.pebblet; im.alt = "Pebblet"; im.style.cssText = "height:160px;display:block;margin:0 auto"; ov.box.appendChild(im);
        var tx = "A little round rock blinks and shakes off the snow. It's Pebblet, your friend from your very first adventure! Pebblet gives you a big rocky hug. \"Elex! I knew you would come!\"";
        ov.box.appendChild(txt("p", "", tx)); speak("It's Pebblet, your friend from your very first adventure! Pebblet remembers you!", "narr"); tada();
        var r = el("div", "row"); r.appendChild(btn("🪨 Welcome back, Pebblet!", "", function () { ov.close(); giveCards([{ id: "pebblet", shiny: miss === 0 }], function () { area("i_cave"); }); })); ov.box.appendChild(r);
      });
    });
  }
  function frostBoss() {
    var glue = cwPick(CW_PIC, 3), seq = [], pairs = [];
    var pool = shuffle(CW_PIC.filter(function (w) { return glue.indexOf(w) < 0; }));
    for (var i = 0; i < pool.length && pairs.length < 3; i++) for (var j = i + 1; j < pool.length && pairs.length < 3; j++) {
      var a = pool[i], b = pool[j];
      if (a.used || b.used || a[2] === b[2] || a[3] === b[3] || isCW(a[2] + b[3]) || isCW(b[2] + a[3])) continue;
      a.used = b.used = true; pairs.push([a, b]);
    }
    pool.forEach(function (w) { delete w.used; });
    for (var k = 0; k < 3; k++) { seq.push(["g", glue[k]]); if (pairs[k]) seq.push(["s", pairs[k]]); }
    var lines = ["Lucky guess! Try THIS one!", "Grr! My ice axe is getting tired!", "You can't fix my BEST mix-up!", "Stop gluing my words back together!", "Okay, okay. This is my LAST one!"];
    roundsScreen("Mix-Up Showdown", seq.length, function (head) {
      jumbleSays(head, "w_cheer", "Brrr-HA HA! I chopped your words in half and glued them back WRONG! Snowfish! Starman! Fix them if you can!", null);
    }, function (k, areaEl, done, head) {
      if (k > 0) { head.innerHTML = ""; jumbleSays(head, "w_cheer", lines[(k - 1) % lines.length], null); var u = head.querySelector(".unj"); if (u) u.click(); }
      var R0 = seq[k];
      if (R0[0] === "g") {
        var w = R0[1], wrong = cwBad(w[2], 1, [w[3]])[0], other = cwBad(w[2], 1, [w[3], wrong])[0];
        choicePuzzle(areaEl, { pic: w[1], big: w[2] + '<span class="glued">' + wrong + '</span>', prompt: "Jumble glued on the wrong half! Which half makes the picture word?", say: w[0], choices: shuffle([w[3], wrong, other]), ans: w[3], small: true,
          rightMsg: "Fixed! " + w[2] + " + " + w[3] + " = " + w[0] + "!", rightSay: w[0] + "!",
          onRight: function (box) { var g = box.querySelector(".glued"); if (g) { g.textContent = w[3]; g.className = "gap fill"; } },
          wrongMsg: function (c) { return c === wrong ? "That's Jumble's silly half! \"" + w[2] + wrong + "\" isn't a real word." : "\"" + w[2] + c + "\" isn't a real word either. Look at the picture!"; } }, done);
      } else {
        var A = R0[1][0], B = R0[1][1], s1 = A[2] + B[3], s2 = B[2] + A[3];
        choicePuzzle(areaEl, { pic: A[1], big: '<span class="glued">' + s1 + '</span> <span class="glued">' + s2 + '</span>', prompt: "Jumble swapped the ends of two words! Which real word is the picture?", say: "Which word is the picture?", who: "narr", choices: shuffle([A[0], s1, s2]), ans: A[0], small: true,
          rightMsg: "Yes! " + A[0] + "! (And the other one is " + B[0] + ".)", rightSay: A[0] + "! And the other one is " + B[0] + "!",
          wrongMsg: function () { return "That's one of Jumble's silly words! Find the word that matches the picture."; } }, done);
      }
    }, function (miss, head, areaEl) {
      head.innerHTML = ""; jumbleSays(head, "w_beaten", "Brrr! You fixed every word! My nose is cold and my palace is melting. I'm going home to my tower!", null);
      var u = head.querySelector(".unj"); if (u) u.click(); fallLetters(head.querySelector("img"));
      setTimeout(function () {
        F().i_boss = { done: true, perfect: miss === 0 }; S.frostDone = true; addShells(40 + (miss === 0 ? 10 : 0)); save();
        var r = el("div", "row"); r.appendChild(btn("Yay!", "", function () {
          giveCards([{ id: "wjumble", shiny: miss === 0 }], function () {
            var then = function () { bigOverlay("Frostcap Isle is fixed!", "puffles", "Jumble slides away on his ice axe. Every word is fixed and the sun comes out over Frostcap! Auntie Puffles says the northern lights will be extra bright tonight. Have you looked closely at the watchtower on Sled Hill?", "Hooray!", function () { area("i_palace"); }, ""); };
            if (S.cards.pebblet && !S.cards.craggle) evolveTo("pebblet", "craggle", "Pebblet is SO proud of you, its little stones start to glow orange!", then); else then();
          });
        })); areaEl.appendChild(r);
      }, 400);
    });
  }
  var LIGHT_SENTS = [["The snowman has a red scarf.", "⛄"], ["I see a rainbow after the rain.", "🌈"], ["A butterfly sat on a sunflower.", "🦋"], ["We ate popcorn and cupcakes.", "🍿"], ["Put your raincoat in your backpack.", "🎒"], ["The goldfish swims in a big bowl.", "🐠"]];
  function auroraLights(say) {
    if (S.cards.terraquake) { tone([700, 1000, 1400], 0.1); return say("The northern lights swirl green and purple. Terraquake hums a happy, rumbly song."); }
    if (!S.cards.craggle) { tone([400, 300], 0.1); return say(S.cards.pebblet ? "The lights shimmer... but nothing happens. Come back after you beat Jumble!" : "The lights shimmer... Is someone frozen in the Ice Cave? Come back with a rock friend!"); }
    sentenceRounds("Northern Lights", island, { text: "Craggle's crystals glow in the northern lights! Each light holds a mixed-up sentence. Fix them to make the sky dance." },
      freshSent(LIGHT_SENTS, 3), { prompt: function (k) { return "Light " + (k + 1) + " of 3"; } }, function (miss) {
        addShells(25); save();
        evolveTo("craggle", "terraquake", "The northern lights swirl around Craggle... green, purple, gold... and a little mountain grows on its back!", function () { area("i_aurora"); });
      });
  }

  // =================== parent test tools ===================
  function finEmber() { S.intro = true; ["emberpup", "flarefox", "sizzlet", "lavaback", "eruptor", "grabbager", "jumble"].forEach(function (k) { S.cards[k] = S.cards[k] || { shiny: false }; }); S.ember = { sign: { done: true }, crates: { done: true }, stones: { done: true }, boss: { done: true } }; S.emberDone = true; }
  function finFern() { finEmber(); S.fern = Object.assign(S.fern || {}, { f_sign: { done: true }, f_mail: { done: true }, f_shrooms: { done: true }, f_bun: { done: true }, f_climb: { done: true }, f_boss: { done: true }, tree: true }); S.fernDone = true; ["mossbun", "fernhorn", "nutmeg"].forEach(function (k) { S.cards[k] = S.cards[k] || {}; }); }
  function finMisty() { finFern(); S.map = true; S.bros = true; var m = M(); m.met = true; m.bp = { e: true, f: true, m1: true, m2: true }; m.dome = m.prop = m.stolen = m.chase = m.beaten = m.built = true; S.subDone = true; S.cards.barnaby = S.cards.barnaby || {}; }
  function finThunder() { finMisty(); S.thunder = { cave: true }; THUNDER_FIVE.concat(["t_boss"]).forEach(function (k) { S.thunder[k] = { done: true }; }); S.thunderDone = true; ["zappip", "voltwing", "rumble"].forEach(function (c) { S.cards[c] = S.cards[c] || {}; }); }
  function TEST_TOOLS(p, ov) {
    function done() { save(); ov.close(); title(); }
    p.appendChild(btn("Frostcap: ice wall + Nutmeg's story", "quiet small", function () { finThunder(); var f = F(); f.wall = true; f.story = true; f.lure = true; done(); }));
    p.appendChild(btn("Frostcap: Krakatoot beaten (icebreaker)", "quiet small", function () { finThunder(); var f = F(); f.wall = f.story = f.lure = f.kbeat = f.breaker = f.arrived = true; ["krakatoot", "krakit"].forEach(function (c) { S.cards[c] = S.cards[c] || {}; }); done(); }));
    p.appendChild(btn("Finish Frostcap Isle", "quiet small", function () { finThunder(); var f = F(); f.wall = f.story = f.lure = f.kbeat = f.breaker = f.arrived = f.aurora = true; FROST_FIVE.concat(["i_boss"]).forEach(function (k) { f[k] = { done: true }; }); S.frostDone = true; ["krakatoot", "krakit", "pebblet", "craggle", "wjumble", "puffles"].forEach(function (c) { S.cards[c] = S.cards[c] || {}; }); done(); }));
    p.appendChild(btn("Misty: buy the map + meet Barnaby", "quiet small", function () { finFern(); S.map = true; S.bros = true; M().met = true; done(); }));
    p.appendChild(btn("Misty: all sub parts", "quiet small", function () { finFern(); S.bros = true; var m = M(); S.map = true; m.met = true; m.bp = { e: true, f: true, m1: true, m2: true }; m.dome = true; m.prop = true; done(); }));
    p.appendChild(btn("Finish Misty Isle (submarine built)", "quiet small", function () { finMisty(); var m = M(); S.map = true; m.met = true; m.bp = { e: true, f: true, m1: true, m2: true }; m.dome = m.prop = m.stolen = m.chase = m.beaten = m.built = true; S.subDone = true; S.cards.barnaby = S.cards.barnaby || {}; done(); }));
    p.appendChild(btn("Finish Glimmer Reef", "quiet small", function () { finMisty(); S.reef = { lit: true }; REEF_SIX.concat(["r_boss"]).forEach(function (k) { S.reef[k] = { done: true }; }); S.reefDone = true; ["finnip", "chompfin", "bumble"].forEach(function (c) { S.cards[c] = S.cards[c] || {}; }); done(); }));
    p.appendChild(btn("Finish Thunder Cliffs", "quiet small", function () { finMisty(); S.thunder = { cave: true }; THUNDER_FIVE.concat(["t_boss"]).forEach(function (k) { S.thunder[k] = { done: true }; }); S.thunderDone = true; ["zappip", "voltwing", "rumble"].forEach(function (c) { S.cards[c] = S.cards[c] || {}; }); done(); }));
  }

  lset(KEY + "-current", CUR_P);
  title();
  cloudStart();
})();
