// ==UserScript==
// @name         Instagram Unfollow / Remove Followers Helper
// @namespace    local.unfollow.helper
// @version      1.1
// @description  Slowly unfollows accounts (Following list) or removes followers (Followers list), with random delays and breaks.
// @match        https://www.instagram.com/*
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const PRESETS = {
    safe:  { maxPerRun: 40,  minDelay: 6000, maxDelay: 14000, breakEvery: 10, breakMs: 90000, pre: 500, post: 1200 },
    fast:  { maxPerRun: 100, minDelay: 2000, maxDelay: 4000,  breakEvery: 25, breakMs: 60000, pre: 200, post: 700 },
    turbo: { maxPerRun: 200, minDelay: 700,  maxDelay: 1500,  breakEvery: 40, breakMs: 45000, pre: 100, post: 500 },
  };
  const CFG = Object.assign({}, PRESETS.fast);

  let running = false;
  let count = 0;
  const done = new WeakSet();

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const rand = (a, b) => Math.floor(a + Math.random() * (b - a));

  // ---- UI ----
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;bottom:20px;right:20px;z-index:999999;background:#111;color:#fff;' +
    'padding:10px 12px;border-radius:10px;font:13px sans-serif;box-shadow:0 2px 10px rgba(0,0,0,.5);width:230px;';
  const status = document.createElement('div');
  status.textContent = 'Open your Following or Followers list, then press Start.';
  status.style.marginBottom = '8px';
  const btn = document.createElement('button');
  btn.textContent = 'Start';
  btn.style.cssText = 'width:100%;padding:6px;border:0;border-radius:6px;cursor:pointer;font-weight:bold;';
  const speed = document.createElement('select');
  speed.style.cssText = 'width:100%;margin-bottom:8px;padding:4px;border-radius:6px;';
  [['safe', 'Safe (slow)'], ['fast', 'Fast'], ['turbo', 'Turbo (risky)']].forEach(([v, l]) => {
    const o = document.createElement('option');
    o.value = v; o.textContent = l;
    if (v === 'fast') o.selected = true;
    speed.appendChild(o);
  });
  speed.addEventListener('change', () => Object.assign(CFG, PRESETS[speed.value]));
  panel.append(status, speed, btn);
  document.body.appendChild(panel);
  const setStatus = (t) => (status.textContent = t);

  btn.addEventListener('click', () => {
    if (running) {
      running = false;
      btn.textContent = 'Start';
      setStatus('Stopping...');
    } else {
      running = true;
      count = 0;
      btn.textContent = 'Stop';
      run();
    }
  });

  // ---- Helpers ----
  const allDialogs = () => [...document.querySelectorAll('div[role="dialog"]')];

  function findButtons(root, text) {
    return [...root.querySelectorAll('button, div[role="button"]')].filter(
      (b) => b.textContent.trim() === text
    );
  }

  function findScrollable(root) {
    return [...root.querySelectorAll('*')].find((el) => {
      const s = getComputedStyle(el);
      return (
        (s.overflowY === 'auto' || s.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight
      );
    });
  }

  function detectMode(dialog) {
    const head = (dialog.innerText || '').slice(0, 60);
    if (/Followers/i.test(head)) return 'remove';
    if (/Following/i.test(head)) return 'unfollow';
    if (findButtons(dialog, 'Remove').length) return 'remove';
    if (findButtons(dialog, 'Following').length) return 'unfollow';
    return null;
  }

  function isBlocked() {
    return /Action Blocked|Try Again Later|We limit how often/i.test(document.body.innerText || '');
  }

  // ---- Main loop ----
  async function run() {
    let emptyTries = 0;

    while (running && count < CFG.maxPerRun) {
      if (isBlocked()) {
        setStatus('Instagram showed a limit warning. Stopped. Wait a day.');
        break;
      }

      const dialogs = allDialogs();
      const listDialog = dialogs[0];
      if (!listDialog) {
        setStatus('Open your Following or Followers list first.');
        break;
      }

      const mode = detectMode(listDialog);
      if (!mode) {
        setStatus('Could not detect the list type. Stopped.');
        break;
      }
      const actionText = mode === 'remove' ? 'Remove' : 'Following';

      const target = findButtons(listDialog, actionText).find((b) => !done.has(b));

      if (!target) {
        const scroller = findScrollable(listDialog);
        if (scroller && emptyTries < 4) {
          scroller.scrollTop = scroller.scrollHeight;
          emptyTries++;
          setStatus('Loading more... (' + emptyTries + '/4)');
          await sleep(2500);
          continue;
        }
        setStatus('No more accounts found. Done: ' + count);
        break;
      }
      emptyTries = 0;
      done.add(target);

      target.scrollIntoView({ block: 'center' });
      await sleep(CFG.pre);
      target.click();
      await sleep(CFG.post);

      // Find the confirmation button
      let confirm;
      if (mode === 'unfollow') {
        confirm = findButtons(document, 'Unfollow')[0];
      } else {
        const candidates = findButtons(document, 'Remove').filter((b) => b !== target);
        confirm =
          candidates.find((b) => !listDialog.contains(b)) ||
          candidates.filter((b) => !done.has(b)).pop();
      }

      if (!confirm) {
        setStatus('Confirm button not found. Stopped.');
        break;
      }
      done.add(confirm);
      confirm.click();
      count++;
      const verb = mode === 'remove' ? 'Removed' : 'Unfollowed';
      setStatus(verb + ': ' + count + '/' + CFG.maxPerRun);

      if (count % CFG.breakEvery === 0 && count < CFG.maxPerRun) {
        setStatus('Break for ' + CFG.breakMs / 1000 + 's... (' + count + ' done)');
        await sleep(CFG.breakMs);
      } else {
        await sleep(rand(CFG.minDelay, CFG.maxDelay));
      }
    }

    running = false;
    btn.textContent = 'Start';
    if (count >= CFG.maxPerRun) setStatus('Run limit reached (' + count + '). Try again later.');
  }
})();
