'use strict';

// Тесты карманного набора (index.html):
// 1) страница автономна — нет внешних ресурсов и сетевых запросов;
// 2) ядро (script#core): пароли, даты, конвертер единиц, проценты и НДС, форматирование чисел.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const HTML_PATH = path.join(__dirname, '..', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

function loadCore() {
  const m = /<script id="core">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'В HTML должен быть <script id="core">');
  const sandbox = { module: { exports: {} }, crypto: webcrypto };
  vm.runInNewContext(m[1], sandbox, { filename: 'karmanny-nabor-core.js' });
  return sandbox.module.exports;
}

const core = loadCore();

function close(a, b, eps) {
  assert.ok(Math.abs(a - b) <= (eps || 1e-9), 'ожидалось ' + b + ', получено ' + a);
}

test('HTML: базовая разметка и русский язык страницы', () => {
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="ru"/);
  assert.match(html, /<meta charset="utf-8">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /<script id="core">/);
  assert.match(html, /data-theme="dark"/);
});

test('HTML: автономность — нет внешних ресурсов, ссылок и сетевых запросов', () => {
  assert.doesNotMatch(html, /https?:\/\//i, 'в файле не должно быть внешних URL');
  assert.doesNotMatch(html, /<script[^>]+\bsrc\s*=/i, 'внешний скрипт');
  assert.doesNotMatch(html, /<link[^>]+\bhref\s*=/i, 'внешняя таблица стилей или шрифт');
  assert.doesNotMatch(html, /@import\s/i, '@import');
  assert.doesNotMatch(html, /url\(\s*['"]?https?:\/\//i, 'внешний url()');
  assert.doesNotMatch(html, /\bfetch\s*\(/, 'fetch()');
  assert.doesNotMatch(html, /\bXMLHttpRequest\b/, 'XMLHttpRequest');
  assert.doesNotMatch(html, /sendBeacon\s*\(/, 'sendBeacon()');
  assert.doesNotMatch(html, /<iframe\b/i, 'iframe');
});

test('Пароли: длина и все включённые классы символов', () => {
  const opts = { length: 24, lower: true, upper: true, digits: true, symbols: true };
  for (let i = 0; i < 100; i++) {
    const pw = core.generatePassword(opts);
    assert.equal(pw.length, 24);
    assert.match(pw, /[a-z]/);
    assert.match(pw, /[A-Z]/);
    assert.match(pw, /[0-9]/);
    assert.match(pw, /[!@#$%^&*()\-_=+\[\]{};:,.?]/);
  }
});

test('Пароли: «исключить похожие» убирает 0, O, o, I, l, 1, |', () => {
  const opts = { length: 40, lower: true, upper: true, digits: true, symbols: true, excludeSimilar: true };
  for (let i = 0; i < 100; i++) {
    const pw = core.generatePassword(opts);
    assert.equal(pw.length, 40);
    assert.doesNotMatch(pw, /[0OoIl1|]/);
  }
});

test('Пароли: при короткой длине все классы всё равно представлены', () => {
  const pw = core.generatePassword({ length: 4, lower: true, upper: true, digits: true, symbols: true });
  assert.equal(pw.length, 4);
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[A-Z]/);
  assert.match(pw, /[0-9]/);
  assert.match(pw, /[!@#$%^&*()\-_=+\[\]{};:,.?]/);
});

test('Пароли: длина ограничена допустимым диапазоном, без классов — строчные и цифры', () => {
  assert.equal(core.generatePassword({ length: 2, lower: true }).length, 4);
  assert.equal(core.generatePassword({ length: 500, lower: true }).length, 128);
  const pw = core.generatePassword({ length: 16 });
  assert.match(pw, /[a-z]/);
  assert.match(pw, /[0-9]/);
  assert.doesNotMatch(pw, /[A-Z]/);
});

test('Пароли: энтропия и оценка надёжности', () => {
  assert.ok(core.passwordEntropy(16, { lower: true, upper: true, digits: true, symbols: true }) > 90);
  assert.equal(core.passwordStrength(30).level, 1);
  assert.equal(core.passwordStrength(50).level, 2);
  assert.equal(core.passwordStrength(70).level, 3);
  assert.equal(core.passwordStrength(100).level, 4);
  assert.equal(core.passwordStrength(100).label, 'Очень надёжный');
  assert.equal(core.poolFor({ lower: true }).length, 26);
  assert.ok(core.poolFor({ lower: true, excludeSimilar: true }).length < 26);
});

test('Даты: прибавление и разница дней через границы месяцев и лет', () => {
  assert.equal(core.addDays('2026-12-26', 5), '2026-12-31');
  assert.equal(core.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(core.addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(core.addDays('2024-03-01', -1), '2024-02-29');
  assert.equal(core.addDays('2026-13-01', 5), null);
  assert.equal(core.diffDays('2026-12-26', '2026-12-31'), 5);
  assert.equal(core.diffDays('2026-12-31', '2026-12-26'), -5);
  assert.equal(core.diffDays('2026-12-26', '2027-12-26'), 365);
  assert.equal(core.parseISODate('2026-02-30'), null);
});

test('Даты: день недели, русский формат и рабочие дни', () => {
  assert.equal(core.weekdayOf('2026-12-26'), 'суббота');
  assert.equal(core.weekdayOf('2026-12-28'), 'понедельник');
  assert.equal(core.formatRuDate('2026-12-26'), '26.12.2026');
  // 28.12.2026 (пн) → 01.01.2027 (пт): рабочие дни в интервале (a, b] — вт, ср, чт, пт = 4
  assert.equal(core.workdaysBetween('2026-12-28', '2027-01-01'), 4);
  assert.equal(core.workdaysBetween('2027-01-01', '2026-12-28'), -4);
  assert.equal(core.workdaysBetween('2026-12-26', '2026-12-27'), 0);
  assert.equal(core.workdaysBetween('2026-12-26', '2026-12-26'), 0);
});

test('Конвертер: длина, масса, площадь, объём, скорость, время, данные', () => {
  close(core.convertUnits('length', 'km', 'm', 1), 1000);
  close(core.convertUnits('length', 'm', 'cm', 1), 100);
  close(core.convertUnits('length', 'in', 'cm', 1), 2.54);
  close(core.convertUnits('mass', 'kg', 'g', 1), 1000);
  close(core.convertUnits('mass', 't', 'kg', 2), 2000);
  close(core.convertUnits('area', 'ha', 'm2', 1), 10000);
  close(core.convertUnits('area', 'sotka', 'm2', 1), 100);
  close(core.convertUnits('volume', 'l', 'ml', 1), 1000);
  close(core.convertUnits('volume', 'm3', 'l', 1), 1000);
  close(core.convertUnits('speed', 'kmh', 'mps', 36), 10);
  close(core.convertUnits('time', 'h', 'min', 1), 60);
  close(core.convertUnits('time', 'day', 'h', 1), 24);
  close(core.convertUnits('data', 'kb', 'byte', 1), 1024);
  close(core.convertUnits('data', 'mb', 'kb', 1), 1024);
  close(core.convertUnits('data', 'gb', 'mb', 1), 1024);
  assert.ok(Number.isNaN(core.convertUnits('length', 'km', 'm', 'abc')));
  assert.ok(Number.isNaN(core.convertUnits('нет-такой', 'km', 'm', 1)));
});

test('Конвертер: температура', () => {
  close(core.convertUnits('temperature', 'c', 'f', 0), 32);
  close(core.convertUnits('temperature', 'f', 'c', 212), 100);
  close(core.convertUnits('temperature', 'c', 'k', 100), 373.15);
  close(core.convertUnits('temperature', 'k', 'c', 273.15), 0);
  close(core.convertUnits('temperature', 'f', 'k', 32), 273.15);
  close(core.convertUnits('temperature', 'c', 'c', 25), 25);
});

test('Проценты: базовые расчёты', () => {
  close(core.percentOf(1500, 13), 195);
  close(core.whatPercent(195, 1500), 13);
  close(core.addPercent(1000, 22), 1220);
  close(core.subPercent(1000, 22), 780);
  close(core.discount(2000, 15), 1700);
  assert.ok(Number.isNaN(core.whatPercent(1, 0)));
});

test('НДС: начисление и выделение для ставок 22%, 10%, 5%, 7%', () => {
  close(core.vatAdd(1000, 22), 1220);
  close(core.vatAdd(1000, 10), 1100);
  close(core.vatAdd(1000, 5), 1050);
  close(core.vatAdd(1000, 7), 1070);
  const ex = core.vatExtract(1220, 22);
  close(ex.vat, 220);
  close(ex.net, 1000);
  close(ex.gross, 1220);
});

test('formatNumber: пробелы между разрядами, запятая, обрезка нулей', () => {
  assert.equal(core.formatNumber(1234567.891, 2), '1\u00A0234\u00A0567,89');
  assert.equal(core.formatNumber(1000), '1\u00A0000');
  assert.equal(core.formatNumber(0.5, 4), '0,5');
  assert.equal(core.formatNumber(-1234.5, 2), '-1\u00A0234,5');
  assert.equal(core.formatNumber(NaN), '');
});

test('plural: русские формы слова «день»', () => {
  assert.equal(core.plural(1, 'день', 'дня', 'дней'), 'день');
  assert.equal(core.plural(2, 'день', 'дня', 'дней'), 'дня');
  assert.equal(core.plural(5, 'день', 'дня', 'дней'), 'дней');
  assert.equal(core.plural(11, 'день', 'дня', 'дней'), 'дней');
  assert.equal(core.plural(21, 'день', 'дня', 'дней'), 'день');
  assert.equal(core.plural(0, 'день', 'дня', 'дней'), 'дней');
});
