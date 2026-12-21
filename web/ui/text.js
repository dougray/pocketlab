// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift

// What a browser would show of a simple page: the words, without the tags. The result is only ever set as text.
export function plainText(html) {
  let out = '';
  let inTag = false;
  for (const c of html) {
    if (c === '<') inTag = true;
    else if (c === '>' && inTag) inTag = false;
    else if (!inTag) out += c;
  }
  return out;
}

// The line under the banner when a lesson is finished.
export function celebration({ finished, total, hints, last }) {
  if (last) return `That is all ${total} lessons. You can set up, secure and fix a Linux server now.`;
  const how = hints ? 'You used a few hints, which is exactly what they are for.' : 'You did it without any hints.';
  return `${how} ${finished} of ${total} lessons done.`;
}
