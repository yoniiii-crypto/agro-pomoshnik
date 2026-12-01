// Спутниковый снимок поля: NDVI по Sentinel-2. Каталог и снимки подменяются: тест сам собирает маленькие
// облачно-оптимизированные GeoTIFF (плитки, deflate, предиктор 2) с известными значениями и проверяет расчёт, маску облаков и экран.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-satellite.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path'), zlib = require('zlib');
const ROOT = path.resolve(__dirname, '..');
// GeoTIFF: size×size пикселей uint16, плитки tile×tile, deflate + предиктор 2, привязка UTM (x0, y0, шаг px)
function tiff(size, tile, px, x0, y0, val) {
  const nt = Math.ceil(size / tile), tiles = [];
  for (let ty = 0; ty < nt; ty++) for (let tx = 0; tx < nt; tx++) { const a = new Uint16Array(tile * tile); for (let r = 0; r < tile; r++) for (let c = 0; c < tile; c++) { const R = ty * tile + r, C = tx * tile + c; a[r * tile + c] = R < size && C < size ? val(R, C) : 0; }
    for (let r = 0; r < tile; r++) for (let c = tile - 1; c > 0; c--) a[r * tile + c] = (a[r * tile + c] - a[r * tile + c - 1]) & 65535;
    tiles.push(zlib.deflateSync(Buffer.from(a.buffer))); }
  const tags = [[256, 3, [size]], [257, 3, [size]], [258, 3, [16]], [259, 3, [8]], [262, 3, [1]], [277, 3, [1]], [317, 3, [2]], [322, 3, [tile]], [323, 3, [tile]], [324, 4, tiles.map(() => 0)], [325, 4, tiles.map((t) => t.length)], [339, 3, [1]], [33550, 12, [px, px, 0]], [33922, 12, [0, 0, 0, x0, y0, 0]]];
  const sz = { 3: 2, 4: 4, 12: 8 }, ifdLen = 2 + tags.length * 12 + 4; let extra = 8 + ifdLen; const ext = [];
  tags.forEach((t) => { const len = sz[t[1]] * t[2].length; if (len > 4) { t.pos = extra; extra += len; } });
  let dataAt = extra; const offs = tiles.map((t) => { const o = dataAt; dataAt += t.length; return o; }); tags[9][2] = offs;
  const b = Buffer.alloc(dataAt); b.write('II', 0); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4); b.writeUInt16LE(tags.length, 8);
  tags.forEach((t, i) => { const e = 10 + i * 12; b.writeUInt16LE(t[0], e); b.writeUInt16LE(t[1], e + 2); b.writeUInt32LE(t[2].length, e + 4);
    const put = (o, v) => t[1] == 3 ? b.writeUInt16LE(v, o) : t[1] == 4 ? b.writeUInt32LE(v, o) : b.writeDoubleLE(v, o);
    if (t.pos != null) { b.writeUInt32LE(t.pos, e + 8); t[2].forEach((v, k) => put(t.pos + k * sz[t[1]], v)); } else t[2].forEach((v, k) => put(e + 8 + k * sz[t[1]], v)); });
  b.writeUInt32LE(0, 10 + tags.length * 12); let o = extra; tiles.forEach((t) => { t.copy(b, o); o += t.length; }); return b;
}
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  const files = {}; let ranges = 0;
  const web = http.createServer((rq, rs) => { const u = new URL(rq.url, 'http://x');
    if (u.pathname.startsWith('/cog/')) { const b = files[u.pathname.slice(5)]; if (!b) { rs.writeHead(404); return rs.end(); } const m = /bytes=(\d+)-(\d+)/.exec(rq.headers.range || ''); if (!m) { rs.writeHead(200); return rs.end(b); } ranges++; const a = +m[1], z = Math.min(+m[2], b.length - 1); rs.writeHead(206, { 'Content-Range': 'bytes ' + a + '-' + z + '/' + b.length }); return rs.end(b.subarray(a, z + 1)); }
    const f = path.join(ROOT, decodeURIComponent(u.pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const BASE = 'http://127.0.0.1:' + web.address().port, APP = BASE + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP); await p.waitForFunction(() => window.BOOTED, null, { timeout: 15000 });
  // поле ~ 400 × 400 м вокруг 53,2° с. ш. 63° в. д. (зона UTM 41, центральный меридиан)
  const g = await p.evaluate(() => { const c = satUtm(53.2, 63.0, 41), d = (dl, dn) => satUtm(53.2 + dl, 63.0 + dn, 41); return { c, P: [[53.1982, 62.997], [53.1982, 63.003], [53.2018, 63.003], [53.2018, 62.997]].map((q) => [q[0], q[1]]) }; });
  const X0 = Math.round(g.c[0]) - 320, Y0 = Math.round(g.c[1]) + 320;
  // красный: отражение 0,05; ближний ИК: левая половина 0,45 (NDVI 0,8), правая 0,15 (NDVI 0,5); DN = (отражение + 0,1) / 0,0001
  files['B04.tif'] = tiff(64, 32, 10, X0, Y0, () => 1500);
  files['B08.tif'] = tiff(64, 32, 10, X0, Y0, (r, c) => (c < 32 ? 5500 : 2500));
  // маска сцены 20 м: растительность (4), а верхняя четверть поля — облако (9) на втором снимке
  files['SCL.tif'] = tiff(32, 32, 20, X0, Y0, () => 4); files['SCL2.tif'] = tiff(32, 32, 20, X0, Y0, (r) => (r < 12 ? 9 : 4));
  const item = (id, d, cc, scl) => ({ id, properties: { datetime: d + 'T06:00:00Z', 'eo:cloud_cover': cc, 'proj:epsg': 32641 }, assets: { red: { href: BASE + '/cog/B04.tif', 'raster:bands': [{ scale: 0.0001, offset: -0.1 }] }, nir: { href: BASE + '/cog/B08.tif', 'raster:bands': [{ scale: 0.0001, offset: -0.1 }] }, scl: { href: BASE + '/cog/' + scl } } });
  let searches = 0; const I1 = item('S2A_41UNU_20260720_0_L2A', '2026-07-20', 3, 'SCL.tif'), I2 = item('S2B_41UNU_20260725_0_L2A', '2026-07-25', 12, 'SCL2.tif');
  await ctx.route(/earth-search\.aws\.element84\.com\/v1\/search/, (r) => { searches++; r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ features: [I2, I1] }) }); });
  await ctx.route(/earth-search\.aws\.element84\.com\/v1\/collections\/sentinel-2-l2a\/items\//, (r) => { const id = decodeURIComponent(r.request().url().split('/').pop()); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([I1, I2].find((x) => x.id === id)) }); });
  await p.evaluate(() => { D = [{ id: 1, f: 'Тестовое', d: '2026-05-10', o: 'Сев или посадка', cr: 'Яровая пшеница', c: 0, y: 0 }]; save(); CURF = 'Тестовое'; tab('G'); });
  ok('без границы — подсказка замерить', /Замерьте границу/.test(await p.textContent('#gSat')) && await p.evaluate(() => $('gMap').nextElementSibling === $('gSat')));
  await p.evaluate((P) => { BND['Тестовое'] = P; saveBND(); renderFieldPage(); }, g.P);
  ok('с границей — кнопка «Загрузить снимок»', await p.isVisible('#gSatGo2'));
  await p.click('#gSatGo2'); await p.waitForFunction(() => satCache()['Тестовое'], null, { timeout: 15000 }); await p.waitForTimeout(100);
  const o = await p.evaluate(() => { const o = satCache()['Тестовое']; return { id: o.id, d: o.d, mean: o.mean, hist: o.hist, ok: o.ok, inn: o.inn, cl: o.cl, png: o.png.slice(0, 22), n: o.scenes.length }; });
  ok('облачный свежий снимок пропущен, взят чистый', o.id === 'S2A_41UNU_20260720_0_L2A' && o.cl === 0 && o.n === 2, o);
  ok('NDVI: половина поля 0,8, половина 0,5 — среднее 0,65', Math.abs(o.mean - 0.65) < 0.02 && o.hist[0] === 0 && o.hist[1] === 0 && o.hist[2] > 0 && o.hist[3] > 0 && Math.abs(o.hist[2] - o.hist[3]) <= o.inn * 0.1, o);
  ok('площадь по пикселям ≈ площади поля (~16 га)', o.inn * 0.01 > 12 && o.inn * 0.01 < 20, o.inn);
  ok('карта NDVI — картинка PNG', o.png === 'data:image/png;base64,', o.png);
  ok('загружены только заголовки и нужные плитки (Range), два снимка', ranges > 0 && ranges <= 24, ranges);
  const t = await p.textContent('#gSat');
  ok('на экране дата, среднее и классы', /Снимок от 20\.07\.2026/.test(t) && /NDVI в среднем0,65/.test(t) && /густые здоровые посевы/.test(t) && /NDVI 0,5–0,7/.test(t) && /Copernicus Sentinel-2/.test(t), t);
  await (await p.$('#gSat')).screenshot({ path: require('os').tmpdir() + '/shot_ndvi.png' });
  await p.selectOption('#gSatD', 'S2B_41UNU_20260725_0_L2A'); await p.waitForFunction(() => satCache()['Тестовое'].id === 'S2B_41UNU_20260725_0_L2A', null, { timeout: 15000 }); await p.waitForTimeout(100);
  const o2 = await p.evaluate(() => satCache()['Тестовое']);
  ok('другая дата: облака исключены по маске', o2.cl > 0.15 && o2.cl < 0.5 && o2.ok < o2.inn && o2.scenes.length === 2, { cl: o2.cl, ok: o2.ok, inn: o2.inn });
  ok('на экране — доля под облаками', /под облаками \d+ %/.test(await p.textContent('#gSat')));
  await p.evaluate(() => gSeg('r')); ok('во вкладке «Записи» снимок скрыт', await p.evaluate(() => $('gSat').classList.contains('kh')));
  await p.evaluate(() => { gSeg('o'); setLang('kk'); renderFieldPage(); }); ok('по-казахски', /Сурет 25\.07\.2026/.test(await p.textContent('#gSat')));
  ok('без ошибок на странице', errs.length === 0, errs);
  await b.close(); web.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
