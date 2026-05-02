// =============================================
// Smart Queue Management System - Frontend Logic
// =============================================

// =============================================
// SESSION / STATE
// =============================================

// Current user session (stored in memory + localStorage)
let session = null;

// Currently viewed queue ID
let currentQueueId = null;

// Auto-refresh interval for queue detail
let refreshInterval = null;

// Timer interval for ongoing serving duration
let ongoingTimerInterval = null;

// Load session from localStorage on start
function loadSession() {
  try {
    const saved = localStorage.getItem('qms_session');
    if (saved) session = JSON.parse(saved);
  } catch (e) { session = null; }
}

function saveSession() {
  localStorage.setItem('qms_session', JSON.stringify(session));
}

function clearSession() {
  session = null;
  localStorage.removeItem('qms_session');
}

// =============================================
// NAVIGATION HELPERS
// =============================================

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(pageId).classList.add('active');
}

function showDashboard() {
  stopRefresh();
  currentQueueId = null;
  showPage('page-dashboard');
  loadDashboard();
}

function showQueueDetail(queueId) {
  currentQueueId = queueId;
  showPage('page-queue-detail');
  loadQueueDetail(queueId);
  // Auto-refresh every 4 seconds
  stopRefresh();
  refreshInterval = setInterval(() => {
    if (currentQueueId) loadQueueDetail(currentQueueId);
  }, 4000);
}

function stopRefresh() {
  if (refreshInterval) {
    clearInterval(refreshInterval);
    refreshInterval = null;
  }
  if (ongoingTimerInterval) {
    clearInterval(ongoingTimerInterval);
    ongoingTimerInterval = null;
  }
}

// =============================================
// LOGIN
// =============================================

let selectedRole = 'user';

function selectRole(role) {
  selectedRole = role;
  document.querySelectorAll('.role-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.role === role);
  });
}

function handleLogin() {
  const name = document.getElementById('login-name').value.trim();
  if (!name) {
    showToast('Please enter your name', 'error');
    document.getElementById('login-name').focus();
    return;
  }

  // Create session
  session = { name, role: selectedRole };
  saveSession();

  showToast(`Welcome, ${name}!`, 'success');
  showPage('page-dashboard');
  loadDashboard();
}

function handleLogout() {
  stopRefresh();
  clearSession();
  document.getElementById('login-name').value = '';
  selectRole('user');
  showPage('page-login');
}

// =============================================
// DASHBOARD
// =============================================

async function loadDashboard() {
  if (!session) { showPage('page-login'); return; }

  const isAdmin = session.role === 'admin';

  // Update nav
  updateNav('nav-role-badge', 'nav-username');

  // Show/hide admin elements
  toggleEl('admin-actions', isAdmin);
  toggleEl('admin-stats', isAdmin);
  toggleEl('admin-create-panel', false); // always start hidden

  // Update subtitle
  document.getElementById('dash-subtitle').textContent =
    isAdmin
      ? 'Manage all queues and monitor activity'
      : 'Select a queue to join and track your position';

  try {
    const data = await apiFetch('/queues');
    const queues = data.queues || [];

    // Update stats (admin)
    if (isAdmin) {
      document.getElementById('stat-total-queues').textContent = queues.length;
      document.getElementById('stat-total-users').textContent = queues.reduce((s, q) => s + q.totalInQueue, 0);
      document.getElementById('stat-served').textContent = queues.reduce((s, q) => s + q.servedCount, 0);
    }

    // Render queue cards
    renderQueueCards(queues);
  } catch (e) {
    showToast('Failed to load queues', 'error');
  }
}

function renderQueueCards(queues) {
  const container = document.getElementById('queue-list');
  const emptyState = document.getElementById('empty-state');

  if (queues.length === 0) {
    container.innerHTML = '';
    emptyState.classList.remove('hidden');
    const msg = document.getElementById('empty-msg');
    msg.textContent = session.role === 'admin'
      ? 'No queues yet. Click "+ New Queue" to create one.'
      : 'No queues available right now. Check back later.';
    return;
  }

  emptyState.classList.add('hidden');
  container.innerHTML = queues.map(q => `
    <div class="queue-card" onclick="showQueueDetail(${q.id})">
      <div class="queue-card-name">${escHtml(q.name)}</div>
      <div class="queue-card-desc">${escHtml(q.description || 'No description')}</div>
      <div class="queue-card-meta">
        <span class="queue-badge ${q.totalInQueue > 0 ? 'has-users' : 'empty'}">
          ${q.totalInQueue > 0 ? `👥 ${q.totalInQueue} waiting` : '✓ Empty'}
        </span>
        <span class="queue-wait">
          ${q.totalInQueue > 0 ? `~${q.estimatedWait} min wait` : 'No wait'}
        </span>
      </div>
    </div>
  `).join('');
}

