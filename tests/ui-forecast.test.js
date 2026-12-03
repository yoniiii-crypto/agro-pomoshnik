// «Прогноз и анализ»: урожайность и учёты вредителей из дневника, свой CSV, линейная регрессия, проверка по времени, график.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-forecast.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path'), os = require('os');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
// независимый расчёт МНК для сверки
const ols = (P) => { const n = P.length, mx = P.reduce((s, p) => s + p[0], 0) / n, my = P.reduce((s, p) => s + p[1], 0) / n; let sxx = 0, sxy = 0, st = 0; P.forEach(([x, y]) => { sxx += (x - mx) ** 2; sxy += (x - mx) * (y - my); st += (y - my) ** 2 }); const b = sxy / sxx, a = my - b * mx; let ss = 0; P.forEach(([x, y]) => { ss += (y - a - b * x) ** 2 }); return { a, b, r2: 1 - ss / st } };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-07-01T10:00:00'));
  await p.goto(APP); await p.waitForFunction(() => window.BOOTED, null, { timeout: 15000 });
  await p.evaluate(() => { localStorage.removeItem('agro_fc_v1'); FCS = { s: 'y', fv: {}, x: '', y: '', g: '', sc: '', sd: 1, xv: '' } });
  // пункт меню
  await p.evaluate(() => tab('M'));
  ok('в «Ещё» есть «Прогноз и анализ»', /Прогноз и анализ/.test(await p.textContent('#menu')));
  await p.click('#menu [data-go="A"]'); await p.waitForTimeout(100);
  ok('пустой дневник: подсказка про уборку', /Пока нет сезонов с уборкой/.test(await p.textContent('#fc')), await p.textContent('#fc'));
  // идеальная линия: 10, 11, …, 15 ц/га за 2020–2025 → прогноз 2026 = 16, R² = 1, ошибка 0
  await p.evaluate(() => { AR = { 'Северное': 100 }; saveAR(); D = []; for (let y = 2020; y <= 2025; y++) { D.push({ id: y * 10, f: 'Северное', d: y + '-05-10', o: 'Сев или посадка', cr: 'Яровая пшеница', c: 0, y: 0 }); D.push({ id: y * 10 + 1, f: 'Северное', d: y + '-09-01', o: 'Уборка', cr: 'Яровая пшеница', c: 0, y: 100 + (y - 2020) * 10 }) } save(); tab('A') });
  let t = await p.textContent('#fc');
  ok('прогноз на 2026 год = 16 ц/га', /Прогноз на 2026 год\s*16,0\s*ц\/га/.test(t), t.slice(0, 600));
  ok('тренд +1 ц/га в год и R² = 1', /\+1,00\s*ц\/га\s*в год/.test(t) && /R² \(качество линии\)\s*1,00/.test(t), t.slice(0, 900));
  ok('проверка по времени: 5 точек обучения, 1 проверки', /на первых 5 точках и спрогнозировали последние 1/.test(t), t);
  ok('факт и прогноз на проверке: 2025 — 15 и 15', /Факт и прогноз на проверке[^]*2025\s*15,0\s*15,0/.test(t), t);
  ok('график нарисован', await p.isVisible('#fcSvg') && await p.evaluate(() => $('fcSvg').querySelectorAll('circle').length >= 7));
  // шумные данные + второе поле: сверяем с независимым расчётом по средним за год
  const Y = { 2019: [12, 14], 2020: [9, 11], 2021: [15, 13], 2022: [11, 12], 2023: [16, 14], 2024: [13, 17], 2025: [18, 15] };
  await p.evaluate((Y) => { AR = { 'Северное': 100, 'Южное': 50 }; saveAR(); D = []; let id = 1; Object.keys(Y).forEach((y) => { D.push({ id: id++, f: 'Северное', d: y + '-09-01', o: 'Уборка', cr: 'Яровая пшеница', c: 0, y: Y[y][0] * 10 }); D.push({ id: id++, f: 'Южное', d: y + '-09-02', o: 'Уборка', cr: 'Ячмень', c: 0, y: Y[y][1] * 5 }) }); save(); renderFc() }, Y);
  const P = Object.keys(Y).map((y) => [+y, (Y[y][0] + Y[y][1]) / 2]); const m = ols(P);
  const st = await p.evaluate(() => { const S = fcSrc(), P = fcPts(S), M = fcModel(P); return { n: P.length, a: M.m.a, b: M.m.b, r2: M.r2, k: M.k, mae: M.val.mae } });
  const mt = ols(P.slice(0, 6)), e = Math.abs(P[6][1] - (mt.a + mt.b * 2025));
  ok('группировка по годам (среднее двух полей) и МНК совпадают с расчётом', st.n === 7 && Math.abs(st.b - m.b) < 1e-9 && Math.abs(st.a - m.a) < 1e-6 && Math.abs(st.r2 - m.r2) < 1e-9, { st, m });
  ok('проверка: обучение на 2019–2024, ошибка на 2025', st.k === 1 && Math.abs(st.mae - e) < 1e-9, { st, e });
  // фильтр по полю
  await p.selectOption('#fcFf', 'Южное'); t = await p.textContent('#fc');
  ok('фильтр по полю оставляет одно поле', await p.evaluate(() => fcSrc().R.every((r) => r.f === 'Южное') && fcSrc().R.length === 7) && /7 строк после фильтра/.test(t), t.slice(-1500));
  // сортировка по урожайности
  await p.click('[data-fcs="v"]'); let col = await p.evaluate(() => Array.from(document.querySelectorAll('#fc table'))[1].querySelectorAll('tr td:nth-child(4)').length ? Array.from(Array.from(document.querySelectorAll('#fc table'))[1].querySelectorAll('tr')).slice(1).map((r) => r.children[3].textContent) : []);
  ok('сортировка по возрастанию', col.join('|') === '11,0|12,0|13,0|14,0|14,0|15,0|17,0', col);
  await p.click('[data-fcs="v"]'); col = await p.evaluate(() => Array.from(Array.from(document.querySelectorAll('#fc table'))[1].querySelectorAll('tr')).slice(1).map((r) => r.children[3].textContent));
  ok('повторное нажатие — по убыванию', col[0] === '17,0', col);
  await p.selectOption('#fcFf', '');
  // сводка по группам
  await p.selectOption('#fcG', 'f'); t = await p.textContent('#fc');
  ok('сводка по полям: среднее, мин, макс', /Сводка по группам[^]*Северное\s*7\s*13,4\s*9,0\s*18,0/.test(t), t.slice(-700));
  // выгрузка CSV с прогнозом
  await p.evaluate(() => { window.__dl = null; download = (n, x) => { window.__dl = { n, x } } });
  await p.click('#fcCsv'); const dl = await p.evaluate(() => window.__dl);
  ok('CSV: заголовки и столбец прогноза', dl && /^alqap-nablyudeniya-/.test(dl.n) && /Год урожая;Поле;Культура;Урожайность, ц\/га;Прогноз по линии/.test(dl.x) && dl.x.split('\r\n').length === 15, dl);
  // учёты вредителей из дневника
  const note = (v, n) => 'Учёт вредителей: злаковые тли ' + v + ' шт/раст. (' + n + ' проб, от 1 до 6, встречаемость 80 %), порог 10 шт/раст.: ниже порога';
  await p.evaluate((ns) => { D = ns.map((x, i) => ({ id: 900 + i, f: 'Северное', d: x[0], o: 'Осмотр поля', cr: 'Яровая пшеница', c: 0, y: 0, n: x[1] })); D.push({ id: 999, f: 'Северное', d: '2026-06-10', o: 'Осмотр поля', c: 0, y: 0, n: 'Учёт вредителей: хлебные блошки 40 шт/м² (5 проб, от 1 до 6, встречаемость 80 %), порог не указан' }); save(); FCS.fv = {}; }, [['2026-06-01', note('2', 5)], ['2026-06-05', note('3', 5)], ['2026-06-09', note('4', 5)], ['2026-06-13', note('5', 5)], ['2026-06-17', note('6', 5)]]);
  await p.click('[data-fcsrc="p"]'); t = await p.textContent('#fc');
  ok('вредители: по умолчанию самый частый объект, без «Все»', await p.evaluate(() => $('fcFn').value === 'злаковые тли' && !Array.from($('fcFn').options).some((o) => o.value === '')), await p.evaluate(() => $('fcFn').value));
  ok('вредители: тренд +0,25 в день, прогноз на 24.06 = 7,75', /\+0,25\s*шт\/раст\.\s*в день/.test(t) && /Прогноз на 24\.06\.2026\s*7,8/.test(t), t.slice(0, 900));
  ok('порог 10 будет достигнут около 03.07.2026', /порог 10,0 шт\/раст\. будет достигнут около 03\.07\.2026/.test(t), t.slice(0, 1400));
  ok('на графике линия порога', /порог/.test(await p.textContent('#fcSvg')));
  // свой CSV: урожайность и осадки
  const csv = '﻿Год;Урожайность, ц/га;Осадки май–июль, мм;Поле\r\n2019;14,2;118;Северное\r\n2020;11,8;86;Северное\r\n2021;9,6;64;Северное\r\n2022;16,1;142;Северное\r\n2023;12,4;97;Северное\r\n2024;17,3;151;Северное\r\n2025;13,9;110;Северное\r\n2026;15,2;126;Северное\r\n';
  const f = path.join(os.tmpdir(), 'alqap-obs.csv'); fs.writeFileSync(f, csv);
  await p.click('[data-fcsrc="c"]'); ok('свой файл: предложение загрузить и пример', await p.isVisible('#fcImp') && await p.isVisible('#fcEx'));
  await p.setInputFiles('#fcFile', f); await p.waitForTimeout(200); t = await p.textContent('#fc');
  ok('CSV загружен: X — год, Y — урожайность (год в Y не предлагается)', await p.evaluate(() => $('fcX').selectedOptions[0].textContent === 'Год' && $('fcY').selectedOptions[0].textContent === 'Урожайность, ц/га' && !Array.from($('fcY').options).some((o) => o.textContent === 'Год')) && /Прогноз на 2027 год/.test(t), t.slice(0, 900));
  await p.selectOption('#fcX', { label: 'Осадки май–июль, мм' }); await p.fill('#fcXv', '130'); await p.dispatchEvent('#fcXv', 'change'); t = await p.textContent('#fc');
  const PR = [[118, 14.2], [86, 11.8], [64, 9.6], [142, 16.1], [97, 12.4], [151, 17.3], [110, 13.9], [126, 15.2]], mr = ols(PR);
  ok('урожай по осадкам: прогноз при X = 130 и высокий R²', new RegExp('Прогноз при X = 130\\s*' + (Math.round((mr.a + mr.b * 130) * 10) / 10).toFixed(1).replace('.', ',')).test(t) && mr.r2 > .9 && /На прогноз можно опираться/.test(t), { t: t.slice(0, 900), mr });
  ok('файл хранится в хозяйстве', await p.evaluate(() => obsGet().r.length === 8 && obsGet().name === 'alqap-obs.csv'));
  await p.screenshot({ path: os.tmpdir() + '/shot_forecast.png', fullPage: true });
  // казахский
  await p.evaluate(() => setLang('kk')); t = await p.textContent('#fc');
  ok('по-казахски', /Нені болжаймыз/.test(t) && /Қалай есептедік/.test(t) && (await p.textContent('#pageT')) === 'Болжам және талдау', t.slice(0, 300));
  await p.evaluate(() => setLang('ru'));
  // убрать файл
  await p.click('#fcDel'); await p.click('#dlgOk'); ok('файл убран', await p.evaluate(() => obsGet() === null) && /Загрузите таблицу наблюдений/.test(await p.textContent('#fc')));
  ok('без ошибок на странице', errs.length === 0, errs);
  await b.close(); web.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
