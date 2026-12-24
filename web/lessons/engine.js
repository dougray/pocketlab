// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Runs a lesson: after every command, moves past each step the server now satisfies.
import { World } from '../sim/world.js';
import { reaches } from '../sim/commands/net.js';

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lockedOut(world) {
  const { server, laptop } = world;
  const ssh = server.services.ssh;
  if (!reaches(server, 22, laptop.address)) return true;
  return Boolean(ssh && ssh.passwords === false && !laptop.fs.exists('/home/you/.ssh/id_ed25519.pub'));
}

export class LessonRun {
  constructor(lesson, { seed }) {
    this.lesson = lesson;
    this.seed = seed;
    this.step = 0;
    this.asking = false;
    this.hintsUsed = 0;
    this.why = '';
    this.world = new World({ seed });
    const rng = random(seed);
    const pick = list => list[Math.floor(rng() * list.length)];
    this.vars = lesson.setup(this.world, pick);
    // whatever preparing the lesson typed is not the learner's history
    this.world.log = [];
    for (const stack of Object.values(this.world.screens)) for (const session of stack) session.history = [];
  }

  get done() { return this.step >= this.lesson.steps.length; }
  get current() { return this.lesson.steps[this.step]; }
  task() { return this.done ? '' : this.current.task(this.vars); }
  question() { return this.asking ? this.current.question.ask(this.vars) : ''; }

  hint() {
    if (this.done) return '';
    const rescue = lockedOut(this.world)
      ? "You are locked out over SSH, as you would be for real. Switch to the server's own screen and keyboard and put it right there. "
      : '';
    return rescue + this.current.hint(this.vars);
  }

  advance() {
    this.why = this.current.why;
    this.step += 1;
    this.asking = false;
  }

  after() {
    const before = this.step;
    for (;;) {
      if (this.done) break;
      // a question about something that has gone can no longer be answered, so it is dropped
      const moot = Boolean(this.current.question?.moot?.(this.world, this.vars));
      if (this.asking) {
        if (!moot) break;
        this.advance();
      } else {
        if (!this.current.check(this.world, this.vars)) break;
        if (this.current.question && !moot) this.asking = true;
        else this.advance();
      }
    }
    return this.step !== before;
  }

  answer(text) {
    if (!this.asking || !this.current.question.accept(text.trim().toLowerCase(), this.vars, this.world)) return false;
    this.advance();
    this.after();
    return true;
  }

  toJSON() {
    const { seed, step, asking, hintsUsed, why, world } = this;
    return { id: this.lesson.id, seed, step, asking, hintsUsed, why, world };
  }

  static from(json, lesson) {
    const run = new LessonRun(lesson, { seed: json.seed });
    run.step = json.step;
    run.asking = json.asking;
    run.hintsUsed = json.hintsUsed;
    run.why = json.why;
    run.world = World.from(json.world);
    return run;
  }
}
