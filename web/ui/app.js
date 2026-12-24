// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// The page. Everything typed or printed is set with textContent or value, never as markup.
import { LessonRun } from '../lessons/engine.js';
import { LESSONS } from '../lessons/index.js';
import { loadProgress, saveProgress, needsWelcome } from './storage.js';
import { plainText, celebration } from './text.js';

const $ = id => document.getElementById(id);
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

let store = null;
try { store = window.localStorage; } catch { /* storage is blocked; loadProgress says so */ }
const loaded = loadProgress(store);
const data = loaded.data;

// one line under each title on the lesson list
const ABOUT = {
  lesson1: 'Find your way: pwd, ls, cd, cat',
  lesson2: 'Make, copy, rename and remove',
  lesson3: 'Who you are, and acting as root',
  lesson4: 'Who may read, write and run',
  lesson5: 'Get a web server with apt',
  lesson6: 'Start, stop, enable and read logs',
  lesson7: 'SSH, keys and no more passwords',
  lesson8: 'Publish a page behind a firewall',
  lesson9: 'Three faults. Find and fix them',
  lesson10: 'Run a script on a timer with cron',
  lesson11: 'Pack, check and restore a backup',
  lesson12: 'Read the logs to find out why',
  lesson13: 'Upgrade safely, then restart',
  lesson14: 'Find what filled it',
  lesson15: 'Close what should not be open',
  lesson16: 'Remove every way they had in',
  lesson17: 'Keep a copy on another machine',
  lesson18: 'Find what is busy, and stop it',
  lesson19: 'Have a crashed service come back',
};

let run = null;
let screen = 'console';
let transcripts;
let back = 0; // how far Up has gone into history
let editing = null;

function warn(text) {
  $('warning').textContent = text;
  $('warning').hidden = !text;
}

function save() {
  if (run) data.runs[run.lesson.id] = run.toJSON();
  if (!saveProgress(store, data) && !loaded.warning) warn('Progress could not be saved on this phone.');
}

function menu() {
  run = null;
  $('welcome').hidden = true;
  $('menu').hidden = false;
  $('lesson').hidden = true;
  $('back').hidden = true;
  closeSettings();
  document.body.classList.add('home');
  const finished = LESSONS.filter(lesson => data.done[lesson.id]).length;
  $('overall').max = LESSONS.length;
  $('overall').value = finished;
  $('overallText').textContent = `${finished} of ${LESSONS.length} lessons done`;
  $('lessons').replaceChildren(...LESSONS.map((lesson, i) => {
    const done = data.done[lesson.id];
    const state = done ? 'done' : data.runs[lesson.id] ? 'started' : 'new';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'card ' + state;
    const words = make('span', '');
    words.className = 'words';
    words.append(make('strong', lesson.title), make('small', ABOUT[lesson.id]));
    const number = make('span', done ? '✓' : String(i + 1));
    number.className = 'number';
    const mark = make('span', done ? (done.hints ? 'done, with hints' : 'done') : state === 'started' ? 'started' : '');
    mark.className = 'mark';
    button.append(number, words, mark);
    button.addEventListener('click', () => open(lesson));
    const item = document.createElement('li');
    item.append(button);
    return item;
  }));
}

function open(lesson, { fresh = false } = {}) {
  run = null;
  const saved = data.runs[lesson.id];
  if (saved && !fresh) {
    try {
      run = LessonRun.from(saved, lesson);
      run.task();
      run.world.prompt('console');
      run.world.prompt('laptop');
    } catch {
      run = null;
      warn('That lesson’s saved progress could not be read, so it starts again.');
    }
  }
  run = run ?? new LessonRun(lesson, { seed: 1 + Math.floor(Math.random() * 1e9) });
  screen = lesson.screen;
  transcripts = { console: '', laptop: '' };
  closeSettings();
  $('welcome').hidden = true;
  document.body.classList.remove('home');
  $('menu').hidden = true;
  $('lesson').hidden = false;
  $('back').hidden = false;
  $('hint').hidden = true;
  $('celebrate').classList.remove('play');
  $('visitResult').hidden = true;
  $('wrong').hidden = true;
  $('answer').value = '';
  $('input').value = '';
  $('input').classList.remove('secret');
  save();
  show();
  window.scrollTo(0, 0);
}

