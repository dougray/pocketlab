// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Progress lives in the browser's own storage and nowhere else.

const KEY = 'pocketlab';
const fresh = () => ({ v: 1, done: {}, runs: {} });
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);

export function loadProgress(store) {
  try {
    const text = store.getItem(KEY);
    if (text === null) return { data: fresh(), warning: '' };
    const data = JSON.parse(text);
    if (data?.v !== 1 || !isObject(data.done) || !isObject(data.runs)) {
      return { data: fresh(), warning: 'Your saved progress could not be read, so you are starting fresh.' };
    }
    return { data, warning: '' };
  } catch {
    return { data: fresh(), warning: 'This browser will not keep progress (private browsing?). Lessons still work.' };
  }
}

export function saveProgress(store, data) {
  try {
    store.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

// first visit only: no progress and not yet welcomed
export function needsWelcome(data) {
  return !data.welcomed && Object.keys(data.done).length === 0 && Object.keys(data.runs).length === 0;
}
