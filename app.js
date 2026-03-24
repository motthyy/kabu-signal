// ===========================
// 日本株テクニカル分析アプリ
// ===========================
const API = 'https://web-production-0bcaa.up.railway.app/api';  // Railway バックエンド
let currentTab = 'buy';
let refreshTimer = null;
let learnPollTimer = null;
let refreshPollTimer = null;
let currentChartCode = null;

// ===========================
// タブ切り替え
// ===========================
function showTab(name) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  document.getElementById(`tab-${name}`).classList.add('active');
  document.querySelector(`[data-tab="${name}"]`).classList.add('active');
  currentTab = name;

  if (name === 'buy') loadBuySignals();
  else if (name === 'holding') loadHolding();
  else if (name === 'history') loadHistory();
  else if (name === 'settings') loadSettings();
}

// ===========================
// API ヘルパー
// ===========================
async function apiFetch(path, opts = {}) {
  try {
    const res = await fetch(API + path, opts);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    console.error('API Error:', path, e);
    return null;
  }
}

// ===========================
// 買いシグナル
// ===========================
async function loadBuySignals() {
  const el = document.getElementById('buy-list');
  el.innerHTML = loadingHtml();
  const data = await apiFetch('/signals/buy?limit=30');
  if (!data) { el.innerHTML = errorHtml('データ取得失敗。「設定」→「今すぐ更新」を実行してください'); return; }

  if (data.signals.length === 0) {
    el.innerHTML = '<div class="loading"><p>BUYシグナルなし<br><small style="color:var(--text2)">「設定」→「今すぐ更新」を実行してください</small></p></div>';
    return;
  }

  el.innerHTML = data.signals.map(s => signalCard(s)).join('');
}

function signalCard(s) {
  const score = s.score || 0;
  const priceFmt = s.price ? `¥${Number(s.price).toLocaleString()}` : '-';
  const cls = score >= 60 ? 'buy' : score <= 40 ? 'sell' : 'hold';
  let details = {};
  try { details = typeof s.details === 'string' ? JSON.parse(s.details) : (s.details || {}); } catch(e){}

  return `<div class="card" onclick="openChart('${s.code}')">
    <div class="card-header">
      <div>
        <div class="card-code">${s.code}</div>
        <div class="card-name">${s.name || ''}</div>
      </div>
      <div>
        <span class="badge badge-${cls}">${s.signal_type || 'BUY'}</span>
        <div class="card-price" style="text-align:right;margin-top:4px">${priceFmt}</div>
      </div>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text2)">
      <span>スコア: <strong style="color:var(--text)">${score.toFixed(1)}</strong></span>
      <span>${s.date || ''}</span>
    </div>
    <div class="score-bar"><div class="score-bar-fill ${cls}" style="width:${score}%"></div></div>
    ${indicatorMini(details)}
  </div>`;
}

function indicatorMini(details) {
  const keys = ['ma','macd','rsi','bb','dmi','sar','ichimoku','stoch','rci'];
  const items = keys.map(k => {
    if (!details[k]) return '';
    const sig = details[k].signal || 'HOLD';
    const cls = sig === 'BUY' ? 'buy' : sig === 'SELL' ? 'sell' : 'hold';
    return `<div class="ind-item">
      <div class="ind-name">${k.toUpperCase()}</div>
      <div class="ind-signal" style="color:var(--${cls})">${sig}</div>
    </div>`;
  }).filter(Boolean);
  if (!items.length) return '';
  return `<div class="indicator-grid">${items.join('')}</div>`;
}

// ===========================
// チャート
// ===========================
async function openChart(code) {
  showTab('chart');
  currentChartCode = code;
  await loadChart(code);
}