// =============================================
// CREATE QUEUE (ADMIN)
// =============================================

function toggleCreatePanel() {
  const panel = document.getElementById('admin-create-panel');
  panel.classList.toggle('hidden');
  if (!panel.classList.contains('hidden')) {
    document.getElementById('new-queue-name').focus();
  }
}

async function createQueue() {
  const name = document.getElementById('new-queue-name').value.trim();
  const desc = document.getElementById('new-queue-desc').value.trim();

  if (!name) {
    showToast('Queue name is required', 'error');
    document.getElementById('new-queue-name').focus();
    return;
  }

  try {
    await apiFetch('/queues', 'POST', {
      name,
      description: desc,
      createdBy: session.name
    });

    // Reset form
    document.getElementById('new-queue-name').value = '';
    document.getElementById('new-queue-desc').value = '';
    toggleCreatePanel();

    showToast(`Queue "${name}" created!`, 'success');
    loadDashboard();
  } catch (e) {
    showToast(e.message || 'Failed to create queue', 'error');
  }
}

// =============================================
// QUEUE DETAIL
// =============================================

async function loadQueueDetail(queueId) {
  if (!session) { showPage('page-login'); return; }

  const isAdmin = session.role === 'admin';

  // Update nav
  updateNav('detail-role-badge', 'detail-username');

  try {
    const data = await apiFetch(`/queues/${queueId}`);
    const queue = data.queue;

    // Set header info
    document.getElementById('detail-queue-name').textContent = queue.name;
    document.getElementById('detail-queue-desc').textContent = queue.description || '';

    // Status bar
    document.getElementById('detail-total').textContent = queue.users.length;
    document.getElementById('detail-served').textContent = queue.servedCount;
    document.getElementById('detail-wait').textContent = `${queue.estimatedWait} min`;

    // Admin buttons
    toggleEl('detail-admin-btns', isAdmin);

    // ---- ONGOING USER BANNER ----
    if (queue.ongoingUser) {
      document.getElementById('ongoing-name').textContent = queue.ongoingUser.userName;
      document.getElementById('ongoing-token').textContent = `Token #${queue.ongoingUser.token}`;
      toggleEl('ongoing-banner', true);

      // Start elapsed timer from serveStartedAt
      startOngoingTimer(queue.ongoingUser.serveStartedAt);

      // Disable "Ongoing" button, enable "Done"
      if (isAdmin) {
        document.getElementById('btn-ongoing').disabled = true;
        document.getElementById('btn-done').disabled = false;
      }
    } else {
      toggleEl('ongoing-banner', false);
      stopOngoingTimer();

      // Enable "Ongoing" button based on queue state
      if (isAdmin) {
        document.getElementById('btn-ongoing').disabled = queue.users.length === 0;
        document.getElementById('btn-done').disabled = true;
      }
    }

    // User join section / token card
    if (!isAdmin) {
      await updateUserTokenCard(queue);
    } else {
      toggleEl('user-token-card', false);
      toggleEl('user-join-section', false);
      toggleEl('next-up-alert', false);
    }

    // Render user list
    renderUserList(queue.users, isAdmin, queue.id, queue.ongoingUser);

  } catch (e) {
    showToast('Failed to load queue details', 'error');
  }
}

