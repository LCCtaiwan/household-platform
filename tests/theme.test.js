const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {ROOT} = require('./helpers/gas-env');
const css = fs.readFileSync(ROOT + '/src/Styles.html', 'utf8');
const colors = Object.fromEntries([...css.matchAll(/--([\w-]+):\s*#([a-f0-9]{6});/gi)].map(match => [match[1], match[2]]));
function luminance(hex) {
  const values = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return values.reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);
}
function contrast(foreground, background) {
  const a = luminance(colors[foreground]), b = luminance(colors[background]);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}
// 淡底錯誤與狀態文字使用同族深色；次要字只用在白底、米白底與可讀的淡黃底。
test('theme text token pairs meet 4.5:1 including primary buttons and pale status cards', () => {
  for (const [foreground, background] of [
    ['ink', 'paper'], ['ink', 'card'], ['muted', 'paper'], ['muted', 'card'],
    ['accent-ink', 'accent'], ['card', 'accent-pressed'], ['accent-text', 'accent-pale'],
    ['danger-ink', 'danger-pale'], ['warn-ink', 'warn-pale'], ['info-ink', 'info-pale'], ['ok-ink', 'ok-pale'],
    ['coral-ink', 'coral'], ['yellow-ink', 'yellow'], ['mint-ink', 'mint'], ['lavender-ink', 'lavender'],
    ['on-dark', 'ink'], ['paper', 'ink'], ['yellow', 'ink'], ['ink', 'yellow'],
    ['muted', 'warn-pale']
  ]) assert.ok(contrast(foreground, background) >= 4.5, `${foreground}/${background}: ${contrast(foreground, background)}`);
});

test('theme has only allowed external font URLs, reduced-motion animations and focus rules', () => {
  for (const match of css.matchAll(/url\(['"]?(https?:\/\/[^)'"\s]+)/g)) assert.ok(['fonts.googleapis.com', 'fonts.gstatic.com'].includes(new URL(match[1]).hostname));
  assert.match(css, /prefers-reduced-motion:\s*no-preference/);
  assert.match(css, /:focus-visible/);
  assert.ok(!/opacity:\s*0(?:;|\s|\})/.test(css));
  assert.match(css, /min-height:\s*48px/);
  assert.match(css, /font-size:\s*17px/);
});
