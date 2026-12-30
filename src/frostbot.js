// plays the new content end to end: brothers intro, Secret Map, Misty quest, Glimmer Reef, Thunder Cliffs
const { chromium } = require('playwright');
const PHONE = process.argv[2] === 'phone';
(async () => {
  const vp = PHONE ? { width: 390, height: 844 } : { width: 1024, height: 1300 };
  const b = await chromium.launch(); const p = await b.newPage({ viewport: vp });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  const T = PHONE ? 'p-' : '';
  let n = 0; const shot = name => p.screenshot({ path: '/home/claude/work/shots/frost-' + T + String(++n).padStart(2, '0') + '-' + name + '.png' });
  await p.goto('http://localhost:8791/cardbook/raw.html');

  await p.evaluate(() => {
    const id = 'ptest'; localStorage.clear(); localStorage.setItem('scattered-card-book-v1-players', JSON.stringify([{ id, name: 'Elex' }])); localStorage.setItem('scattered-card-book-v1-current', JSON.stringify(id));
    const cards = {}; ['emberpup', 'flarefox', 'sizzlet', 'lavaback', 'eruptor', 'grabbager', 'scout', 'jumble', 'narwee', 'glintusk', 'tidelance', 'mossbun', 'fernhorn', 'bloomwing', 'nutmeg', 'sporelet', 'zappip', 'voltwing', 'rumble', 'ramsey'].forEach(c => cards[c] = { shiny: false });
    const thunder = { cave: true }; ['t_sign', 't_drums', 't_echo', 't_bridge', 't_sort', 't_boss'].forEach(k => thunder[k] = { done: true });
    localStorage.setItem('scattered-card-book-v1-p-' + id, JSON.stringify({ intro: true, shells: 180, cards, unlocked: {}, emberDone: true, fernDone: true, thunderDone: true, bros: true, map: true, thunder, ember: { sign: { done: true }, crates: { done: true }, stones: { done: true }, boss: { done: true } },
      fern: { f_sign: { done: true }, f_mail: { done: true }, f_shrooms: { done: true }, f_bun: { done: true }, f_climb: { done: true }, f_boss: { done: true }, tree: true, moon: true }, coveOpen: true, tunnelLit: true, areaSeen: {}, glassTip: 1, cabinSeen: true, _t: 1 }));
  });
  await p.reload(); await p.waitForTimeout(500);
  const S = () => p.evaluate(() => JSON.parse(localStorage.getItem('scattered-card-book-v1-p-ptest')));
  const clickSvg = sel => p.evaluate(sel => { const e = document.querySelector(sel); if (!e) throw new Error('no ' + sel); e.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, sel);
  const has = sel => p.evaluate(sel => !!document.querySelector(sel), sel);
  const wait = ms => p.waitForTimeout(ms);
  // solve whatever puzzle is on screen, one step
  async function step() {
    return p.evaluate(() => {
      const q = s => document.querySelector(s), qa = s => [...document.querySelectorAll(s)];
      const vis = e => e && e.offsetParent !== null;
      const u = qa('.unj').find(vis); if (u) { u.click(); return 'unj'; }
      if (window.__LOSE) { const wc = qa('.choice:not([data-ok="1"])').find(e => vis(e) && !e.disabled && !e.closest('[data-done]') && !e.closest('.puzzle').querySelector('.choice.no')); if (wc) { wc.click(); return 'wrong'; } }
      const c = qa('.choice[data-ok="1"]').find(e => vis(e) && !e.disabled && !e.closest('[data-done]')); if (c) { c.click(); return 'choice'; }
      const sc = qa('.stepcard[data-ok="1"]').find(e => vis(e) && !e.disabled); if (sc) { sc.click(); return 'step'; }
      const j = qa('.jellyb[data-ok="1"]').find(e => vis(e) && !e.disabled); if (j) { j.click(); return 'jelly'; }
      const tw = qa('.tw[data-ok="1"]').find(e => vis(e) && !e.closest('[data-step]')); if (tw) { tw.click(); return 'tw'; }
      const ch = qa('.puzzle.chunk[data-ans]').find(e => vis(e) && !e.dataset.done);
      if (ch) { const parts = ch.dataset.ans.split('|'); const placed = ch.querySelectorAll('.sl.ok').length; const t = [...ch.querySelectorAll('.tile:not(.used)')].find(t => t.dataset.c === parts[placed]); if (t) { t.click(); return 'chunk'; } }
      const sn = qa('.sent[data-ans]').find(vis);
      if (sn) { const words = sn.dataset.ans.split(' '); const placed = sn.querySelectorAll('.sslot.full').length; if (placed < words.length) { const t = [...sn.querySelectorAll('.stile:not(.used)')].find(t => t.dataset.w === words[placed]); if (t) { t.click(); return 'sent'; } } return 'sentwait'; }
      const tl = qa('.puzzle[data-ans]').find(e => vis(e) && !e.dataset.done && e.querySelector('.tile'));
      if (tl) { const w = tl.dataset.ans; const placed = [...tl.querySelectorAll('.sl.on')].length; const t = [...tl.querySelectorAll('.tile:not(.used)')].find(t => t.dataset.c === w[placed]); if (t) { t.click(); return 'tile'; } return 'tilewait'; }
      // word match
      const mm = q('.mmgrid');
      if (mm && vis(mm)) {
        const slots = [...mm.querySelectorAll('.mmslot')];
        for (let i = 0; i < slots.length; i++) { const c = slots[i].firstChild; if (+c.dataset.m !== i) { const other = slots.map(s => s.firstChild).find(x => +x.dataset.m === i); const fire = (el) => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 1, clientY: 1 })); el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 1, clientY: 1 })); }; fire(c); fire(other); return 'swap'; } }
        const chk = [...document.querySelectorAll('.mm .btn')].find(b => /Check/.test(b.textContent) && !b.disabled); if (chk) { chk.click(); return 'check'; }
        return 'mmwait';
      }
      const cont = [...document.querySelectorAll('#app .row .btn')].find(b => vis(b) && /^(Open the chest!)$/.test(b.textContent.trim())); if (cont) { cont.click(); return 'cont'; }
      // battle: play a move card
      const cg = qa('.chopgap[data-ok="1"]').find(e => vis(e) && !e.closest('[data-done]')); if (cg) { cg.click(); return 'chop'; }
      const mcs = qa('.hand .mc').filter(e => !e.disabled);
      if (mcs.length && !qa('.puzzle').some(vis)) { const pick = window.__LOSE ? (mcs.find(e => !/atk|special/.test(e.className)) || mcs[0]) : (mcs.find(e => /special/.test(e.className)) || mcs[0]); pick.click(); return 'move'; }
      return null;
    });
  }
  async function solveUntil(cond, max = 400, tag = '') {
    for (let i = 0; i < max; i++) {
      if (await cond()) return true;
      const r = await step();
      await wait(r === null || /wait/.test(r || '') ? 400 : r === 'move' ? 300 : 250);
    }
    await shot('STUCK-' + tag); throw new Error('stuck: ' + tag);
  }
  const ovBtn = async (re) => { const ok = await p.evaluate(re => { const b = [...document.querySelectorAll('.ovbox button')].reverse().find(b => new RegExp(re).test(b.textContent) && b.offsetParent); if (b) { b.click(); return true; } return false; }, re); if (!ok) { await shot('NOBTN'); throw new Error('no ov button ' + re); } await wait(350); };
  const bigb = async (re) => { const ok = await p.evaluate(re => { const b = [...document.querySelectorAll('.bigb, .btn')].find(b => new RegExp(re).test(b.textContent) && b.offsetParent); if (b) { b.click(); return true; } return false; }, re); if (!ok) { await shot('NOBIG'); throw new Error('no button ' + re); } await wait(400); };
  const closeOverlays = async () => { for (let i = 0; i < 8; i++) { const r = await p.evaluate(() => { const b = [...document.querySelectorAll('.ovbox button')].filter(b => b.offsetParent).pop(); if (b) { b.click(); return b.textContent; } return null; }); if (!r) return; await wait(450); } };
  const toMap = async () => { for (let i = 0; i < 5; i++) { if (await p.evaluate(() => [...document.querySelectorAll('.bigb')].some(b => /Sail to an island/.test(b.textContent)))) break; await p.click('.topbar .back'); await wait(350); } await bigb('Sail to an island'); await wait(400); };
  const hint = () => p.evaluate(() => (document.querySelector('p.hint') || {}).textContent);
  const stationDone = async (isle, id) => { const s = await S(); return !!(s[isle] && s[isle][id] && s[isle][id].done); };
  const goArea = async name => { await bigb(name); };
  const doStation = async (name, isle, id) => {
    await bigb(name); await wait(300);
    await solveUntil(async () => (await stationDone(isle, id)) && await has('.ovbox'), 500, id);
    await closeOverlays(); await wait(300);
    console.log('  done', id);
  };

  const battle = async (tag, pickIdx) => {
    for (let i = 0; i < 20 && !(await has('.arena')); i++) { if (await has('.puzzle .bigb')) { await p.click('.puzzle .bigb >> nth=' + (pickIdx || 0)); await wait(400); } else await wait(250); }
    await solveUntil(async () => p.evaluate(() => /Keep exploring|snack|cocoa|Talk to Krakatoot/i.test([...document.querySelectorAll('.btn')].map(b => b.textContent).join(' ')) || !!document.querySelector('.bdark')), 900, tag);
    return await has('.bdark') ? 'lost' : 'won';
  };
  const tapAct = async (act) => { await clickSvg('[data-act="' + act + '"]'); await wait(500); };
  // ---- start: title -> boat -> map
  await p.evaluate(() => { const b = [...document.querySelectorAll('button')].find(b => /Play|Continue|Start/.test(b.textContent)); if (b) b.click(); }); await wait(500);
  await closeOverlays();
  await shot('boat');
  await bigb('Sail to an island'); await shot('map-start');
  await clickSvg('[data-isle="frost"]'); await wait(1400); await shot('icewall');
  await bigb('Sail to Nutmeg'); await wait(400); await shot('fern-village');
  await bigb("Nutmeg's Shop"); await wait(400); await shot('nutmeg-story');
  for (let i = 0; i < 6; i++) { const ok = await p.evaluate(() => { const b = [...document.querySelectorAll('.ovbox button')].filter(b => b.offsetParent && !b.classList.contains('say')).pop(); if (b) { b.click(); return b.textContent; } return null; }); if (!ok) break; await wait(400); if (i === 3) await shot('nutmeg-story-4'); }
  await shot('shop');
  // buy the spoon + scarf
  await p.evaluate(() => { [...document.querySelectorAll('.shopitem')].filter(b => /Sparkle Spoon|Leaf Scarf/.test(b.textContent)).forEach(b => b.click()); }); await wait(300); await shot('shop-bought');
  let s = await S(); console.log('story', s.frost, 'spoon', s.bag && s.bag.spoon, 'scarf', s.acc && s.acc.scarf, 'shells', s.shells);
  await toMap(); await shot('map-kraken');
  await clickSvg('[data-isle="kraken"]'); await wait(1400); await shot('kraken-deep');
  // ---- LOSE once on purpose to check the try-again bonus
  await bigb('Toss the Shiny Lure'); await wait(400); await shot('krak-intro');
  await closeOverlays(); await wait(300); await shot('krak-picker');
  await p.evaluate(() => window.__LOSE = true);
  let r = await battle('krak-lose', 0); console.log('lose run:', r); await shot('krak-lost');
  await p.evaluate(() => window.__LOSE = false);
  s = await S(); console.log('kTries', s.frost.kTries, 'spoon still', s.bag.spoon);
  if (r === 'lost') { await p.click('.bdark .btn >> nth=0'); await wait(500); }
  await shot('krak-retry');
  const plate = await p.evaluate(() => [document.querySelector('.hpMeT') && document.querySelector('.hpMeT').textContent, document.querySelector('.hpFoeT') && document.querySelector('.hpFoeT').textContent, (document.querySelectorAll('p.hint')[0] || {}).textContent]);
  console.log('retry plates', plate);
  // play, and grab screenshots of a grab + angry
  let sawGrab = false;
  for (let i = 0; i < 900; i++) {
    if (await p.evaluate(() => /Talk to Krakatoot/.test(document.body.innerText))) break;
    if (await has('.bdark')) { console.log('lost again, retry'); await p.click('.bdark .btn >> nth=0'); await wait(500); continue; }
    if (!sawGrab && await has('.grabbox')) { sawGrab = true; await wait(300); await shot('krak-grab'); }
    const st = await step(); await wait(st === null ? 300 : 250);
  }
  await shot('krak-won');
  await bigb('Talk to Krakatoot');
  const oneOv = () => p.evaluate(() => { const b = [...document.querySelectorAll('.ovbox button')].filter(b => b.offsetParent && !b.classList.contains('say')).pop(); if (b) { b.click(); return b.textContent; } return null; });
  for (let i = 0; i < 14; i++) { await wait(500); if (await p.evaluate(() => /Break through/.test(document.body.innerText))) break; if (i === 1 || i === 3 || i === 4 || i === 5) await shot('krak-friend-' + i); await oneOv(); }
  await shot('icebreaker');
  await ovBtn('Break through'); await wait(3600); await shot('icebreak');
  await bigb('Arrive'); await wait(500); await shot('harbor');
  s = await S(); console.log('frost', JSON.stringify(s.frost), 'cards', !!s.cards.krakit, !!s.cards.krakatoot);
  // ---- Frostcap stations
  const doSt = async (name, id, shotName) => {
    await bigb(name); await wait(400); await shot(shotName + '-a');
    let mid = false;
    await solveUntil(async () => { if (!mid) { const done = await p.evaluate(() => document.querySelectorAll('.prog i.done').length); if (done >= 2) { mid = true; await shot(shotName + '-b'); } } return (await stationDone('frost', id)) && await has('.ovbox'); }, 500, id);
    await shot(shotName + '-end'); await closeOverlays(); await wait(400); console.log('  done', id);
  };
  await doSt('Snowdrift Sign', 'i_sign', 'sign');
  await bigb('Snowglobe Village'); await shot('village');
  await tapAct('snowgrab'); await wait(900); await closeOverlays();
  await bigb("Auntie Puffles"); await wait(300); await shot('puffles');
  await solveUntil(async () => p.evaluate(() => /Back to the village/.test(document.body.innerText)), 300, 'puffles');
  await bigb('Back to the village'); await wait(400); await closeOverlays();
  await bigb('Frozen Lake'); await shot('lake');
  await doSt('Picture Math', 'i_math', 'math');
  await bigb('Ice fishing'); await wait(600); await shot('icefish'); await p.click('.topbar .back'); await wait(400);
  await bigb('Snowglobe Village'); await bigb('Snowman Meadow'); await shot('meadow');
  await doSt('Build-a-Snowman', 'i_snowman', 'snowman'); await shot('meadow-done');
  await bigb('Rolling snowball'); r = await battle('flurrby', 0); await shot('flurrby-win'); await bigb('Give a sip'); await wait(400); await closeOverlays();
  await bigb('Sled Hill'); await shot('sled');
  await doSt('Sled Chop', 'i_sled', 'chop');
  await bigb('Swishing sled'); r = await battle('sledgrab', 0); await bigb('Keep exploring'); await wait(400); await closeOverlays();
  await clickSvg('[data-hidden="h_iswatch"]'); await wait(2800); await shot('aurora-found');
  await bigb('Ice Cave'); await shot('cave');
  await doSt('Frozen Friend', 'i_cave', 'cave');
  await closeOverlays(); await shot('cave-after');
  await bigb('Sled Hill'); await bigb("Jumble's Ice Palace"); await shot('palace');
  await bigb('Mix-Up Showdown'); await wait(400); await shot('boss-a');
  let bmid = false;
  await solveUntil(async () => { if (!bmid && await has('.glued')) { const n = await p.evaluate(() => document.querySelectorAll('.prog i.done').length); if (n >= 1) { bmid = true; await shot('boss-b'); } } return (await stationDone('frost', 'i_boss')) && await p.evaluate(() => [...document.querySelectorAll('.btn')].some(b => /Yay/.test(b.textContent))); }, 500, 'i_boss');
  await bigb('Yay'); await wait(500);
  const oneOv2 = () => p.evaluate(() => { const b = [...document.querySelectorAll('.ovbox button')].filter(b => b.offsetParent && !b.classList.contains('say')).pop(); if (b) { b.click(); return b.textContent; } return null; });
  for (let i = 0; i < 8; i++) { await wait(3800 * (i === 1 ? 1 : 0) + 600); if (i === 1 || i === 2) await shot('boss-after-' + i); if (!(await oneOv2())) break; }
  await shot('palace-done');
  await bigb('Sled Hill'); await bigb('Aurora Ridge'); await shot('aurora');
  await bigb('Northern Lights'); await wait(400);
  await solveUntil(async () => p.evaluate(() => /evolved into Terraquake/.test(document.body.innerText)), 300, 'lights');
  await shot('terraquake'); await closeOverlays();
  s = await S(); console.log('frostDone', s.frostDone, 'cards', ['pebblet', 'craggle', 'terraquake', 'flurrby', 'puffles', 'sledgrab', 'snowgrab', 'wjumble'].map(c => c + ':' + !!s.cards[c]).join(' '));
  await p.click('.topbar .back'); await wait(400); await bigb('Card Book'); await wait(300);
  await p.evaluate(() => { const b = [...document.querySelectorAll('.pages button')].find(b => /Frostcap/.test(b.textContent)); b.click(); }); await wait(400); await shot('cardbook');
  await p.click('.topbar .back'); await wait(400); await shot('boat-end');
  await bigb('Sail to an island'); await shot('map-end');
  console.log('ERRORS', errs.length ? errs : 'none');
  await b.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
