# Pocketlab v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web app where someone new to Linux sets up and secures a pretend server, including SSH, on an old phone.

**Architecture:** A pure JavaScript simulation (`web/sim/`) with no page access, lessons as data that check the simulation's state (`web/lessons/`), and a thin page (`web/ui/`) over both. Static files, served by GitHub Pages, cached by a service worker.

**Tech Stack:** HTML, CSS, JavaScript ES modules; `node:test` and `node:assert` for tests (nothing from npm); Bash scan scripts; GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-19-pocketlab-design.md`

## Global Constraints
- No third-party libraries, fonts, scripts, actions or scanners. No `package.json` dependencies, no build step.
- Licence AGPL-3.0-only; every source file starts with `SPDX-License-Identifier: AGPL-3.0-only` and `Copyright (C) 2026 dugcanlift`.
- Browsers: Safari on iOS 15+, Chrome on Android 9+. No syntax or API newer than those.
- Width 320 px must work; light and dark follow the system.
- CSP on the page: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; manifest-src 'self'; connect-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'`. Text reaches the page only via `textContent`/`value`.
- Nothing typed or saved leaves the phone. Typed passwords are never stored verbatim.
- Pretend hosts: server `pocket`, laptop `laptop`. Pretend addresses only from `192.0.2.0/24`, plus `127.0.0.1` and `0.0.0.0`.
- Unknown command or option prints exactly `Pocketlab does not pretend that yet: <what>`, exit 127 (command) or 2 (option).
- Debian wording and paths. Commits as `dugcanlift <7993438+dougray@users.noreply.github.com>`.
- Nothing is pushed until dugcanlift asks; every GitHub push is scrubbed first.

## Review Focus
1. Phone keyboards send curly quotes, long dashes or a capital first letter: quotes and dashes are accepted as plain ones; a capital gets "Linux cares about capitals".
2. Saved progress is corrupt, from an older version, or storage is blocked (private browsing): the app starts fresh, says so, and works.
3. The learner does a later step's work early or in another order: the step completes anyway.
4. Destructive input (`rm -rf /`, deleting their own home, removing their only sudo user): behaves like Linux or refuses with a reason, and "start over" always recovers.
5. A new version is published while an old one is cached: the next online visit gets the new one, never a mix of files.

## File map
| File | Job |
|---|---|
| `web/sim/fs.js` | files, directories, owners, modes |
| `web/sim/users.js` | users, groups, sudo |
| `web/sim/shell.js` | split a line, dispatch, prompts, completion |
| `web/sim/commands/{files,users,packages,services,net,ssh}.js` | one group of commands each |
| `web/sim/world.js` | two machines, sessions, snapshot and restore |
| `web/lessons/engine.js`, `web/lessons/lesson1.js` … `lesson9.js` | step checking; one lesson per file |
| `web/ui/{app,terminal,keys,editor,storage}.js`, `web/index.html`, `web/style.css` | the page |
| `web/sw.js`, `web/manifest.webmanifest`, `web/icon.svg` | offline and home screen |
| `scripts/scan-{secrets,identifiers,dependencies}.sh`, `scripts/lib-scan.sh`, `scripts/test-scans.sh` | CI scans, from Androx |
| `.github/workflows/ci.yml` | test, scans, codeql, deploy |
| `tests/*.test.js`, `test.sh` | `node --test tests/` |

---

### Task 1: Project skeleton, scans and CI
**Files:** Create `test.sh`, `scripts/*`, `.github/workflows/ci.yml`, `tests/headers.test.js`.
**Produces:** `./test.sh` runs every test; `scripts/test-scans.sh` proves each scan catches a planted sample.

- [ ] Write `tests/headers.test.js`: every `.js`, `.sh`, `.css`, `.html`, `.yml` file tracked by git has both header lines; no `package.json` lists dependencies.
- [ ] Copy the scan scripts and `test-scans.sh` from `~/androx/scripts`; add `192.0.2.` to the identifier scan's allowed addresses and a test case that another public address is still caught.
- [ ] Write `ci.yml`: `permissions: contents: read`; job `test` (`./test.sh`), `scans` (test-scans then the three), `codeql` (`languages: javascript-typescript`, `security-events: write`). Reuse the SHA pins in `~/androx/.github/workflows/ci.yml`.
- [ ] Run `./test.sh && scripts/test-scans.sh`; expect all pass. Commit `chore: tests, scans and CI`.