async function loadChart(code) {
  if (!code) return;
  const el = document.getElementById('chart-container');
  el.innerHTML = loadingHtml();
  document.getElementById('chart-code-input').value = code;

  const data = await apiFetch(`/stock/${code}/chart?days=180`);
  if (!data || !data.ohlcv) { el.innerHTML = errorHtml('データ取得失敗'); return; }

  const ohlcv = data.ohlcv;
  const dates = ohlcv.map(d => d.date);
  const opens = ohlcv.map(d => d.open);
  const highs = ohlcv.map(d => d.high);
  const lows = ohlcv.map(d => d.low);
  const closes = ohlcv.map(d => d.close);
  const vols = ohlcv.map(d => d.volume);

  const inds = data.indicators || {};
  const ma5 = inds.ma5 || [];
  const ma25 = inds.ma25 || [];
  const ma75 = inds.ma75 || [];

  el.innerHTML = '<div id="plotly-chart" style="height:380px"></div>';

  const candle = {
    type: 'candlestick',
    x: dates, open: opens, high: highs, low: lows, close: closes,
    name: code,
    increasing: { line: { color: '#00d96e' } },
    decreasing: { line: { color: '#ff4757' } },
  };

  const maTraces = [
    { x: dates, y: ma5, name: 'MA5', line: { color: '#ffa502', width: 1 }, type: 'scatter', mode: 'lines' },
    { x: dates, y: ma25, name: 'MA25', line: { color: '#3d91ff', width: 1 }, type: 'scatter', mode: 'lines' },
    { x: dates, y: ma75, name: 'MA75', line: { color: '#ff6b81', width: 1 }, type: 'scatter', mode: 'lines' },
  ];

  const volTrace = {
    x: dates, y: vols, name: '出来高',
    type: 'bar',
    marker: { color: closes.map((c,i) => c >= opens[i] ? '#00d96e44' : '#ff475744') },
    yaxis: 'y2',
  };

  const layout = {
    paper_bgcolor: '#1a1a1a',
    plot_bgcolor: '#1a1a1a',
    font: { color: '#e8e8e8', size: 11 },
    xaxis: {
      rangeslider: { visible: false },
      gridcolor: '#333', type: 'date',
    },
    yaxis: { gridcolor: '#333', domain: [0.25, 1] },
    yaxis2: { gridcolor: '#333', domain: [0, 0.2] },
    legend: { x: 0, y: 1, bgcolor: 'transparent', font: { size: 10 } },
    margin: { l: 50, r: 10, t: 10, b: 30 },
    showlegend: true,
  };

  Plotly.newPlot('plotly-chart', [candle, ...maTraces, volTrace], layout, {
    responsive: true, displayModeBar: false,
  });
}

function searchChart() {
  const code = document.getElementById('chart-code-input').value.trim();
  if (code) loadChart(code);
}

// ===========================
// 保有中
// ===========================
async function loadHolding() {
  const el = document.getElementById('holding-list');
  el.innerHTML = loadingHtml();
  const data = await apiFetch('/portfolio/holding');
  if (!data) { el.innerHTML = errorHtml('取得失敗'); return; }

  if (!data.holding.length) {
    el.innerHTML = '<div class="loading"><p>保有銘柄なし</p></div>';
    return;
  }

  el.innerHTML = data.holding.map(h => {
    const upnl = h.unrealized_pnl || 0;
    const upnlPct = h.unrealized_pnl_pct || 0;
    const cls = upnl >= 0 ? 'pnl-pos' : 'pnl-neg';
    const sign = upnl >= 0 ? '+' : '';
    return `<div class="card">
      <div class="card-header">
        <div>
          <div class="card-code">${h.code}</div>
          <div class="card-name">${h.name || ''}</div>
        </div>
        <div style="text-align:right">
          <div class="card-price">¥${Number(h.current_price || h.buy_price).toLocaleString()}</div>
          <div class="${cls}" style="font-size:12px">${sign}${upnl.toLocaleString('ja-JP', {maximumFractionDigits:0})}円 (${sign}${upnlPct.toFixed(2)}%)</div>
        </div>
      </div>
      <div style="font-size:12px;color:var(--text2);display:flex;gap:12px">
        <span>買値: ¥${Number(h.buy_price).toLocaleString()}</span>
        <span>${h.shares}株</span>
        <span>${h.buy_date}</span>
      </div>
      <button class="btn btn-sell" style="margin-top:8px;height:36px;font-size:13px"
        onclick="quickSell(${h.id},'${h.code}',${h.current_price || h.buy_price})">売却</button>
    </div>`;
  }).join('');
}

async function quickSell(tradeId, code, price) {
  if (!confirm(`${code} を ¥${price.toLocaleString()} で売却しますか？`)) return;
  const res = await apiFetch('/portfolio/sell', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trade_id: tradeId, price }),
  });
  if (res) { alert('売却完了'); loadHolding(); }
}

// ===========================
// 取引履歴
// ===========================
async function loadHistory() {
  const el = document.getElementById('history-list');
  el.innerHTML = loadingHtml();
  const data = await apiFetch('/portfolio/history?limit=100');
  if (!data) { el.innerHTML = errorHtml('取得失敗'); return; }

  if (!data.history.length) {
    el.innerHTML = '<div class="loading"><p>取引履歴なし</p></div>';
    return;
  }

  el.innerHTML = data.history.map(h => {
    const pnl = h.pnl || 0;
    const pnlPct = h.pnl_pct || 0;
    const cls = pnl >= 0 ? 'pnl-pos' : 'pnl-neg';
    const sign = pnl >= 0 ? '+' : '';
    const status = h.status === 'holding' ? '<span style="color:var(--accent)">保有中</span>' :
      `<span class="${cls}">${sign}${pnl.toLocaleString('ja-JP', {maximumFractionDigits:0})}円</span>`;
    return `<div class="list-item">
      <div>
        <div style="font-weight:700">${h.code} <span style="font-size:11px;color:var(--text2)">${h.name || ''}</span></div>
        <div style="font-size:11px;color:var(--text2)">${h.buy_date} ¥${Number(h.buy_price).toLocaleString()} × ${h.shares}株</div>
      </div>
      <div style="text-align:right">${status}<div style="font-size:11px;color:var(--text2)">${pnlPct.toFixed(2)}%</div></div>
    </div>`;
  }).join('');
}

