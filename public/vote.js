'use strict';

const RANK_LABELS = ['1st', '2nd', '3rd'];
const MAX_PICKS = 3;

let museums = [];
let picks = []; // ordered array of museum ids

const $ = (sel) => document.querySelector(sel);
const cardsEl = $('#cards');
const picksEl = $('#picks');
const voterEl = $('#voter');
const submitEl = $('#submit');
const msgEl = $('#msg');

init();

async function init() {
  const res = await fetch('/museums.json');
  museums = await res.json();

  // Restore the voter's name and previous picks from this browser.
  const savedName = localStorage.getItem('voterName');
  if (savedName) voterEl.value = savedName;
  const savedPicks = JSON.parse(localStorage.getItem('voterPicks') || '[]');
  picks = savedPicks.filter((id) => museums.some((m) => m.id === id)).slice(0, MAX_PICKS);

  renderCards();
  renderPicks();
  voterEl.addEventListener('input', updateSubmitState);
  submitEl.addEventListener('click', submit);
  updateSubmitState();
}

function renderCards() {
  cardsEl.innerHTML = '';
  for (const m of museums) {
    const rank = picks.indexOf(m.id);
    const card = document.createElement('article');
    card.className = 'card' + (rank >= 0 ? ' chosen' : '');
    card.innerHTML = `
      <div class="card-head">
        <h2>${escape(m.name)}</h2>
        <span class="badge ${rank >= 0 ? 'badge-rank' : ''}">${
          rank >= 0 ? RANK_LABELS[rank] : m.score.toFixed(1)
        }</span>
      </div>
      <ul class="facts">
        <li><strong>Best for:</strong> ${escape(m.bestFor)}</li>
        <li><strong>Highlights:</strong> ${escape(m.highlights)}</li>
        <li><strong>Why go:</strong> ${escape(m.whyGo)}</li>
        <li><strong>Watch out:</strong> ${escape(m.watchOut)}</li>
        <li><strong>Pair with:</strong> ${escape(m.pairWith)}</li>
      </ul>
      <button class="pick-btn" data-id="${m.id}">${pickLabel(m.id)}</button>
    `;
    card.querySelector('.pick-btn').addEventListener('click', () => toggle(m.id));
    cardsEl.appendChild(card);
  }
}

function pickLabel(id) {
  const rank = picks.indexOf(id);
  if (rank >= 0) return `Your ${RANK_LABELS[rank]} choice — tap to remove`;
  if (picks.length >= MAX_PICKS) return 'Top 3 full — remove one first';
  return `Add as ${RANK_LABELS[picks.length]} choice`;
}

function toggle(id) {
  const rank = picks.indexOf(id);
  if (rank >= 0) picks.splice(rank, 1);
  else if (picks.length < MAX_PICKS) picks.push(id);
  persistLocal();
  renderCards();
  renderPicks();
  updateSubmitState();
}

function renderPicks() {
  if (picks.length === 0) {
    picksEl.innerHTML = '<span class="picks-empty">No picks yet — tap a museum below.</span>';
    return;
  }
  picksEl.innerHTML = picks
    .map((id, i) => {
      const m = museums.find((x) => x.id === id);
      return `<span class="chip"><b>${RANK_LABELS[i]}</b> ${escape(m.name)}
        <button data-id="${id}" aria-label="remove">×</button></span>`;
    })
    .join('');
  picksEl.querySelectorAll('button').forEach((b) =>
    b.addEventListener('click', () => toggle(b.dataset.id))
  );
}

function updateSubmitState() {
  const ok = voterEl.value.trim().length > 0 && picks.length >= 1;
  submitEl.disabled = !ok;
}

async function submit() {
  submitEl.disabled = true;
  setMsg('Submitting…', '');
  try {
    const res = await fetch('/api/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ voter: voterEl.value.trim(), choices: picks }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Something went wrong.');
    persistLocal();
    setMsg(
      (data.replaced ? 'Updated your vote! ' : 'Thanks, vote counted! ') +
        `(${data.voters} ${data.voters === 1 ? 'voter' : 'voters'} so far)`,
      'ok'
    );
    setTimeout(() => (window.location.href = '/results'), 900);
  } catch (err) {
    setMsg(err.message, 'err');
    submitEl.disabled = false;
  }
}

function persistLocal() {
  localStorage.setItem('voterName', voterEl.value.trim());
  localStorage.setItem('voterPicks', JSON.stringify(picks));
}

function setMsg(text, kind) {
  msgEl.textContent = text;
  msgEl.className = 'msg' + (kind ? ' ' + kind : '');
}

function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
