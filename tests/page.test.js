// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; manifest-src 'self'; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'";
const all = readdirSync('web', { recursive: true }).filter(f => /\.(js|html|css)$/.test(f)).map(f => ['web/' + f, readFileSync('web/' + f, 'utf8')]);

test('the page has the strict policy and nothing inline', () => {
  const html = readFileSync('web/index.html', 'utf8');
  assert.ok(html.includes(`content="${CSP}"`));
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/);
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=/);
});

test('text never becomes markup and nothing is fetched from elsewhere', () => {
  for (const [name, text] of all) {
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, name);
    if (!name.includes('/sim/') && !name.includes('/lessons/')) assert.doesNotMatch(text, /https?:\/\//, name);
  }
});

test('the extra keys sit above the command line, clear of the phone keyboard', () => {
  const html = readFileSync('web/index.html', 'utf8');
  assert.ok(html.indexOf('id="keys"') < html.indexOf('id="line"'));
});

test('the command line is given room to scroll clear of the phone keyboard', () => {
  assert.match(readFileSync('web/style.css', 'utf8'), /#line \{[^}]*scroll-margin-bottom/);
  assert.match(readFileSync('web/ui/app.js', 'utf8'), /addEventListener\('focus'[\s\S]{0,200}scrollIntoView/);
});

test('the welcome and the celebration are on the page, and quiet for people who ask for less motion', () => {
  const html = readFileSync('web/index.html', 'utf8');
  for (const id of ['welcome', 'welcomeStart', 'welcomeSkip', 'celebrate', 'celebrateText']) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(readFileSync('web/style.css', 'utf8'), /prefers-reduced-motion: reduce\)[^\n]*#celebrate/);
});

test('opening a lesson from the welcome hides the welcome', () => {
  assert.match(readFileSync('web/ui/app.js', 'utf8'), /function open\([\s\S]*?\$\('welcome'\)\.hidden = true;[\s\S]*?function show/);
});