function show() {
  const total = run.lesson.steps.length;
  $('title').textContent = run.lesson.title;
  $('count').textContent = run.done ? 'Finished' : `Step ${run.step + 1} of ${total}`;
  $('steps').max = total;
  $('steps').value = run.step;
  $('lesson').classList.toggle('finished', run.done);
  $('celebrate').hidden = !run.done;
  if (!run.done) $('celebrate').classList.remove('play');
  else $('celebrateText').textContent = celebration({ finished: LESSONS.filter(l => data.done[l.id]).length, total: LESSONS.length, hints: run.hintsUsed > 0, last: LESSONS.indexOf(run.lesson) === LESSONS.length - 1 });
  $('machine').textContent = run.world.session(screen).machine === 'server' ? 'pocket · the server' : 'laptop · your computer';
  $('why').textContent = run.why;
  $('why').hidden = !run.why;
  $('task').textContent = run.done
    ? 'Well done. Move on, or keep exploring the server.'
    : run.task();
  $('question').hidden = !run.asking;
  $('ask').textContent = run.question();
  $('hintButton').hidden = run.done;
  const index = LESSONS.indexOf(run.lesson);
  $('next').hidden = !run.done || index === LESSONS.length - 1;
  for (const name of ['console', 'laptop']) $(name).setAttribute('aria-pressed', String(name === screen));
  $('output').textContent = transcripts[screen];
  $('output').scrollTop = $('output').scrollHeight;
  $('prompt').textContent = run.world.prompt(screen) || '>';
}

function progressed() {
  if (run.done && !data.done[run.lesson.id]) {
    data.done[run.lesson.id] = { hints: run.hintsUsed > 0 };
    $('celebrate').classList.add('play'); // only the moment it is finished, not when reopened
  }
  $('hint').hidden = true;
}

function print(text) {
  transcripts[screen] = (transcripts[screen] + text + '\n').slice(-20000);
}

function send(line) {
  const session = run.world.session(screen);
  const answering = session.pending;
  const prompt = run.world.prompt(screen) || transcripts[screen].split('\n').filter(Boolean).pop() || '';
  const result = run.world.run(screen, line);
  if (answering) {
    if (!answering.secret) transcripts[screen] = transcripts[screen].replace(/\n$/, ' ' + line + '\n');
  } else {
    print(prompt + line);
  }
  if (result.clear) transcripts[screen] = '';
  if (result.out) print(result.out);
  $('input').classList.toggle('secret', Boolean(result.secret));
  back = 0;
  if (run.after()) progressed();
  if (result.edit) openEditor(result.edit);
  save();
  show();
}

function openEditor({ path, text }) {
  editing = path;
  $('editorName').textContent = 'nano: ' + path;
  $('editorText').value = text;
  $('editorMessage').textContent = '';
  $('editor').hidden = false;
  $('editorText').focus();
}

function key(name) {
  const input = $('input');
  if (name === 'Tab') {
    if (input.classList.contains('secret')) return;
    const found = run.world.complete(screen, input.value);
    if (found.length === 1) input.value = found[0] + (found[0].endsWith('/') ? '' : ' ');
    else if (found.length > 1) {
      print(found.map(f => f.split(' ').pop()).join('  '));
      show();
    }
  } else if (name === 'Up') {
    const { history } = run.world.session(screen);
    if (!history.length || input.classList.contains('secret')) return;
    back = Math.min(back + 1, history.length);
    input.value = history[history.length - back];
  } else {
    const at = input.selectionStart ?? input.value.length;
    input.value = input.value.slice(0, at) + name + input.value.slice(input.selectionEnd ?? at);
    input.setSelectionRange(at + 1, at + 1);
  }
  input.focus();
}

