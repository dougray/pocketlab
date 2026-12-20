// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Rewrites the file list and cache name in web/sw.js. Run after changing anything under web/.
import { readFileSync, writeFileSync } from 'node:fs';
import { cacheList, cacheName } from './sw-files.js';

const sw = readFileSync('web/sw.js', 'utf8')
  .replace(/const CACHE = '[^']*';/, `const CACHE = '${cacheName()}';`)
  .replace(/const FILES = \[[^\]]*\];/, `const FILES = [\n${cacheList().map(f => `  '${f}',`).join('\n').replace(/,$/, '')}\n];`);
writeFileSync('web/sw.js', sw);
