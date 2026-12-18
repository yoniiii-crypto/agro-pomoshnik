// Кабинеты фермера и агронома: профиль хозяйства в заявках, рекомендация агронома → план хозяйства → «Выполнено», акт осмотра.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-cabinets.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(APP + '?demo=1'); await p.waitForFunction(() => typeof FARMS != 'undefined' && FARMS.cur === 'demo' && D.length > 10, null, { timeout: 15000 });
  await p.waitForTimeout(2000); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); PLAN = 'cons'; });
  // второй клиент: отдельное хозяйство с одним полем
  await p.evaluate(() => { FARMS.list.push({ id: 'fB', name: 'КХ Береке' }); saveFarms(); localStorage.setItem(FK('agro_fields_v1', 'fB'), JSON.stringify({ 'Поле 1': 120 })); localStorage.setItem(FK('agro_diary_v1', 'fB'), JSON.stringify([{ id: 5, f: 'Поле 1', d: '2026-05-20', o: 'Сев или посадка', cr: 'Пшеница', c: 0, y: 0, p: '', n: '' }])); });
  // кабинет фермера
  await p.evaluate(() => tab('M')); await p.click('#menu [data-sec="mCabF"]'); await p.waitForTimeout(200);
  let t = await p.textContent('#mCabF');
  ok('кабинет фермера: профиль, сезон, документы, обучение', /Кабинет фермера/.test(t) && /Профиль хозяйства/.test(t) && /Площадь/.test(t) && /Субсидии/.test(t) && /Школа фермера/.test(t) && !/NaN|undefined/.test(t), t.slice(0, 300));
  await p.click('#mCabF .chip[data-v="КХ"]'); await p.fill('#cfHead', 'Саутбаев Эльсид'); await p.fill('#cfPh', '+7 700 000 00 00'); await p.click('#cfSave'); await p.waitForTimeout(100);
  ok('профиль сохранён в хозяйстве и входит в общую базу', await p.evaluate(() => cabProf().head === 'Саутбаев Эльсид' && cabProf().form === 'КХ' && SYNC_KEYS.indexOf('agro_profile_v1') >= 0 && SCOPED.indexOf('agro_profile_v1') >= 0));
  await p.evaluate(() => tab('X', 'mEco')); await p.click('#ecoNewC');
  ok('профиль подставляется в заявку', await p.evaluate(() => /Саутбаев Эльсид/.test(document.getElementById('ecoWho').value) && document.getElementById('ecoPh').value === '+7 700 000 00 00'));
  // кабинет агронома
  await p.evaluate(() => tab('X', 'mCabA')); await p.waitForTimeout(200); t = await p.textContent('#mCabA');
  ok('кабинет агронома: клиенты и счётчики', /Кабинет агронома/.test(t) && /КХ Береке/.test(t) && /Клиентов/.test(t) && !/NaN|undefined/.test(t), t.slice(0, 300));
  await p.fill('#caName', 'Агроном Айгерим'); await p.fill('#caSp', 'агроном-консультант'); await p.click('#caSave'); await p.waitForTimeout(100);
  ok('профиль агронома сохранён на телефоне', await p.evaluate(() => agProf().n === 'Агроном Айгерим'));
  await p.click('#mCabA [data-carec="fB"]'); await p.selectOption('#caRF', 'Поле 1'); await p.fill('#caRT', 'Провести учёт вредителей на краях'); await p.click('#caRSave'); await p.waitForTimeout(200);
  const recB = await p.evaluate(() => lsJ('agro_tasks_v1', 'fB', []));
  ok('рекомендация записана в план клиента', recB.length === 1 && recB[0].rec === 1 && recB[0].by === 'Агроном Айгерим' && recB[0].f === 'Поле 1', recB);
  await p.click('#mCabA [data-carec="demo"]'); await p.fill('#caRT', 'Проверить всходы'); await p.click('#caRSave'); await p.waitForTimeout(200);
  t = await p.textContent('#mCabA');
  ok('«Мои рекомендации»: обе в работе', /Мои рекомендации/.test(t) && /Провести учёт вредителей/.test(t) && /Проверить всходы/.test(t) && (t.match(/в работе/g) || []).length === 2);
  // фермер видит рекомендацию и отмечает выполненной
  await p.evaluate(() => tab('X', 'mCabF')); await p.waitForTimeout(100); t = await p.textContent('#mCabF');
  ok('фермер видит рекомендацию агронома', /Проверить всходы/.test(t) && /Агроном Айгерим/.test(t));
  await p.click('#mCabF [data-cfdone]'); await p.waitForTimeout(100);
  ok('«Выполнено» отмечает задачу', await p.evaluate(() => TK.some((x) => x.rec && x.done)) && /выполнено/.test(await p.textContent('#mCabF')));
  await p.evaluate(() => tab('K')); await p.waitForTimeout(200);
  ok('в плане работ видна пометка «рекомендация агронома»', /рекомендация агронома/.test(await p.textContent('#cal')));
  await p.evaluate(() => tab('X', 'mCabA')); await p.waitForTimeout(100);
  ok('агроном видит, что выполнено', /выполнено/.test(await p.textContent('#mCabA')));
  // акт осмотра
  await p.click('#mCabA [data-caact="fB"]'); await p.waitForTimeout(100); const pa = await p.textContent('#printArea');
  ok('акт осмотра: хозяйство, агроном, поля, рекомендации, подписи', await p.evaluate(() => window.__printed === 1) && /Акт осмотра хозяйства/.test(pa) && /КХ Береке/.test(pa) && /Агроном Айгерим/.test(pa) && /Поле 1/.test(pa) && /Провести учёт вредителей/.test(pa) && /Представитель хозяйства/.test(pa) && !/NaN|undefined/.test(pa), pa.slice(0, 400));
  await p.evaluate(() => { PLAN = 'free'; }); await p.click('#mCabA [data-caact="fB"]'); await p.waitForTimeout(100);
  ok('без тарифа акт не печатается', await p.evaluate(() => window.__printed === 1)); await p.evaluate(() => { PLAN = 'cons'; tab('X', 'mCabA'); });
  // только просмотр: рекомендацию оставить нельзя
  await p.evaluate(() => { localStorage.setItem(syncMetaKey('fB'), JSON.stringify({ v: 1, code: 'ABCDEFGHJKMNPQRSTVWX', id: '0123456789abcdef', ro: 1, h: {}, s: {}, d: {}, tag: '0123456789abcdef', last: Date.now() })); tab('X', 'mCabA'); }); await p.waitForTimeout(100);
  ok('у клиента «только просмотр» нет кнопки рекомендации', await p.evaluate(() => !document.querySelector('#mCabA [data-carec="fB"]') && !!document.querySelector('#mCabA [data-carec="demo"]')));
  ok('ничего не вылезает за ширину экрана', await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await p.screenshot({ path: require('os').tmpdir() + '/shot_caba.png', fullPage: true });
  await p.evaluate(() => tab('X', 'mCabF')); await p.screenshot({ path: require('os').tmpdir() + '/shot_cabf.png', fullPage: true });
  // поиск и казахский
  await p.evaluate(() => tab('M')); await p.fill('#mSearch', 'агроном'); await p.waitForTimeout(100);
  ok('поиск «агроном» находит кабинет агронома', await p.evaluate(() => !document.querySelector('#menu [data-sec="mCabA"]').classList.contains('hidden')));
  await p.fill('#mSearch', '');
  await p.evaluate(() => { localStorage.setItem('agro_lang_v1', 'kk'); }); await p.reload(); await p.waitForTimeout(800); await p.evaluate(() => { if (TOUR && TOUR.on) tourEnd(); tab('M'); });
  ok('меню по-казахски', /Фермер кабинеті/.test(await p.textContent('#menu')) && /Агроном кабинеті/.test(await p.textContent('#menu')));
  ok('ошибок нет', errs.length === 0, errs);
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); await b.close(); web.close();
})();