// ===========================
// 設定（学習・更新）
// ===========================
async function loadSettings() {
  const [learnSt, refreshSt] = await Promise.all([
    apiFetch('/learn/status'),
    apiFetch('/refresh/status'),
  ]);

  // 学習状態
  const learnEl = document.getElementById('learn-status');
  if (learnSt) {
    const pct = learnSt.progress_pct || 0;
    const stLabel = learnSt.status === 'running' ? `⏳ 学習中` : learnSt.status === 'done' ? '✅ 完了' : '待機中';
    learnEl.innerHTML = `
      <div class="setting-row">
        <span class="setting-label">状態</span>
        <span class="setting-value">${stLabel}</span>
      </div>
      <div class="setting-row">
        <span class="setting-label">進捗</span>
        <span class="setting-value">${learnSt.progress}/${learnSt.total} (${pct}%)</span>
      </div>
      <div class="progress-wrap"><div class="progress-fill" style="width:${pct}%"></div></div>
    `;
  }

  // 更新状態
  const refreshEl = document.getElementById('refresh-status');
  if (refreshEl && refreshSt) {
    const pct = refreshSt.progress_pct || 0;
    if (refreshSt.status === 'running') {
      refreshEl.innerHTML = `<div style="font-size:12px;color:var(--text2);margin-top:6px">更新中: ${refreshSt.progress}/${refreshSt.total} (${pct}%)<div class="progress-wrap" style="margin-top:4px"><div class="progress-fill" style="width:${pct}%"></div></div></div>`;
    } else if (refreshSt.status === 'done') {
      refreshEl.innerHTML = `<div style="font-size:12px;color:var(--buy);margin-top:6px">✅ 更新完了</div>`;
    } else {
      refreshEl.innerHTML = '';
    }
  }
}

// 学習開始 + ポーリング開始
async function startLearn() {
  const res = await apiFetch('/learn/start', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
  if (!res) return;
  alert(res.message);
  loadSettings();
  startLearnPoll();
}

function startLearnPoll() {
  if (learnPollTimer) clearInterval(learnPollTimer);
  learnPollTimer = setInterval(async () => {
    await loadSettings();
    const st = await apiFetch('/learn/status');
    if (!st || st.status !== 'running') {
      clearInterval(learnPollTimer);
      learnPollTimer = null;
    }
  }, 2000);
}

// シグナル更新 + ポーリング開始
async function refreshSignals() {
  const btn = document.getElementById('refresh-btn');
  if (btn) btn.disabled = true;

  const res = await apiFetch('/refresh', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' });
  if (!res) {
    if (btn) btn.disabled = false;
    return;
  }
  loadSettings();
  startRefreshPoll();
}

function startRefreshPoll() {
  if (refreshPollTimer) clearInterval(refreshPollTimer);
  const btn = document.getElementById('refresh-btn');

  refreshPollTimer = setInterval(async () => {
    await loadSettings();
    const st = await apiFetch('/refresh/status');
    if (!st) return;
    if (btn) btn.textContent = st.status === 'running'
      ? `更新中... ${st.progress_pct || 0}%`
      : '今すぐ更新';
    if (st.status !== 'running') {
      clearInterval(refreshPollTimer);
      refreshPollTimer = null;
      if (btn) { btn.textContent = '今すぐ更新'; btn.disabled = false; }
      if (currentTab === 'buy') loadBuySignals();
    }
  }, 1500);
}

// ===========================
// ユーティリティ
// ===========================
function loadingHtml() {
  return '<div class="loading"><div class="spinner"></div>読み込み中...</div>';
}
function errorHtml(msg) {
  return `<div class="loading" style="color:var(--sell)">${msg}</div>`;
}

// ===========================
// 自動更新（市場時間のみ）
// ===========================
function isMarketHours() {
  const now = new Date();
  const jst = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Tokyo' }));
  const h = jst.getHours(), m = jst.getMinutes();
  const mins = h * 60 + m;
  return mins >= 9 * 60 && mins <= 15 * 60 + 30;
}

function startAutoRefresh() {
  if (refreshTimer) clearInterval(refreshTimer);
  refreshTimer = setInterval(() => {
    if (isMarketHours()) {
      if (currentTab === 'buy') loadBuySignals();
      else if (currentTab === 'holding') loadHolding();
    }
    document.querySelector('.header .status').textContent =
      `最終更新: ${new Date().toLocaleTimeString('ja-JP')}`;
  }, 15 * 60 * 1000);
}

// ===========================
// 初期化
// ===========================
document.addEventListener('DOMContentLoaded', () => {
  showTab('buy');
  startAutoRefresh();

  // 起動時に学習・更新が実行中なら自動でポーリング再開
  apiFetch('/learn/status').then(st => {
    if (st && st.status === 'running') startLearnPoll();
  });
  apiFetch('/refresh/status').then(st => {
    if (st && st.status === 'running') startRefreshPoll();
  });
});
