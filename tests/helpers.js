// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { World } from '../web/sim/world.js';

// A world plus shortcuts: con() types on the server's own screen, lap() on the laptop.
export function setup(seed = 1) {
  const world = new World({ seed });
  const on = screen => (...lines) => lines.map(line => world.run(screen, line)).pop();
  return { world, con: on('console'), lap: on('laptop') };
}
