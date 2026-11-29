// Уборка: прогноз даты с ручной правкой, частичные сборы и несколько культур на одном поле.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-harvest.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-08-10T10:00:00'));
  await p.goto(APP); await p.waitForFunction(() => window.BOOTED, null, { timeout: 15000 });
  // одно поле 300 га: пшеница на 200 га и лён на 100 га
  await p.evaluate(() => { AR = { 'Восточное': 300 }; saveAR(); D = [{ id: 1, f: 'Восточное', d: '2026-05-10', o: 'Сев или посадка', cr: 'Яровая пшеница', c: 0, y: 0, ha: 200 }, { id: 2, f: 'Восточное', d: '2026-05-20', o: 'Сев или посадка', cr: 'Лён', c: 0, y: 0, ha: 100 }]; save(); });
  const add = async (o) => { await p.evaluate((o) => { openSheet('new'); $('dField').value = o.f; $('dDate').value = o.d; $('dOp').value = o.o; opToggle(); $('dCrop').value = o.cr; $('dArea').value = 300; $('dYield').value = o.y || ''; }, o); if (o.ha != null) await p.fill('#dHa', String(o.ha)); await p.click('#dAdd'); await p.waitForTimeout(100); };
  await p.evaluate(() => { openSheet('new'); $('dOp').value = 'Осмотр поля'; opToggle(); }); ok('поле «Площадь работы» скрыто для осмотра', !(await p.isVisible('#dHa')));
  await p.evaluate(() => { $('dOp').value = 'Уборка'; opToggle(); }); ok('для уборки — «Убрано, га»', await p.isVisible('#dHa') && /Убрано, га/.test(await p.textContent('#dHaL')));
  await p.evaluate(() => closeSheet());
  await add({ f: 'Восточное', d: '2026-08-08', o: 'Уборка', cr: 'Яровая пшеница', y: 150, ha: 400 });
  ok('убранная площадь больше поля — ошибка', /больше площади поля/.test(await p.textContent('#dErr')) && await p.evaluate(() => D.length === 2));
  await p.evaluate(() => closeSheet());
  await add({ f: 'Восточное', d: '2026-08-08', o: 'Уборка', cr: 'Яровая пшеница', y: 150, ha: 80 });
  ok('частичная уборка: площадь записана в запись', await p.evaluate(() => D.length === 3 && D[2].ha === 80 && D[2].y === 150), await p.evaluate(() => D));
  ok('площадь работы не остаётся в форме', await p.evaluate(() => $('dHa').value === ''));
  await p.evaluate(() => { CURF = 'Восточное'; tab('G'); }); await p.waitForTimeout(100);
  let t = await p.textContent('#gHv');
  ok('панель «Уборка и урожай» после истории поля', /Уборка и урожай, 2026/.test(t) && await p.evaluate(() => $('gHist').nextElementSibling === $('gHv')), t);
  ok('пшеница: убрано 80 из 200 га, урожайность на убранной площади', /Убрано 80 из 200 га · 150 т · 18,8 ц\/га на убранной площади/.test(t), t);
  ok('лён: прогноз по дате сева (+85…100 дней)', /Уборка ожидается 13\.08 – 28\.08\.2026 · через 3 дн\./.test(t), t);
  await (await p.$('#gHv')).screenshot({ path: require('os').tmpdir() + '/shot_harvest.png' });
  const li = await p.evaluate(() => hvCrops('Восточное', 2026).findIndex((o) => o.k === 'лён масличный'));
  ok('во время уборки — сколько осталось, без прогноза', /Убрано 80 из 200 га[^]*Уборка идёт: осталось 120 га/.test(t) && !/Уборка ожидается 13\.08 – 02\.09/.test(t), t);
  await p.click('[data-hve="' + li + '"]'); await p.fill('#hvD' + li, '2026-08-20'); await p.click('[data-hvs="' + li + '"]'); await p.waitForTimeout(50);
  ok('своя дата уборки сохраняется', await p.evaluate(() => JSON.stringify(hvMan()) === '{"Восточное":{"2026|лён масличный":"2026-08-20"}}') && /20\.08\.2026 \(ваша дата\)/.test(await p.textContent('#gHv')), await p.evaluate(() => hvMan()));
  ok('своя дата уходит в общую базу', await p.evaluate(() => SYNC_KEYS.includes('agro_harvest_v1') && SYNC_MAPS.agro_harvest_v1 === 2 && SCOPED.includes('agro_harvest_v1')));
  await p.click('[data-hvr="' + li + '"]'); ok('«Вернуть прогноз» убирает свою дату', await p.evaluate(() => Object.keys(hvMan()).length === 0));
  await p.evaluate(() => tab('H')); await p.waitForTimeout(100); const h = await p.textContent('#hHv');
  ok('на «Сводке» — «Скоро уборка»', /Скоро уборка/.test(h) && /Восточное, яровая пшеница: идёт, осталось 120 га/.test(h) && /Восточное, лён масличный: 13\.08 – 28\.08\.2026/.test(h), h);
  // правка записи уборки показывает её площадь
  await p.evaluate(() => { tab('G'); gSeg('r'); }); await p.click('#gRec .edt'); await p.waitForTimeout(100);
  ok('правка записи подставляет «Убрано, га»', await p.evaluate(() => $('dHa').value === '80'));
  await p.evaluate(() => { closeSheet(); endEdit(); gSeg('o'); });
  ok('строка записи: «убрано с 80 га»', await p.evaluate(() => /убрано с 80 га/.test(entryRow(D[2]))));
  await add({ f: 'Восточное', d: '2026-08-12', o: 'Уборка', cr: 'Яровая пшеница', y: 120, ha: 120 });
  await p.evaluate(() => { tab('G'); }); t = await p.textContent('#gHv');
  ok('второй сбор: пшеница убрана, 2 сбора, 13,5 ц/га', /Убрано · 270 т · 2 сбора · 13,5 ц\/га/.test(t) && /08\.08: 150 т с 80 га · 12\.08: 120 т с 120 га/.test(t), t);
  ok('структура посевов по площадям культур', await p.evaluate(() => JSON.stringify(cropArea(2026)) === '[{"k":"яровая пшеница","v":200},{"k":"лён масличный","v":100}]'), await p.evaluate(() => cropArea(2026)));
  await p.evaluate(() => { PR['яровая пшеница'] = 100000; PR['лён масличный'] = 200000; });
  await add({ f: 'Восточное', d: '2026-08-25', o: 'Уборка', cr: 'Лён', y: 100 });
  ok('выручка поля — по сбору каждой культуры', await p.evaluate(() => { const o = fieldEcon(2026).find((x) => x.f === 'Восточное'); return o.rv === 270 * 100000 + 100 * 200000 && o.pf === o.rv - o.c; }), await p.evaluate(() => fieldEcon(2026)));
  ok('уборка без площади — культура убрана целиком', await p.evaluate(() => hvCrops('Восточное', 2026).every((o) => o.done)));
  await p.evaluate(() => { setLang('kk'); tab('G'); }); ok('по-казахски', /Егін жинау және өнім/.test(await p.textContent('#gHv')));
  ok('без ошибок на странице', errs.length === 0, errs);
  await b.close(); web.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