### Task 2: Filesystem, users and permissions
**Files:** `web/sim/fs.js`, `web/sim/users.js`; `tests/fs.test.js`.
**Produces:**
- `new FileSystem()`; `stat(path, actor) → {type:'file'|'dir', owner, group, mode, size}`; `list(dir, actor) → string[]`; `read(path, actor) → string`; `write(path, text, actor, {append})`; `mkdir(path, actor)`; `remove(path, actor, {recursive})`; `copy(from, to, actor)`; `move(from, to, actor)`; `chmod(path, mode, actor)`; `chown(path, owner, group, actor)`; `resolve(path, cwd, home) → absolute`; `toJSON()` / `FileSystem.from(json)`.
- Failures throw `SimError(code, message)` with codes `ENOENT EACCES EEXIST ENOTDIR EISDIR ENOTEMPTY EPERM`.
- `actor = {name, groups: string[]}`; `root` passes every check.
- `new Users()`; `add(name)`, `remove(name)`, `addToGroup(name, group)`, `actor(name)`, `setPassword(name, typed)`, `checkPassword(name, typed)`, `canSudo(name)`.

- [ ] Tests: a user without `x` on a directory gets `EACCES` reading inside it; `0600` file of another user is unreadable and root reads it; `..` resolves and never leaves `/`; `JSON.stringify(users)` does not contain the typed password; round trip through `toJSON`.
- [ ] Watch them fail, implement, pass. Commit `feat: pretend filesystem and users`.

