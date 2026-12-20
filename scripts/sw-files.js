// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Which files the service worker keeps, and a name that changes with their contents.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';

export const cacheList = () => readdirSync('web', { recursive: true })
  .map(f => f.replaceAll('\\', '/'))
  .filter(f => f !== 'sw.js' && !f.split('/').some(p => p.startsWith('.')) && statSync('web/' + f).isFile())
  .sort();

export function cacheName() {
  const hash = createHash('sha256');
  for (const f of cacheList()) hash.update(f).update(readFileSync('web/' + f));
  return 'pocketlab-' + hash.digest('hex').slice(0, 12);
}
