// «Мои поля»: какие поля требуют внимания и почему — сводка над карточками полей и строка на «Сводке».
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-fields-attn.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + '/') || !fs.existsSync(f)) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
  await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort());
  await ctx.addInitScript(() => { if (localStorage.getItem('agro_onb_v1') == null) localStorage.setItem('agro_onb_v1', '1'); });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.clock.setFixedTime(new Date('2026-07-15T10:00:00')); // середина сезона: проверка «давно не осматривали» работает с мая по сентябрь
  await p.goto(APP); await p.waitForFunction(() => window.BOOTED, null, { timeout: 15000 });
  // три поля: одно с просроченной задачей, одно — посев без записей месяц (если сейчас сезон), одно в порядке
  await p.evaluate(() => {
    const Y = new Date().getFullYear(), td = today(), ago = (n) => iso(new Date(Date.now() - n * 864e5));
    D = [{ id: 1, f: 'Северное', d: ago(40), o: 'Сев или посадка', cr: 'Ячмень', c: 0, y: 0 }, { id: 2, f: 'Южное', d: ago(3), o: 'Осмотр поля', cr: '', c: 0, y: 0 }, { id: 3, f: 'Озёрное', d: ago(2), o: 'Осмотр поля', cr: '', c: 0, y: 0 }];
    TK = [{ id: 9, d: ago(5), o: 'Другое', f: 'Южное', n: 'Проверить всходы', done: 0 }]; save(); saveTK(); tab('L');
  });
  await p.waitForTimeout(150);
  const t = await p.textContent('#lAtt');   ok('сводка «Мои поля» над карточками', /Мои поля/.test(t) && await p.evaluate(() => $('lAtt').nextElementSibling === $('lCards')), t);
  ok('поле с просроченной задачей — первым и с причиной', /Южное/.test(t) && /просрочено задач: 1 \(Проверить всходы\)/.test(t) && await p.evaluate(() => fieldAttn()[0].f === 'Южное'), t);
  ok('посев без записей в сезон — пора осмотреть', /Северное/.test(t) && /нет записей 40 дн\.: пора осмотреть посев/.test(t), t);
  ok('поле без проблем не попадает в список', !/Озёрное/.test(t));
  await p.click('[data-fa="Южное"]'); await p.waitForTimeout(100); ok('нажатие открывает страницу поля', await p.evaluate(() => CUR === 'G' && CURF === 'Южное'));
  await p.evaluate(() => tab('L')); await p.click('#lSeg [data-ls="e"]'); ok('в разделе «Экономика» сводка скрыта', await p.evaluate(() => $('lAtt').classList.contains('kh')));
  await p.click('#lSeg [data-ls="f"]'); ok('в разделе «Поля» видна', await p.evaluate(() => !$('lAtt').classList.contains('kh')));
  await p.evaluate(() => tab('H')); await p.waitForTimeout(100); const h = await p.textContent('#hAttF');
  ok('на «Сводке» строка с числом полей', /Полей, требующих внимания: \d из 3/.test(h), h);
  await p.click('#hAttF'); ok('строка ведёт на «Поля»', await p.evaluate(() => CUR === 'L'));
  await p.evaluate(() => { TK = []; D = D.filter((e) => e.f !== 'Северное'); save(); saveTK(); tab('L'); });
  ok('всё в порядке — так и написано', /Все 2 поля в порядке/.test(await p.textContent('#lAtt')));
  await p.evaluate(() => { setLang('kk'); tab('L'); }); ok('по-казахски', /Менің алқаптарым/.test(await p.textContent('#lAtt')));
  ok('без ошибок на странице', errs.length === 0, errs);
  await b.close(); web.close(); console.log(fails ? 'FAILED ' + fails : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
