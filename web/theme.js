// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Applies the light or dark choice before the page is drawn, so it never flashes the wrong one.
(() => {
  const KEY = 'pocketlab-theme';
  const known = value => (value === 'light' || value === 'dark' ? value : 'system');
  let choice = 'system';
  try { choice = known(window.localStorage.getItem(KEY)); } catch { /* storage blocked */ }
  const apply = () => {
    if (choice === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', choice);
  };
  apply();
  window.pocketlabTheme = {
    get: () => choice,
    set(value) {
      choice = known(value);
      apply();
      try { window.localStorage.setItem(KEY, choice); } catch { /* the choice lasts for this visit */ }
    },
  };
})();
