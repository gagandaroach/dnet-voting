'use strict';

const boardEl = document.querySelector('#board');
const summaryEl = document.querySelector('#summary');

load();
setInterval(load, 4000); // live refresh

async function load() {
  try {
    const res = await fetch('/api/results', { cache: 'no-store' });
    const data = await res.json();
    render(data);
  } catch {
    summaryEl.textContent = 'Could not load results — is the server running?';
  }
}

function render(data) {
  const { voters, standings } = data;
  summaryEl.innerHTML =
    voters === 0
      ? 'No votes yet. <a href="/">Be the first to vote →</a>'
      : `<strong>${voters}</strong> ${voters === 1 ? 'person has' : 'people have'} voted.`;

  const max = Math.max(1, ...standings.map((s) => s.points));
  const medals = ['🥇', '🥈', '🥉'];

  boardEl.innerHTML = standings
    .map((s, i) => {
      const pct = Math.round((s.points / max) * 100);
      const lead = i < 3 && s.points > 0 ? medals[i] : `${i + 1}.`;
      const breakdown =
        s.points > 0
          ? `${s.firsts}×1st · ${s.seconds}×2nd · ${s.thirds}×3rd`
          : 'no votes yet';
      return `
        <li class="row ${s.points > 0 && i === 0 ? 'leader' : ''}">
          <div class="rank">${lead}</div>
          <div class="bar-wrap">
            <div class="bar-head">
              <span class="name">${escape(s.name)}</span>
              <span class="pts">${s.points} pts</span>
            </div>
            <div class="bar"><span style="width:${pct}%"></span></div>
            <div class="breakdown">${breakdown}</div>
          </div>
        </li>`;
    })
    .join('');
}

function escape(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}
