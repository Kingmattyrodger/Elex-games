const CACHE = 'cardbooktest-1.1.1';
const FILES = ["./", "index.html", "manifest.json", "icon-180.png", "icon-192.png", "icon-512.png", "img/emberpup.webp?v=e5a5b1a3", "img/flarefox.webp?v=0c9b6af7", "img/blazewolf.webp?v=2e089a3d", "img/grabbager.webp?v=3ea27fa9", "img/jumble.webp?v=75c0993f", "img/j_cheer.webp?v=6f0fc47b", "img/j_wink.webp?v=89d43f50", "img/j_happy.webp?v=b5098b75", "img/j_grumpy.webp?v=270365d8", "img/j_sulk.webp?v=75000be8", "img/sizzlet.webp?v=ad769c7e", "img/lavaback.webp?v=ccc0b082", "img/eruptor.webp?v=f8d97637", "img/boat_sail.webp?v=fe57ac16", "img/boat_anchor.webp?v=87dd4521", "img/cabin.webp?v=16e9c8cf", "img/grab_sneak.webp?v=b630e579", "img/grab_scout.webp?v=b683548d", "img/ember_bg.webp?v=e628e794", "img/grab_lurk.webp?v=434e470e", "img/grab_caught.webp?v=f36f73a4", "img/storm_bg.webp?v=ea505439", "img/bg_jungle.webp?v=e6d4f3e2", "img/bg_falls.webp?v=7ef3924b", "img/bg_rim.webp?v=e4d436d7", "img/bg_cove.webp?v=0c8cc742", "img/narwee.webp?v=c8a7b44c", "img/glintusk.webp?v=5ea57508", "img/tidelance.webp?v=ec619dfd", "img/narwee_net.webp?v=09727ac4", "img/bg_tunnel.webp?v=f8d340ee", "img/fish_guppy.webp?v=e0cba1c3", "img/fish_snapper.webp?v=c8da81cb", "img/fish_puff.webp?v=8c78ecec", "img/fish_stripey.webp?v=76d77faa", "img/fish_minty.webp?v=afc92b88", "img/fish_golden.webp?v=6fb2ee51", "img/fw_landing.webp?v=0dceb0fa", "img/fw_village.webp?v=44d6b1be", "img/fw_glade.webp?v=00bfd20c", "img/fw_pond.webp?v=45e4e289", "img/fw_bramble.webp?v=132e3d3b", "img/fw_climb.webp?v=5d73a21f", "img/fw_top.webp?v=9d5a0048", "img/fw_moonpool.webp?v=6d4fbf0a", "img/mossbun.webp?v=b8d34bb1", "img/fernhorn.webp?v=d143c25e", "img/bloomwing.webp?v=c3b1c055", "img/nutmeg.webp?v=82aade94", "img/sporelet.webp?v=99236982", "img/barnaby.webp?v=38021770", "img/barnaby_eng.webp?v=0a973e14", "img/b_surprised.webp?v=3ef14469", "img/b_run.webp?v=e22b7b3d", "img/b_sulk.webp?v=ac9d8fa8", "img/b_cast.webp?v=9702a716", "img/b_laugh.webp?v=5f0ab369", "img/finnip.webp?v=7cf1311c", "img/chompfin.webp?v=1edff271", "img/megalojaw.webp?v=704424c2", "img/jellop.webp?v=c1b1d01a", "img/turtle.webp?v=4ddc1813", "img/rumble.webp?v=c6d5fde1", "img/r_beaten.webp?v=64c32ac5", "img/r_cheer.webp?v=b6e1bd40", "img/r_wink.webp?v=5793afcb", "img/r_grumpy.webp?v=73ad67ce", "img/zappip.webp?v=577e8b02", "img/voltwing.webp?v=63398dd2", "img/stormfang.webp?v=b5176e63", "img/ram.webp?v=22bcba3e", "img/grab_rain.webp?v=36d242c5", "img/grab_snork.webp?v=aebafd55", "img/grab_run.webp?v=8fcfc10f", "img/mi_beach.webp?v=1469016a", "img/mi_workshop.webp?v=528f3109", "img/mi_lagoon.webp?v=d9854707", "img/mi_shore.webp?v=1c588a5d", "img/gr_gate.webp?v=64928263", "img/gr_garden.webp?v=0ce60ae8", "img/gr_kelp.webp?v=12656951", "img/gr_ship.webp?v=daa19d49", "img/gr_glow.webp?v=8e7f0e08", "img/gr_turtle.webp?v=ceea837b", "img/gr_trench.webp?v=b6575803", "img/gr_lair.webp?v=5d2187f3", "img/tc_echo.webp?v=d50e6120", "img/tc_bridge.webp?v=2b0a313e", "img/tc_peak.webp?v=5bb5ae23", "img/tc_storm.webp?v=a34cdd2e", "img/tc_cave.webp?v=8f978b61", "img/tc_landing.webp?v=20eb67b8", "img/tc_village.webp?v=d4c686a0", "img/tc_drums.webp?v=4d8f3fbc", "img/puffles.webp?v=9abeac5b", "img/pebblet.webp?v=604c1677", "img/pebblet_ice.webp?v=84503337", "img/craggle.webp?v=8bdc66bb", "img/flurrby.webp?v=5bed84b5", "img/grab_sled.webp?v=02c26f03", "img/grab_snow.webp?v=b94c95cf", "img/j_w_cheer.webp?v=0d5a4726", "img/j_w_beaten.webp?v=989a1de6", "img/terraquake.webp?v=fb610252", "img/krak_angry.webp?v=7c74b556", "img/krak_beaten.webp?v=398b8c02", "img/krak_happy.webp?v=e73aa970", "img/krakit.webp?v=15bab641", "img/fc_harbor.webp?v=310da365", "img/fc_village.webp?v=58af4665", "img/fc_meadow.webp?v=5b80bc74", "img/fc_lake.webp?v=723d2e4a", "img/fc_sled.webp?v=873397ae", "img/fc_cave.webp?v=92e414ac", "img/fc_aurora.webp?v=3991222b", "img/fc_palace.webp?v=1e2c6634", "img/ice_wall.webp?v=718d7804", "img/kraken_deep.webp?v=d8313f8d"];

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