// Show user's token card OR join button
async function updateUserTokenCard(queue) {
  try {
    const statusData = await apiFetch(`/queues/${queue.id}/status?userName=${encodeURIComponent(session.name)}`);

    if (statusData.inQueue) {

      if (statusData.isServing) {
        // This user is currently being served
        document.getElementById('token-number').textContent = `#${statusData.token}`;
        document.getElementById('token-position').textContent = '—';
        document.getElementById('token-ahead').textContent = '0';
        document.getElementById('token-wait').textContent = '0';

        const card = document.getElementById('user-token-card');
        card.classList.add('is-serving');

        // Replace token-header text
        document.querySelector('.token-header').textContent = '🟢 Now Serving — That\'s You!';

        // Show serving badge inside card if not already there
        if (!document.getElementById('serving-badge-inline')) {
          const badge = document.createElement('div');
          badge.id = 'serving-badge-inline';
          badge.className = 'serving-status-badge';
          badge.innerHTML = '<span style="animation:pulse 1.4s infinite;display:inline-block;width:8px;height:8px;background:var(--green);border-radius:50%;"></span> You are being served right now';
          document.getElementById('user-token-card').appendChild(badge);
        }

        toggleEl('user-token-card', true);
        toggleEl('user-join-section', false);
        toggleEl('next-up-alert', false);

      } else {
        // User is waiting in queue
        const card = document.getElementById('user-token-card');
        card.classList.remove('is-serving');
        document.querySelector('.token-header').textContent = 'Your Token';

        // Remove serving badge if present
        const badge = document.getElementById('serving-badge-inline');
        if (badge) badge.remove();

        document.getElementById('token-number').textContent = `#${statusData.token}`;
        document.getElementById('token-position').textContent = statusData.position;
        document.getElementById('token-ahead').textContent = statusData.peopleAhead;
        document.getElementById('token-wait').textContent = statusData.estimatedWait;

        toggleEl('user-token-card', true);
        toggleEl('user-join-section', false);

        // Show "you're next" alert if position 1 and someone is being served
        const showNextAlert = statusData.isNext && queue.ongoingUser;
        toggleEl('next-up-alert', showNextAlert);
      }

    } else {
      // User not in queue — show join button
      const card = document.getElementById('user-token-card');
      card.classList.remove('is-serving');
      document.querySelector('.token-header').textContent = 'Your Token';
      const badge = document.getElementById('serving-badge-inline');
      if (badge) badge.remove();

      toggleEl('user-token-card', false);
      toggleEl('user-join-section', true);
      toggleEl('next-up-alert', false);
    }
  } catch (e) {
    toggleEl('user-token-card', false);
    toggleEl('user-join-section', true);
    toggleEl('next-up-alert', false);
  }
}

function renderUserList(users, isAdmin, queueId, ongoingUser) {
  const container = document.getElementById('detail-user-list');
  const emptyEl = document.getElementById('detail-empty');

  const hasOngoing = !!ongoingUser;
  const totalVisible = (hasOngoing ? 1 : 0) + users.length;

  if (totalVisible === 0) {
    container.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }

  emptyEl.classList.add('hidden');

  // Build ongoing user row at top (if exists)
  let ongoingRow = '';
  if (ongoingUser) {
    ongoingRow = `
      <div class="user-row ongoing-row">
        <div class="user-pos" style="background:var(--green);color:var(--bg);">🟢</div>
        <div class="user-info">
          <div class="user-name">${escHtml(ongoingUser.userName)}</div>
          <div class="user-meta">Started serving at ${formatTime(ongoingUser.serveStartedAt)}</div>
        </div>
        <div class="user-token-badge" style="color:var(--green);">#${ongoingUser.token}</div>
        <span class="serving-badge" style="background:var(--green-bg);color:var(--green);">Serving Now</span>
        ${isAdmin ? `<div class="user-actions"><button class="btn btn-sm btn-success" onclick="adminNext()">✅ Done</button></div>` : ''}
      </div>
    `;
  }

  // Build waiting users rows
  const waitingRows = users.map((u, i) => `
    <div class="user-row ${i === 0 && !hasOngoing ? 'first-user' : ''} ${i === 0 && hasOngoing ? 'next-user' : ''}">
      <div class="user-pos">${u.position}</div>
      <div class="user-info">
        <div class="user-name">
          ${escHtml(u.userName)}
          ${u.skipped ? '<span style="font-size:11px;color:var(--orange);margin-left:6px;">(skipped)</span>' : ''}
        </div>
        <div class="user-meta">Joined ${formatTime(u.joinedAt)} · Est. wait: ${(u.position - 1) * 5} min</div>
      </div>
      <div class="user-token-badge">#${u.token}</div>
      ${i === 0 && hasOngoing ? '<span class="serving-badge" style="background:var(--accent-glow);color:var(--accent);border:1px solid rgba(240,192,64,0.3);">⚡ Up Next</span>' : ''}
      ${i === 0 && !hasOngoing ? '<span class="serving-badge">Up Next</span>' : ''}
      ${isAdmin ? `
        <div class="user-actions">
          <button class="btn btn-sm btn-danger" onclick="adminRemoveUser(${queueId}, ${u.token}, event)">✕</button>
        </div>
      ` : ''}
    </div>
  `).join('');

  container.innerHTML = ongoingRow + waitingRows;
}

// =============================================
// USER ACTIONS
// =============================================

async function joinQueue() {
  if (!currentQueueId) return;

  try {
    const data = await apiFetch(`/queues/${currentQueueId}/join`, 'POST', {
      userName: session.name
    });

    showToast(`Joined! Your token is #${data.token}`, 'success');
    loadQueueDetail(currentQueueId);
  } catch (e) {
    showToast(e.message || 'Failed to join queue', 'error');
  }
}

