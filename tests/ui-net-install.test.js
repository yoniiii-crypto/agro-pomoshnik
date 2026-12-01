// Полоска «Нет интернета», карточка «Установить на телефон», сообщение о новой версии.
// Нужен Playwright. Запуск: NODE_PATH=$(npm root -g) node tests/ui-net-install.test.js
const { chromium } = require('playwright'); const fs = require('fs'), http = require('http'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
const web = http.createServer((rq, rs) => { const f = path.join(ROOT, decodeURIComponent(new URL(rq.url, 'http://x').pathname)); if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { rs.writeHead(404); return rs.end(); } rs.writeHead(200, { 'Content-Type': f.endsWith('.html') ? 'text/html; charset=utf-8' : 'text/javascript' }); fs.createReadStream(f).pipe(rs); });
let fails = 0; const ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + n + (!c && x !== undefined ? ' | ' + JSON.stringify(x) : '')); };
const seed = (n) => () => { if (localStorage.getItem('agro_onb_v1') == null) { localStorage.setItem('agro_onb_v1', '1');
  localStorage.setItem('agro_fields_v1', JSON.stringify({ 'Поле 1': 100 }));
  localStorage.setItem('agro_diary_v1', JSON.stringify(Array.from({ length: window.__N }, (_, i) => ({ id: i + 1, f: 'Поле 1', d: '2026-05-1' + i, o: 'Сев или посадка', cr: 'Яровая пшеница', c: 0, y: 0, p: '', n: '' })))); } };
(async () => {
  await new Promise((r) => web.listen(0, '127.0.0.1', r)); const APP = 'http://127.0.0.1:' + web.address().port + '/index.html';
  const b = await chromium.launch();
  const mk = async (n) => { const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
    await ctx.route(/open-meteo|workers\.dev/, (r) => r.abort()); await ctx.addInitScript('window.__N=' + n + ';(' + seed(n).toString() + ')()');
    const p = await ctx.newPage(); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message)); await p.goto(APP); await p.waitForTimeout(400); return [ctx, p]; };
  let [ctx, p] = await mk(5);
  ok('при связи полоски не видно', await p.evaluate(() => getComputedStyle($('netB')).transform !== 'none' && /hidden/.test($('netB').className)));
  await ctx.setOffline(true); await p.waitForTimeout(100);
  ok('без связи — «Нет интернета…»', /Нет интернета\. Записи сохраняются/.test(await p.textContent('#netB')) && !/hidden/.test(await p.getAttribute('#netB', 'class')));
  await p.screenshot({ path: require('os').tmpdir() + '/shot_offline.png' });
  await ctx.setOffline(false); await p.waitForTimeout(100);
  ok('связь вернулась — «Интернет снова есть»', /Интернет снова есть/.test(await p.textContent('#netB')));
  await p.waitForTimeout(2700); ok('и полоска прячется', /hidden/.test(await p.getAttribute('#netB', 'class')));
  await p.evaluate(() => setLang('kk')); await ctx.setOffline(true); await p.waitForTimeout(100);
  ok('по-казахски', /Интернет жоқ/.test(await p.textContent('#netB'))); await ctx.setOffline(false); await p.evaluate(() => setLang('ru'));
  // установка: имитируем событие браузера
  await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => { window.__pr = 1; }; e.userChoice = Promise.resolve({ outcome: 'dismissed' }); window.dispatchEvent(e); });
  await p.waitForSelector('#insC', { timeout: 3000 }).catch(() => {});
  ok('карточка «Установите Alqap» появилась', /Установите Alqap на телефон/.test((await p.textContent('#insC').catch(() => '')) || ''));
  await p.screenshot({ path: require('os').tmpdir() + '/shot_install.png' });
  await p.click('#insY'); await p.waitForTimeout(100);
  ok('«Установить» вызывает окно браузера, отказ откладывает на 30 дней', await p.evaluate(() => window.__pr === 1 && !$('insC') && +localStorage.getItem('agro_install_v1') > 0));
  await p.evaluate(() => installCard()); ok('после отказа карточка не повторяется', !(await p.$('#insC')));
  await p.evaluate(() => { localStorage.removeItem('agro_install_v1'); const e = new Event('beforeinstallprompt'); e.prompt = () => {}; window.dispatchEvent(e); }); await p.waitForTimeout(1700);
  await p.click('#insL'); ok('«Не сейчас» закрывает и запоминает', !(await p.$('#insC')) && +(await p.evaluate(() => localStorage.getItem('agro_install_v1'))) > 0);
  await p.evaluate(() => window.dispatchEvent(new Event('appinstalled'))); ok('после установки — сообщение и больше не спрашиваем', /установлен/.test(await p.textContent('#toastT')) && (await p.evaluate(() => localStorage.getItem('agro_install_v1'))) === '-1');
  ok('ошибок нет', p.errs.length === 0, p.errs); await ctx.close();
  [ctx, p] = await mk(1);
  await p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = () => {}; window.dispatchEvent(e); }); await p.waitForTimeout(1700);
  ok('новичку с 1 записью карточку не показываем', !(await p.$('#insC')));
  await p.evaluate(() => loadDemo && 0); ok('ошибок нет (2)', p.errs.length === 0, p.errs); await ctx.close();
  console.log(fails ? 'FAILED ' + fails : 'ALL OK'); await b.close(); web.close();
})();
