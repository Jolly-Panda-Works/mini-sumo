import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = name => fs.readFileSync(`apps/client/src/locale/${name}.ts`, 'utf8');
const moduleUrl = source => 'data:text/javascript;base64,' + Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString('base64');
const faUrl = moduleUrl(source('fa'));
const artUrl = moduleUrl(source('art'));
for (const store of ['bazaar', 'myket', 'play']) {
  const indexUrl = moduleUrl(source('index').replace("'./fa'", JSON.stringify(faUrl))
    .replaceAll('import.meta.env.VITE_STORE', JSON.stringify(store)));
  const { text, persian, botName } = await import(indexUrl);
  assert.equal(persian, store !== 'play');
  if (!persian) {
    assert.equal(text('Settings'), 'Settings');
    assert.equal(text('PANDA COACH · 1 / 3'), 'PANDA COACH · 1 / 3');
    continue;
  }
  assert.equal(text('Settings'), 'تنظیمات');
  assert.equal(text('PANDA COACH · 1 / 3'), 'مربی پاندا · ۱ / ۳');
  assert.equal(text('Blue wins!'), 'Blue برنده شد!');
  assert.equal(text('Unlocks at level 3'), 'در سطح ۳ باز می‌شود');
  assert.equal(text('A new picture for 500 Sumo Coins. You have 200.'), 'تصویر تازه با ۵۰۰ سکهٔ سومو. موجودی تو: ۲۰۰.');
  assert.equal(text('Sakura for 1,500 Sumo Coins. You have 2,000.'), 'ساکورا با ۱,۵۰۰ سکهٔ سومو. موجودی تو: ۲,۰۰۰.');
  assert.equal(botName('Arash 3'), 'آرش ۳');
  assert.equal(text('YOUR HOME Â· 1 / 3'), 'خانهٔ تو · ۱ / ۳');
  assert.match(text("Let's play! Your first Rookie bout is a free one-on-one against a gentle bot. Your coach has your back â€” push your partner out!"), /^بازی کنیم!/);
  assert.match(text('This guided bout is already completed or not unlocked yet.'), /^این مسابقهٔ آموزشی/);
  const runtimeUrl = moduleUrl(source('jsx-runtime')
    .replace("'react/jsx-runtime'", JSON.stringify(pathToFileURL(require.resolve('react/jsx-runtime')).href))
    .replace("'./index'", JSON.stringify(indexUrl)).replace("'./art'", JSON.stringify(artUrl))
    .replaceAll('import.meta.env.BASE_URL', "'./'"));
  const { jsx, Fragment } = await import(runtimeUrl);
  assert.equal(jsx('span', { children: 'Settings' }).props.children, 'تنظیمات');
  assert.deepEqual(jsx('span', { children: [300, ' / ', 400] }).props.children, ['۳۰۰', ' / ', '۴۰۰']);
  assert.equal(jsx('span', { className: 'friend-code', children: 'ABC123' }).props.children, 'ABC123');
  assert.equal(jsx('span', { translate: 'no', children: 'Blue' }).props.children, 'Blue');
  assert.equal(jsx('input', { value: 'Blue', placeholder: 'Your name' }).props.value, 'Blue');
  assert.equal(jsx('input', { placeholder: 'Your name' }).props.placeholder, 'نام تو');
  assert.equal(jsx('span', { className: 'friend-code', children: 'Shop' }).props.children, 'Shop');
  assert.equal(jsx('span', { className: 'pu-frame__name', children: 'Iron Body' }).props.children, 'بدن آهنین');
  assert.equal(jsx(Fragment, { children: 'Settings' }).props.children, 'تنظیمات');
  const image = jsx('img', { src: './ui/btn-play.webp', width: 287, height: 91 });
  assert.equal(image.props.src, './locale/fa/ui/btn-play.svg');
  assert.equal(image.props.width, 287);
  assert.equal(image.props.height, 91);
}
const { artLabels } = await import(artUrl);
for (const asset of Object.keys(artLabels)) {
  const svg = fs.readFileSync(`apps/client/public/locale/fa/${asset}.svg`, 'utf8');
  assert.ok(svg.includes(artLabels[asset]), asset);
  assert.ok(svg.includes('<path transform='), `${asset}: outlined glyphs`);
  assert.ok(!svg.includes('data:font'), `${asset}: no duplicated font`);
}
console.log(`Persian display, dynamic messages, raw names/codes, both stores, English fallback and ${Object.keys(artLabels).length} offline graphics passed.`);