// =============================================
// ADMIN ACTIONS
// =============================================

async function adminOngoing() {
  if (!currentQueueId) return;
  try {
    const data = await apiFetch(`/queues/${currentQueueId}/ongoing`, 'POST');
    showToast(`${data.ongoingUser.userName} is now being served`, 'success');
    loadQueueDetail(currentQueueId);
  } catch (e) {
    showToast(e.message || 'Failed to set ongoing', 'error');
  }
}

async function adminNext() {
  if (!currentQueueId) return;
  try {
    const data = await apiFetch(`/queues/${currentQueueId}/next`, 'POST');
    showToast(`Served: ${data.served.userName} (Token #${data.served.token})`, 'success');
    loadQueueDetail(currentQueueId);
  } catch (e) {
    showToast(e.message || 'Queue is empty', 'error');
  }
}

async function adminSkip() {
  if (!currentQueueId) return;
  try {
    const data = await apiFetch(`/queues/${currentQueueId}/skip`, 'POST');
    showToast(`Skipped: ${data.skipped.userName} — moved to end`, 'info');
    loadQueueDetail(currentQueueId);
  } catch (e) {
    showToast(e.message || 'Queue is empty', 'error');
  }
}

async function adminDeleteQueue() {
  if (!currentQueueId) return;
  if (!confirm('Are you sure you want to delete this queue? This cannot be undone.')) return;

  try {
    await apiFetch(`/queues/${currentQueueId}`, 'DELETE');
    showToast('Queue deleted', 'success');
    showDashboard();
  } catch (e) {
    showToast(e.message || 'Failed to delete queue', 'error');
  }
}

async function adminRemoveUser(queueId, token, event) {
  event.stopPropagation(); // prevent bubbling
  try {
    await apiFetch(`/queues/${queueId}/remove`, 'POST', { token });
    showToast('User removed from queue', 'info');
    loadQueueDetail(queueId);
  } catch (e) {
    showToast(e.message || 'Failed to remove user', 'error');
  }
}

// =============================================
// ONGOING TIMER
// =============================================

function startOngoingTimer(startedAt) {
  // Clear any existing timer
  stopOngoingTimer();

  const timerEl = document.getElementById('ongoing-timer');
  if (!timerEl) return;

  const startTime = new Date(startedAt).getTime();

  function tick() {
    const elapsed = Math.floor((Date.now() - startTime) / 1000);
    const mins = Math.floor(elapsed / 60).toString().padStart(2, '0');
    const secs = (elapsed % 60).toString().padStart(2, '0');
    timerEl.textContent = `${mins}:${secs}`;
  }

  tick(); // run immediately
  ongoingTimerInterval = setInterval(tick, 1000);
}

function stopOngoingTimer() {
  if (ongoingTimerInterval) {
    clearInterval(ongoingTimerInterval);
    ongoingTimerInterval = null;
  }
  const timerEl = document.getElementById('ongoing-timer');
  if (timerEl) timerEl.textContent = '';
}

// =============================================
// API HELPER
// =============================================

async function apiFetch(url, method = 'GET', body = null) {
  const opts = {
    method,
    headers: { 'Content-Type': 'application/json' }
  };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url, opts);
  const data = await res.json();

  if (!data.success) {
    throw new Error(data.message || 'Server error');
  }
  return data;
}

// =============================================
// UI HELPERS
// =============================================

function toggleEl(id, show) {
  const el = document.getElementById(id);
  if (!el) return;
  if (show) el.classList.remove('hidden');
  else el.classList.add('hidden');
}

function updateNav(badgeId, nameId) {
  if (!session) return;
  const badge = document.getElementById(badgeId);
  const nameEl = document.getElementById(nameId);
  badge.textContent = session.role === 'admin' ? 'Admin' : 'User';
  badge.className = `role-badge ${session.role}`;
  nameEl.textContent = session.name;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

let toastTimer = null;

function showToast(message, type = 'info') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast ${type}`;
  toast.classList.remove('hidden');

  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3000);
}

// =============================================
// KEYBOARD SHORTCUTS
// =============================================

document.addEventListener('keydown', (e) => {
  // Enter key on login page
  if (e.key === 'Enter') {
    const loginPage = document.getElementById('page-login');
    if (loginPage.classList.contains('active')) {
      handleLogin();
    }
  }
});

// =============================================
// APP INIT
// =============================================

(function init() {
  loadSession();

  if (session) {
    // Resume session — go to dashboard
    showPage('page-dashboard');
    loadDashboard();
  } else {
    showPage('page-login');
  }
})();
