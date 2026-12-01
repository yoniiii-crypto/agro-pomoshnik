// Размер текста в «Ещё»: три размера, запоминается, экраны не шире телефона.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-textsize.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) { localStorage.setItem('agro_onb_v1', '1'); localStorage.setItem('agro_fields_v1', JSON.stringify({ 'Поле 1': 100 }));
    localStorage.setItem('agro_diary_v1', JSON.stringify([{ id: 1, f: 'Поле 1', d: '2026-05-10', o: 'Сев или посадка', cr: 'Яровая пшеница', c: 0, y: 0, p: '', n: '' }])); } });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP); await p.waitForTimeout(400); await p.evaluate(() => tab('M'));
  ok('в «Ещё» есть «Размер текста» с тремя кнопками', /Размер текста/.test(await p.textContent('#txsH')) && (await p.$$('[data-txs]')).length === 3);
  ok('по умолчанию обычный', await p.evaluate(() => !document.body.style.zoom && $('txsG').querySelector('[aria-pressed=true]').dataset.txs === '0'));
  const before = await p.evaluate(() => $('txsH').getBoundingClientRect().height);
  await p.click('[data-txs="2"]');
  ok('«Очень крупный» увеличивает текст', await p.evaluate((h) => document.body.style.zoom === '1.25' && $('txsH').getBoundingClientRect().height > h * 1.15, before), before);
  await p.screenshot({ path: require('os').tmpdir() + '/shot_txs.png' });
  for (const t of ['H', 'D', 'L', 'K', 'M', 'R']) { await p.evaluate((t) => tab(t), t); await p.waitForTimeout(80);
    const w = await p.evaluate(() => document.documentElement.scrollWidth); ok('экран ' + t + ' не шире телефона', w <= 361, w); }
  await p.evaluate(() => tab('H')); await p.screenshot({ path: require('os').tmpdir() + '/shot_txs_home.png' });
  await p.reload(); await p.waitForTimeout(400);
  ok('после перезапуска размер сохранился', await p.evaluate(() => document.body.style.zoom === '1.25' && $('txsG').querySelector('[aria-pressed=true]').dataset.txs === '2'));
  await p.evaluate(() => { tab('M'); }); await p.click('#lKk'); ok('по-казахски «Мәтін өлшемі»', /Мәтін өлшемі/.test(await p.textContent('#txsH')));
  await p.click('#lRu'); await p.click('[data-txs="0"]'); ok('возврат к обычному', await p.evaluate(() => !document.body.style.zoom && localStorage.getItem('agro_textsize_v1') === '0'));
  ok('ошибок нет', errs.length === 0, errs);
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); await b.close(); web.close();
})();
