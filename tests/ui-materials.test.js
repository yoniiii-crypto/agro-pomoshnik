// Склад материалов → расходы поля: приход, списание в записи дневника, стоимость по средней цене в затратах.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-materials.test.js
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
  await p.goto(APP); await p.waitForFunction(() => window.BOOTED, null, { timeout: 15000 });
  await p.evaluate(() => { AR = { 'Северное': 200 }; saveAR(); D = [{ id: 1, f: 'Северное', d: '2026-05-05', o: 'Осмотр поля', cr: '', c: 0, y: 0 }]; save(); tab('L'); });
  await p.click('#lSeg [data-ls="s"]'); await p.waitForTimeout(100);
  ok('«Склад» → «Материалы» под складом зерна', await p.isVisible('#lMat') && /Материалы/.test(await p.textContent('#lMat')) && await p.evaluate(() => $('lStock').nextElementSibling === $('lMat')));
  const rec = async (n, c, q, u, s) => { await p.fill('#mtN', n); await p.selectOption('#mtC', c); await p.fill('#mtQ', String(q)); await p.selectOption('#mtU', u); await p.fill('#mtS', String(s)); await p.click('#mtAdd'); await p.waitForTimeout(80); };
  await p.fill('#mtN', 'Аммофос'); await p.fill('#mtQ', '10'); await p.click('#mtAdd'); ok('приход без суммы не записывается', /сумму прихода/.test(await p.textContent('#toastT')) && await p.evaluate(() => matIn().length === 0));
  await rec('Аммофос', 'fert', 10, 'т', 2400000); await rec('аммофос', 'fert', 10, 'т', 2600000); await rec('Дизель', 'fuel', 1000, 'л', 380000);
  const st = await p.evaluate(() => matStock().map((o) => [o.n, o.cat, o.q, o.avg, o.left]));
  ok('приходы одного материала складываются, средняя цена по сумме', JSON.stringify(st) === JSON.stringify([['Аммофос', 'fert', 20, 250000, 20], ['Дизель', 'fuel', 1000, 380, 1000]]), st);
  ok('панель показывает остаток и стоимость склада', /Удобрения/.test(await p.textContent('#lMat')) && /осталось 20 т/.test(await p.textContent('#lMat')) && /5,4 млн ₸/.test(await p.textContent('#lMat')), await p.textContent('#lMat'));
  await p.click('#lSeg [data-ls="f"]'); ok('в разделе «Поля» материалы скрыты', await p.evaluate(() => $('lMat').classList.contains('kh')));
  // запись дневника со списанием
  await p.evaluate(() => { openSheet('new'); $('dField').value = 'Северное'; $('dDate').value = '2026-05-10'; $('dOp').value = 'Осмотр поля'; opToggle(); });
  ok('для осмотра «Со склада» скрыто', !(await p.isVisible('#dMtN')));
  await p.evaluate(() => { $('dOp').value = 'Удобрения'; opToggle(); }); ok('для удобрений — «Со склада»', await p.isVisible('#dMtN') && await p.evaluate(() => $('dMtList').options.length === 2));
  await p.fill('#dMtN', 'Аммофос'); await p.fill('#dMtQ', '4'); await p.waitForTimeout(30);
  ok('стоимость по средней цене подставляется в затраты', await p.evaluate(() => $('dCost').value === '1000000') && /250\s000 ₸\/т = 1\s000\s000 ₸/.test(await p.textContent('#dMtH')), [await p.inputValue('#dCost'), await p.textContent('#dMtH')]);
  await p.fill('#dMtQ', '6'); ok('при новом количестве сумма пересчитывается', await p.inputValue('#dCost') === '1500000');
  await p.fill('#dCost', '1600000'); await p.fill('#dMtQ', '7'); ok('вписанную вручную сумму не трогаем', await p.inputValue('#dCost') === '1600000');
  await p.fill('#dCost', ''); await p.fill('#dMtQ', '25'); ok('предупреждение, если на складе меньше', /На складе только 20 т/.test(await p.textContent('#dMtH')));
  await p.fill('#dMtQ', '6'); await p.click('#dAdd'); await p.waitForTimeout(100);
  const e = await p.evaluate(() => D[D.length - 1]); ok('списание сохранено в записи, затраты — в расходах поля', e.m && e.m.n === 'Аммофос' && e.m.q === 6 && e.c === 1500000, e);
  ok('остаток уменьшился', await p.evaluate(() => matOf('Аммофос').left === 14));
  ok('в дневнике: «Со склада: Аммофос 6 т»', await p.evaluate(() => /Со склада: Аммофос 6 т/.test(entryRow(D[D.length - 1]))));
  ok('затраты поля за сезон', await p.evaluate(() => costStruct(2026).by['Удобрения'] === 1500000));
  // неизвестный материал не сохраняется
  await p.evaluate(() => { openSheet('new'); $('dField').value = 'Северное'; $('dOp').value = 'Защита растений'; opToggle(); }); await p.fill('#dMtN', 'Гербицид Х'); await p.fill('#dMtQ', '5'); await p.click('#dAdd');
  ok('материала нет на складе — ошибка', /Такого материала на складе нет/.test(await p.textContent('#dErr')) && await p.evaluate(() => D.length === 2));
  await p.evaluate(() => closeSheet());
  // правка: материал подставляется, смена количества меняет остаток
  await p.evaluate(() => { const id = D[D.length - 1].id; EDIT = id; openSheet('edit'); }); ok('правка подставляет материал', await p.inputValue('#dMtN') === 'Аммофос' && await p.inputValue('#dMtQ') === '6');
  await p.fill('#dMtQ', '8'); await p.click('#dAdd'); await p.waitForTimeout(100);
  ok('после правки списано 8 т', await p.evaluate(() => D[D.length - 1].m.q === 8 && matOf('Аммофос').left === 12));
  ok('общая база знает о материалах', await p.evaluate(() => SYNC_LISTS.includes('agro_inputs_v1') && SYNC_KEYS.includes('agro_inputs_v1') && SCOPED.includes('agro_inputs_v1')));
  await p.evaluate(() => tab('L')); await p.click('#lSeg [data-ls="s"]'); await (await p.$('#lMat')).screenshot({ path: require('os').tmpdir() + '/shot_materials.png' });
  const id = await p.evaluate(() => matIn().find((x) => x.n === 'Дизель').id); await p.click('#lMat summary'); await p.click('[data-mtd="' + id + '"]');
  ok('удаление прихода с возвратом', await p.evaluate(() => !matOf('Дизель'))); await p.click('#toastB'); ok('«Вернуть» возвращает приход', await p.evaluate(() => !!matOf('Дизель')));
  await p.evaluate(() => { setLang('kk'); tab('L'); }); ok('по-казахски', /Материалдар/.test(await p.textContent('#lMat')));
  ok('без ошибок на странице', errs.length === 0, errs);
  await b.close(); web.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
