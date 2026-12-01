// Прогноз ночного заморозка: способы Михалевского и Меджитова, облачность, рельеф, подстановка из прогноза
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
const near = (a, b) => Math.abs(a - b) < 0.051;
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP + '?demo=1'); await p.waitForFunction(() => typeof FARMS != 'undefined' && FARMS.cur === 'demo' && D.length > 10, null, { timeout: 15000 });
  await p.waitForTimeout(1500); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); });
  // таблица 47
  const C = await p.evaluate(() => [100, 95, 63, 60, 15, 10].map(frostC));
  ok('коэффициент c по табл. 47', C[0] === 5 && C[1] === 4.5 && C[2] === 1.7 && C[3] === 1.5 && C[4] === 0.3 && C[5] === 0.3, C);
  // пример из учебника: t=5,4; t'=3,0; f=63 % → c=1,7; Мв=−1,1; Мп=−5,2; при облачности <4 баллов −3,1 и −7,2
  const r = await p.evaluate(() => frostCalc({ m: 'm', t: 5.4, tw: 3.0, f: 63, b: null, loc: 'flat' }));
  ok('Михалевский: пример учебника без облачности', near(r.aLo, -1.1) && near(r.sLo, -5.2) && r.va === 'may' && r.vs === 'yes', r);
  const r2 = await p.evaluate(() => frostCalc({ m: 'm', t: 5.4, tw: 3.0, f: 63, b: 2, loc: 'flat' }));
  ok('Михалевский: ясно после 19 ч — минус 2 °C', near(r2.aLo, -3.1) && near(r2.sLo, -7.2) && r2.v === 'yes', r2);
  const r3 = await p.evaluate(() => frostCalc({ m: 'm', t: 5.4, tw: 3.0, f: 63, b: 9, loc: 'flat' }));
  ok('пасмурно — плюс 2 °C', near(r3.aLo, 0.9) && near(r3.sLo, -3.2), r3);
  const r4 = await p.evaluate(() => frostCalc({ m: 'm', t: 5.4, tw: 3.0, f: 63, b: 5, loc: 'bas' }));
  ok('котловина: −4…−5 °C к минимуму', near(r4.aLo, -6.1) && near(r4.aHi, -5.1) && r4.loc[5] === 40, r4);
  const r5 = await p.evaluate(() => frostCalc({ m: 'm', t: 20, tw: 15, f: 60, b: null, loc: 'flat' }));
  ok('тёплый день — маловероятен в воздухе', r5.va === 'no', r5);
  const r6 = await p.evaluate(() => frostCalc({ m: 'm', t: 10, tw: '', f: 50, b: null, loc: 'flat' }));
  ok('смоченный термометр считается по влажности', r6.twCalc && r6.tw > 4 && r6.tw < 6, r6);
  // Меджитов: Мв = 0,8·10 + 0,09·60 − 14,1 = −0,7; Мп = 0,78·10 + 0,11·60 − 18,3 = −3,9
  const z = await p.evaluate(() => frostCalc({ m: 'z', t: 10, f: 60, b: 2, loc: 'flat' }));
  ok('Меджитов: торфяно-болотные почвы, без поправки на облачность', near(z.aLo, -0.7) && near(z.sLo, -3.9), z);
  ok('без влажности расчёта нет', (await p.evaluate(() => frostCalc({ m: 'm', t: 5, tw: 3, f: NaN }))) === null);
  // экран
  await p.evaluate(() => tab('Z', 'zFrost')); await p.waitForTimeout(150);
  ok('раздел «Заморозки» в калькуляторах', await p.evaluate(() => !!$('zFrost').offsetParent && /Заморозки/.test($('zSeg').textContent)));
  await p.fill('#zqT', '5.4'); await p.fill('#zqW', '3'); await p.fill('#zqF', '63'); await p.selectOption('#zqB', '0');
  const out = await p.textContent('#zqO');
  ok('экран: вывод по примеру учебника', /будет заморозок/.test(out) && /−3,1 °C/.test(out) && /−7,2 °C/.test(out), out);
  await p.click('#zqM [data-m="z"]'); ok('переключение на торфяно-болотную', await p.evaluate(() => !$('zqW') && /Меджитова/.test($('zFrost').textContent)));
  // подстановка из прогноза: 13:00 сегодня и облачность вечером
  await p.click('#zqM [data-m="m"]');
  await p.evaluate(() => { const d = iso(new Date()), time = [], T = [], H = [], CC = []; for (let k = 0; k < 24; k++) { time.push(d + 'T' + ('0' + k).slice(-2) + ':00'); T.push(k == 13 ? 6 : 0); H.push(k == 13 ? 55 : 80); CC.push(k >= 19 ? 10 : 50); } WX = { t: Date.now(), lat: 0, lon: 0, c: {}, d: {}, h: { time, temperature_2m: T, relative_humidity_2m: H, cloud_cover: CC } }; });
  await p.click('#zqWx');
  ok('подстановка из прогноза', (await p.inputValue('#zqT')) === '6' && (await p.inputValue('#zqF')) === '55' && (await p.inputValue('#zqB')) === '0' && /смоченный рассчитан/.test(await p.textContent('#zqO')));
  // по-казахски
  await p.evaluate(() => localStorage.setItem('agro_lang_v1', 'kk')); await p.reload(); await p.waitForTimeout(2000); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); tab('Z', 'zFrost'); });
  ok('по-казахски', /Үсік/.test(await p.textContent('#zSeg')) && /Түнгі үсік болжамы/.test(await p.textContent('#zFrost')));
  await p.screenshot({ path: require('os').tmpdir() + '/shot_frost.png', fullPage: false });
  ok('ошибок нет', errs.length === 0, errs);
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); await b.close(); web.close();
})();
