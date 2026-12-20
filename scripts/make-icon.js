// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Draws web/icon-180.png (a terminal prompt ">_"), which iOS needs for the home screen.
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

const N = 180;
const near = (x, y, ax, ay, bx, by) => {
  const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
  return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) < 8;
};
const rows = [];
for (let y = 0; y < N; y++) {
  const row = [0];
  for (let x = 0; x < N; x++) {
    const ink = near(x, y, 42, 55, 80, 88) || near(x, y, 80, 88, 42, 121) || near(x, y, 95, 125, 138, 125);
    row.push(...(ink ? [143, 209, 143] : [12, 13, 16]));
  }
  rows.push(Buffer.from(row));
}
const chunk = (type, body) => {
  const data = Buffer.concat([Buffer.from(type), body]);
  const out = Buffer.alloc(data.length + 8);
  out.writeUInt32BE(body.length, 0);
  data.copy(out, 4);
  out.writeUInt32BE(crc32(data), data.length + 4);
  return out;
};
const header = Buffer.alloc(13);
header.writeUInt32BE(N, 0);
header.writeUInt32BE(N, 4);
header.set([8, 2, 0, 0, 0], 8);
writeFileSync('web/icon-180.png', Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0)),
]));
