// Школа фермера: уроки, проверка знаний, прогресс, переход к экрану, ИИ-наставник (ИИ подменён), казахский.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-school.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP + '?demo=1'); await p.waitForFunction(() => typeof FARMS != 'undefined' && FARMS.cur === 'demo' && D.length > 10, null, { timeout: 15000 });
  await p.waitForTimeout(2000); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); });
  // данные уроков целы: у каждого вопроса RU и KK, три варианта, пояснение
  const bad = await p.evaluate(() => { const B = []; SCHOOL.forEach((l) => { if (!l[1][0] || !l[1][1] || l[2].length < 3) B.push(l[0]); l[2].forEach((x) => { if (!x[0] || !x[1]) B.push(l[0] + ' text'); }); if (l[4].length !== 3) B.push(l[0] + ' q'); l[4].forEach((q) => { if (!q[0] || !q[1] || q[2].length !== 3 || q[2].some((v) => !v[0] || !v[1]) || !q[3][0] || !q[3][1]) B.push(l[0] + ' ' + q[0]); }); if (!TABS[l[3][0]]) B.push(l[0] + ' go'); }); return { n: SCHOOL.length, B }; });
  ok('8 уроков, у каждого 3 вопроса на двух языках', bad.n === 8 && bad.B.length === 0, bad);
  ok('верный ответ не всегда на первом месте', await p.evaluate(() => { const s = new Set(); SCHOOL.forEach((l, li) => l[4].forEach((q, qi) => s.add(schOrder(li, qi, 3).indexOf(0)))); return s.size === 3; }));
  await p.evaluate(() => tab('M')); await p.click('#menu [data-sec="mSchool"]'); await p.waitForTimeout(200);
  let t = await p.textContent('#mSchool');
  ok('список уроков и прогресс 0 из 8', /Школа фермера/.test(t) && /0 из 8/.test(t) && /Страхование урожая/.test(t), t.slice(0, 200));
  await p.click('#mSchool [data-sch="0"]'); await p.waitForTimeout(100); t = await p.textContent('#mSchool');
  ok('урок открывается: текст и вопросы', /Учёт: зачем вести дневник/.test(t) && /Проверьте себя/.test(t) && /накладные/.test(t));
  await p.click('#schChk'); ok('без ответов проверка не проходит', await p.evaluate(() => !SCH_ANS.chk));
  // один неверный ответ
  await p.click('#mSchool .chip[data-q="0"][data-k="0"]'); await p.click('#mSchool .chip[data-q="1"][data-k="1"]'); await p.click('#mSchool .chip[data-q="2"][data-k="0"]'); await p.click('#schChk'); await p.waitForTimeout(100);
  t = await p.textContent('#mSchool');
  ok('2 из 3: показаны «Верно», «Неверно» и пояснения', /Неверно/.test(t) && /Верно\./.test(t) && /не задним числом/.test(t) && await p.evaluate(() => schLoad().diary === 2));
  await p.click('#schRe'); for (const q of [0, 1, 2]) await p.click(`#mSchool .chip[data-q="${q}"][data-k="0"]`); await p.click('#schChk'); await p.waitForTimeout(100);
  ok('3 из 3: урок пройден', await p.evaluate(() => schLoad().diary === 3 && schDone() === 1));
  await p.click('#schNext'); ok('«Следующий урок» открывает урок 2', /Севооборот и пар/.test(await p.textContent('#mSchool')));
  await p.click('#schGo'); await p.waitForTimeout(200); ok('«Открыть в приложении» ведёт на «Поля»', await p.evaluate(() => CUR === 'L'));
  // ИИ-наставник (подменён)
  await p.evaluate(() => { AIS = (prompt, o) => { window.__pr = prompt; o.onText({ text: 'Пар копит влагу.' }); return Promise.resolve({ text: 'Пар копит влагу. Уточните у агронома.' }); }; tab('X', 'mSchool'); });
  await p.fill('#schQ', 'Зачем пар?'); await p.click('#schAsk'); await p.waitForTimeout(200);
  ok('ИИ-наставник отвечает по теме урока', /Уточните у агронома/.test(await p.textContent('#schAiO')) && await p.evaluate(() => /Севооборот и пар/.test(window.__pr) && /Зачем пар/.test(window.__pr) && /реестра пестицидов/.test(window.__pr)));
  await p.click('#schBack'); t = await p.textContent('#mSchool');
  ok('в списке: 1 из 8, урок 1 пройден', /1 из 8/.test(t) && /пройден/.test(t));
  await p.evaluate(() => tab('M')); ok('прогресс в меню', (await p.textContent('#mvSchool')).trim() === '1 / 8');
  await p.evaluate(() => tab('X', 'mEco')); await p.click('#ecoSchool'); await p.waitForTimeout(100);
  ok('из центра заявок кнопка ведёт в школу', await p.evaluate(() => XSEC === 'mSchool' && !document.getElementById('mSchool').classList.contains('hidden')));
  await p.fill('#mSearch', 'урок').catch(() => {}); await p.evaluate(() => tab('M')); await p.fill('#mSearch', 'урок'); await p.waitForTimeout(100);
  ok('поиск «урок» находит школу', await p.evaluate(() => !document.querySelector('#menu [data-sec="mSchool"]').classList.contains('hidden')));
  await p.fill('#mSearch', '');
  await p.evaluate(() => { SCH_CUR = 7; tab('X', 'mSchool'); }); await p.waitForTimeout(100);
  ok('ничего не вылезает за ширину экрана', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.screenshot({ path: require('os').tmpdir() + '/shot_school.png', fullPage: true });
  await p.evaluate(() => { localStorage.setItem('agro_lang_v1', 'kk'); }); await p.reload(); await p.waitForTimeout(800); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); tab('M'); });
  ok('пункт меню по-казахски', /Фермер мектебі/.test(await p.textContent('#menu')));
  await p.evaluate(() => { SCH_CUR = 3; tab('X', 'mSchool'); }); await p.waitForTimeout(100);
  ok('урок по-казахски', /Пестицидтер мемлекеттік тізілімінен/.test(await p.textContent('#mSchool')));
  ok('ошибок нет', errs.length === 0, errs);
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); await b.close(); web.close();
})();