### Task 3: Shell and the file commands
**Files:** `web/sim/shell.js`, `web/sim/world.js`, `web/sim/commands/files.js`; `tests/shell.test.js`.
**Consumes:** Task 2.
**Produces:**
- `new World({seed})`; `run(screen, line) → {out: string, exit: number, clear?: true, edit?: {path, text}, secret?: boolean}` where `screen` is `'laptop'` or `'console'` (the server's own screen). While a command is asking something (password, `[Y/n]`), the next line is the answer.
- `prompt(screen) → string` (for example `maya@pocket:~$ `); `complete(screen, line) → string[]`; `save(screen, path, text)`; `state() → {server, laptop, sessions}`; `toJSON()` / `World.from(json)`.
- A command is `(ctx, args) → {out, exit}` with `ctx = {world, machine, session, ask(question, {secret}, then)}`, registered by name.
- Commands here: `pwd ls(-l -a) cd cat man help echo(with > and >>) mkdir(-p) touch cp(-r) mv rm(-r -f) nano clear history`.

- [ ] Tests: `ls -l` shows mode, owner and group as Debian does; quoted names with spaces work; `echo “hi” > a` with curly quotes writes `hi`; `—all` is read as `--all`; `Ls` prints the capitals message; `foo` and `ls --colour=x` print the exact unknown messages with exits 127 and 2; `ls | wc` says pipes are not pretended; `rm -rf /` refuses as GNU `rm` does; a 10 000-character line returns without error.
- [ ] Watch fail, implement, pass. Commit `feat: shell and file commands`.

### Task 4: Users, sudo and permission commands
**Files:** `web/sim/commands/users.js`; `tests/users-cmd.test.js`.
**Produces:** `whoami id adduser deluser usermod(-aG) passwd su sudo exit chmod(octal and u+x style) chown(user[:group], -R)`.

- [ ] Tests: `apt`-style root-only commands without `sudo` fail with `Permission denied`; `sudo` by a user outside group `sudo` is refused; `adduser` asks for a password twice with `secret: true`; `chmod u+x` and `chmod 640` change `stat().mode`; deleting the last sudo user is refused with a reason.
- [ ] Watch fail, implement, pass. Commit `feat: users and permissions`.

### Task 5: Packages and services
**Files:** `web/sim/commands/packages.js`, `services.js`; `tests/services.test.js`.
**Produces:** `apt update|install|remove` (sudo), packages `nginx`, `openssh-server`, `ufw`; `systemctl status|start|stop|restart|enable|disable [--now]`; `journalctl -u <unit>`; `world.state().server.services[name] = {installed, active, enabled, log: string[]}`.

- [ ] Tests: install before `apt update` says `Unable to locate package`; installing `nginx` creates `/var/www/html/index.html`, starts and enables it; `systemctl stop nginx` then `journalctl -u nginx` shows the stop; a broken unit (flag set by a lesson) fails to start and the log says why.
- [ ] Watch fail, implement, pass. Commit `feat: packages and services`.

### Task 6: Network, firewall and SSH
**Files:** `web/sim/commands/net.js`, `ssh.js`; `tests/net.test.js`.
**Produces:**
- `curl <url>`, `ss -tlnp`, `ufw allow|deny <port|ssh|http> | enable | disable | status`.
- `ssh user@pocket`, `ssh-keygen`, `ssh-copy-id user@pocket`, `exit`; `/etc/ssh/sshd_config` honours `PasswordAuthentication`, applied on `systemctl restart ssh`.
- `world.visit() → {ok, body} | {ok:false, reason:'refused'|'timeout'|'forbidden'}`: what the laptop's browser sees on port 80.

- [ ] Tests: with `ufw` enabled and port 80 closed, `curl localhost` on the server still returns the page and `world.visit()` is `timeout`; nginx stopped gives `refused`; an unreadable index gives `forbidden`; `ssh` is refused before the server package is installed; a wrong password three times disconnects; after `ssh-copy-id` login needs no password; with password login off and no key, `Permission denied (publickey)`; `ufw enable` without allowing SSH ends the laptop's session while `run('console', …)` still works; `ufw enable` warns as Debian does before doing it.
- [ ] Watch fail, implement, pass. Commit `feat: network, firewall and SSH`.

### Task 7: Lesson engine and lessons 1–6
**Files:** `web/lessons/engine.js`, `lesson1.js`–`lesson6.js`; `tests/lessons.test.js`, `tests/solutions.js`.
**Produces:**
- Lesson: `{id, title, setup(world, rng) → vars, steps: [{task(vars), hint(vars), why, check(world, vars) → boolean, question?: {ask(vars), accept(answer, vars, world) → boolean}}]}`.
- `new LessonRun(lesson, {seed})`; `.world`; `.step`; `.after() → boolean` (call after each command; advances past every step already satisfied); `.answer(text) → boolean`; `.done`; `.hintsUsed`; `.toJSON()` / `LessonRun.from(json, lesson)`.
- `tests/solutions.js`: `solutions[id](vars) → [screen, line][]`, one scripted correct run per lesson.

- [ ] Tests, for every lesson present: the solution finishes it for seeds 1–20; a fresh run has `step === 0` and is not done; no `task` or `hint` contains a whole solution line; two seeds give different names; a step satisfied early completes when reached.
- [ ] Watch fail, write the lessons to the spec's list, pass. Commit `feat: lessons 1 to 6`.

### Task 8: Lessons 7–9
**Files:** `lesson7.js`–`lesson9.js`; extend `tests/solutions.js`, `tests/lessons.test.js`.
- [ ] Lesson 7 SSH, 8 serving and securing (SSH allowed before `ufw enable`), 9 break and fix (stopped service, unreadable page, firewall rule; which file and port vary by seed).
- [ ] Extra tests: lesson 9 is not done while any one of the three faults remains; after a lock-out in lesson 7 or 8 the step's hint offers the console and the solution can recover from there.
- [ ] Watch fail, write, pass. Commit `feat: lessons 7 to 9`.

### Task 9: The page
**Files:** `web/index.html`, `style.css`, `web/ui/app.js`, `terminal.js`, `keys.js`, `editor.js`, `storage.js`; `tests/storage.test.js`, `tests/page.test.js`.
**Produces:** `loadProgress(store) → {lessons, warning?}` and `saveProgress(store, data)` with `store` shaped like `localStorage`, versioned `{v:1, …}`.

- [ ] Tests: corrupt JSON, wrong version and a store that throws all give empty progress plus a warning; `index.html` carries the exact CSP and no inline script or style; no file under `web/` contains `innerHTML`, `insertAdjacentHTML`, `eval(` or an off-site URL.
- [ ] Build: lesson list; task, hint and question panel; terminal with machine label; key row (Tab ↑ / - . ~ | >); input with autocorrect, autocapitalise and spellcheck off; editor with Save and Close; "Visit from the laptop" button; "Use the server's screen" switch; "Start over" with confirm; completion screen saying whether hints were used.
- [ ] Run `python3 -m http.server -d web 8000` and check in the browser at 320 px, light and dark: lessons 1, 7 and 9, and that typing `<img src=x onerror=alert(1)>` shows as text. Commit `feat: the page`.

### Task 10: Offline and home screen
**Files:** `web/sw.js`, `manifest.webmanifest`, `icon.svg`; `tests/offline.test.js`.
- [ ] Test: the cache list in `sw.js` equals the files under `web/` (except `sw.js`); the cache name contains a hash of their contents, so any change without updating it fails.
- [ ] Implement: cache all on install, serve from cache, delete old caches on activate; a new worker takes over on the next load. Include the 180 px PNG icon iOS needs, made with `sips`.
- [ ] Browser check: load, stop the server, reload, lessons work; change a file, restart, reload twice, the change appears. Commit `feat: works offline`.

### Task 11: Release checks, then publish on request
**Files:** `ci.yml` (deploy job), `README.md`.
- [ ] Add `deploy`: `needs: [test, scans, codeql]`, only on push to `main`, using `actions/configure-pages`, `upload-pages-artifact` (path `web`) and `deploy-pages`, each pinned to a SHA looked up with `gh api` then.
- [ ] Manual check: lessons 1–9 on an iPhone simulator and an Android emulator, including offline and add to home screen.
- [ ] README: what it is, that everything is pretend, never type a real password, how to run tests.
- [ ] Whole-branch review by a fresh reviewer; fix; `./test.sh` green.
- [ ] **Stop and ask** before creating `dougray/pocketlab` or pushing. When asked: scrub, create private backup repo and public GitHub repo, enable Pages, require `test`, `scans`, `codeql` on `main`, install the pre-push gate, add the repo to the backup memory note.

**Green means** `test`, `scans` and `codeql` all pass on GitHub Actions. Before the repo is published there is no CI run; local `./test.sh` and the scan scripts stand in, and merging to local `main` on that basis is stated plainly.