$('keys').replaceChildren(...['Tab', 'Up', '/', '-', '.', '~', '|', '>'].map(name => {
  const button = make('button', name);
  button.type = 'button';
  // keep the phone keyboard open
  button.addEventListener('pointerdown', event => event.preventDefault());
  button.addEventListener('click', () => key(name));
  return button;
}));

$('line').addEventListener('submit', event => {
  event.preventDefault();
  const line = $('input').value;
  $('input').value = '';
  send(line);
});
// once the phone keyboard is up, bring the command line clear of it
$('input').addEventListener('focus', () => {
  setTimeout(() => $('line').scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
});
$('input').addEventListener('keydown', event => {
  if (event.key === 'Tab' && $('input').value) { event.preventDefault(); key('Tab'); }
  if (event.key === 'ArrowUp') { event.preventDefault(); key('Up'); }
});
$('question').addEventListener('submit', event => {
  event.preventDefault();
  const right = run.answer($('answer').value);
  $('wrong').hidden = right;
  if (right) {
    $('answer').value = '';
    progressed();
  }
  save();
  show();
});
$('hintButton').addEventListener('click', () => {
  if ($('hint').hidden) run.hintsUsed += 1;
  $('hint').textContent = run.hint();
  $('hint').hidden = false;
  save();
});
$('restart').addEventListener('click', () => {
  if (window.confirm('Start this lesson again from the beginning?')) open(run.lesson, { fresh: true });
});
$('next').addEventListener('click', () => open(LESSONS[LESSONS.indexOf(run.lesson) + 1]));
$('back').addEventListener('click', menu);
for (const name of ['console', 'laptop']) {
  $(name).addEventListener('click', () => {
    screen = name;
    back = 0;
    $('input').value = '';
    $('input').classList.toggle('secret', Boolean(run.world.session(screen).pending?.secret));
    show();
  });
}
$('visit').addEventListener('click', () => {
  const got = run.world.visit({ log: true });
  const why = {
    timeout: 'The browser waits, then gives up: the connection timed out.',
    refused: 'The browser says: connection refused.',
    forbidden: 'The page says: 403 Forbidden.',
    missing: 'The page says: 404 Not Found.',
  };
  $('visitResult').textContent = got.ok ? 'The laptop’s browser shows:\n' + plainText(got.body) : why[got.reason];
  $('visitResult').hidden = false;
});
$('editorSave').addEventListener('click', () => {
  const result = run.world.save(screen, editing, $('editorText').value);
  $('editorMessage').textContent = result.exit ? result.out : 'Saved.';
  if (run.after()) progressed();
  save();
  show();
});
$('editorClose').addEventListener('click', () => {
  $('editor').hidden = true;
  $('input').focus();
});

function showTheme() {
  for (const button of $('settings').querySelectorAll('[data-choice]')) {
    button.setAttribute('aria-pressed', String(button.dataset.choice === window.pocketlabTheme.get()));
  }
}
for (const button of $('settings').querySelectorAll('[data-choice]')) {
  button.addEventListener('click', () => {
    window.pocketlabTheme.set(button.dataset.choice);
    showTheme();
  });
}
$('settingsButton').addEventListener('click', () => {
  $('settings').hidden = !$('settings').hidden;
  $('settingsButton').setAttribute('aria-expanded', String(!$('settings').hidden));
});

function closeSettings() {
  $('settings').hidden = true;
  $('settingsButton').setAttribute('aria-expanded', 'false');
}

function welcomed() {
  data.welcomed = true;
  saveProgress(store, data);
}
$('welcomeStart').addEventListener('click', () => { welcomed(); open(LESSONS[0]); });
$('welcomeSkip').addEventListener('click', () => { welcomed(); menu(); });

showTheme();
warn(loaded.warning);
menu();
if (needsWelcome(data)) {
  $('welcome').hidden = false;
  $('menu').hidden = true;
}
if ('serviceWorker' in navigator) {
  // a new version has taken over: reload once so this visit already shows it (progress is saved)
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener('controllerchange', () => window.location.reload(), { once: true });
  }
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
