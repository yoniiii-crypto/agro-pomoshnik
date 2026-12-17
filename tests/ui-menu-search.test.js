// Поиск в «Ещё»: по названиям, подписям, словам-подсказкам и главным вкладкам.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-menu-search.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) { localStorage.setItem('agro_onb_v1', '1'); localStorage.setItem('agro_fields_v1', JSON.stringify({ 'Поле 1': 100 })); } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP); await p.waitForTimeout(400); await p.evaluate(() => tab('M'));
  const vis = () => p.evaluate(() => Array.from(document.querySelectorAll('#menu .cell[data-go]')).filter((c) => c.offsetParent).map((c) => c.dataset.sec || c.dataset.go));
  const all = (await vis()).length;
  ok('поле поиска наверху «Ещё»', await p.evaluate(() => { const i = $('mSearch'); return !!i && i.offsetParent && /саранча/.test(i.placeholder); }));
  await p.fill('#mSearch', 'саранча'); let v = await vis(); ok('«саранча» → «Защита растений»', v.length === 1 && v[0] === 'W', v);
  ok('пустые группы спрятаны', await p.evaluate(() => Array.from(document.querySelectorAll('#menu p.sh')).filter((h) => h.offsetParent && !h.classList.contains('hidden')).map((h) => h.textContent).every((t) => /Поле и урожай|Язык|Размер текста/.test(t))));
  await p.screenshot({ path: require('os').tmpdir() + '/shot_msearch.png' });
  await p.fill('#mSearch', 'КРЕДИТ'); v = await vis(); ok('регистр не важен: «КРЕДИТ» → банк, центр заявок и урок о кредите', v.slice().sort().join() === 'bank,mEco,mSchool', v);
  await p.fill('#mSearch', 'сено'); v = await vis(); ok('«сено» → «Корма на зиму»', v.join() === 'F', v);
  await p.fill('#mSearch', 'удобрения'); v = await vis(); ok('по подписи: «удобрения» → калькуляторы', v.indexOf('Z') >= 0, v);
  ok('и вкладка «План работ» среди найденного', !!(await p.$('[data-mst="K"]')));
  await p.fill('#mSearch', 'склад'); ok('«склад» → вкладка «Поля»', !!(await p.$('[data-mst="L"]')) && (await vis()).length === 0);
  await p.click('[data-mst="L"]'); ok('нажатие открывает «Поля»', await p.evaluate(() => CUR === 'L'));
  await p.evaluate(() => tab('M')); await p.fill('#mSearch', 'ёжик-абракадабра'); ok('ничего — подсказка', await p.isVisible('#msNo') && (await vis()).length === 0);
  await p.fill('#mSearch', 'риск урожая'); v = await vis(); ok('два слова сразу', v.join() === 'R', v);
  await p.press('#mSearch', 'Enter'); ok('Enter открывает первый найденный', await p.evaluate(() => CUR === 'R'));
  await p.evaluate(() => tab('M')); await p.fill('#mSearch', ''); ok('пустой поиск — всё меню как было', (await vis()).length === all && !(await p.isVisible('#msNo')) && !(await p.isVisible('#mNewT')));
  await p.click('#lKk'); ok('по-казахски подсказка в поле', /шегіртке/.test(await p.getAttribute('#mSearch', 'placeholder')));
  await p.fill('#mSearch', 'несие'); v = await vis(); ok('казахское слово «несие» → банк, центр заявок и урок о кредите', v.slice().sort().join() === 'bank,mEco,mSchool', v);
  await p.click('#lRu'); await p.fill('#mSearch', '');
  ok('ширина не больше телефона', await p.evaluate(() => document.documentElement.scrollWidth <= 361));
  ok('ошибок нет', errs.length === 0, errs);
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); await b.close(); web.close();
})();
