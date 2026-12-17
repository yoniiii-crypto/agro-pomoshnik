// Центр «Субсидии, банк, страховая»: готовность данных, заявки, пакет для субсидии, журнал, файл данных.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-eco.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP + '?demo=1'); await p.waitForFunction(() => typeof FARMS != 'undefined' && FARMS.cur === 'demo' && D.length > 10, null, { timeout: 15000 });
  await p.waitForTimeout(2000); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); PLAN = 'farm'; });
  await p.evaluate(() => tab('M')); await p.click('#menu [data-sec="mEco"]'); await p.waitForTimeout(300);
  const t0 = await p.textContent('#mEco');
  ok('раздел открывается из «Ещё» с готовностью данных', /Готовность данных/.test(t0) && /Субсидии/.test(t0) && /Кредит/.test(t0) && /Страхование/.test(t0) && /\d+ %/.test(t0) && !/NaN|undefined/.test(t0), t0.slice(0, 300));
  ok('честно: не подключено к банкам напрямую', /не подключено к банкам/.test(t0));
  // кредит
  await p.click('#ecoNewC'); await p.fill('#ecoSum', '15000000'); await p.fill('#ecoTo', 'КазАгроФинанс'); await p.fill('#ecoPh', '+7 700 000 00 00'); await p.click('#ecoSave'); await p.waitForTimeout(200);
  let pa = await p.textContent('#printArea');
  ok('заявка на кредит: PDF с суммой и профилем хозяйства', await p.evaluate(() => window.__printed === 1) && /Заявка на кредит/.test(pa) && /15\s000\s000/.test(pa) && /Профиль хозяйства для банка/.test(pa) && !/NaN|undefined/.test(pa), pa.slice(0, 300));
  // страхование
  await p.click('#ecoNewI'); await p.waitForTimeout(100);
  const ik = await p.textContent('#ecoInsK');
  ok('страхование: площадь и средний урожай подставлены', /ц\/га/.test(ik) && !/NaN|undefined/.test(ik), ik);
  await p.fill('#ecoTo', '<img src=x onerror=alert(1)>'); await p.click('#ecoSave'); await p.waitForTimeout(200); pa = await p.textContent('#printArea');
  ok('заявка на страхование: поля, урожайность, риски', /Заявка на страхование посевов/.test(pa) && /Засуха/.test(pa) && /Поля/.test(pa) && !/NaN|undefined/.test(pa), pa.slice(0, 400));
  ok('текст из формы не становится кодом', await p.evaluate(() => !document.querySelector('#printArea img') && !document.querySelector('#mEco img')));
  // субсидия
  await p.click('#ecoNewS'); await p.selectOption('#ecoDir', 'all'); await p.click('#ecoSave'); await p.waitForTimeout(200); pa = await p.textContent('#printArea');
  ok('пакет для субсидии: площади, покупки, что приложить', /Пакет данных для субсидии/.test(pa) && /Площади по культурам/.test(pa) && /Покупки/.test(pa) && /gosagro\.kz/.test(pa) && !/NaN|undefined/.test(pa), pa.slice(0, 300));
  // журнал
  let n = await p.evaluate(() => ecoApps().length);
  ok('в журнале три заявки', n === 3, n);
  await p.click('#mEco [data-ecost][data-v="sent"]'); await p.waitForTimeout(100);
  ok('статус меняется на «Отправлена»', await p.evaluate(() => ecoApps().some((a) => a.st === 'sent')) && /Отправлена/.test(await p.textContent('#mEco')));
  await p.click('#mEco [data-ecodel]'); await p.waitForTimeout(100);
  ok('удаление с возвратом', await p.evaluate(() => ecoApps().length) === 2);
  await p.click('#toastB'); await p.waitForTimeout(100);
  ok('«Вернуть» возвращает заявку', await p.evaluate(() => ecoApps().length) === 3);
  ok('журнал входит в общую базу хозяйства', await p.evaluate(() => SYNC_LISTS.indexOf('agro_apps_v1') >= 0 && SCOPED.indexOf('agro_apps_v1') >= 0));
  // файл данных
  const dt = await p.evaluate(() => { const o = ecoData(); return { f: o.format, fl: o.fields.length, s: o.seasons.length, y: o.yields.length, a: o.applications.length, j: JSON.stringify(o).length }; });
  ok('файл данных хозяйства в формате alqap.farm/1', dt.f === 'alqap.farm/1' && dt.fl > 0 && dt.s > 0 && dt.y > 0 && dt.a === 3, dt);
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 5000 }).catch(() => null), p.click('#ecoJson')]);
  ok('кнопка скачивает файл .json', dl && /\.json$/.test(dl.suggestedFilename()), dl && dl.suggestedFilename());
  // бесплатный тариф: PDF ведёт к тарифам, готовность видна
  await p.evaluate(() => { PLAN = 'free'; tab('X', 'mEco'); }); await p.waitForTimeout(200);
  await p.click('#ecoNewS'); await p.click('#ecoSave'); await p.waitForTimeout(200);
  ok('без тарифа PDF не печатается, открываются тарифы', await p.evaluate(() => window.__printed === 3 && !document.getElementById('planP').classList.contains('hidden')));
  // ширина телефона
  await p.evaluate(() => { PLAN = 'farm'; tab('X', 'mEco'); }); await p.waitForTimeout(200);
  ok('ничего не вылезает за ширину экрана', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), await p.evaluate(() => document.documentElement.scrollWidth));
  await p.screenshot({ path: require('os').tmpdir() + '/shot_eco.png', fullPage: true });
  // казахский
  await p.evaluate(() => { localStorage.setItem('agro_lang_v1', 'kk'); }); await p.reload(); await p.waitForTimeout(800); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); tab('M'); });
  ok('пункт меню по-казахски', /Субсидия, банк, сақтандыру/.test(await p.textContent('#menu')));
  await p.evaluate(() => tab('X', 'mEco')); await p.waitForTimeout(200);
  ok('экран по-казахски', /Деректердің дайындығы/.test(await p.textContent('#mEco')));
  ok('ошибок нет', errs.length === 0, errs);
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); await b.close(); web.close();
})();
