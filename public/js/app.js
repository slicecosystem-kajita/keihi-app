// Common utility functions

function showMessage(elementId, message, type = 'info') {
  const el = document.getElementById(elementId);
  if (!el) return;
  el.className = `alert alert-${type}`;
  el.textContent = message;
  el.style.display = 'block';
  
  setTimeout(() => {
    el.style.display = 'none';
  }, 5000);
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return `${d.getFullYear()}/${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getDate().toString().padStart(2,'0')}`;
}

function formatDateTime(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  return `${d.getFullYear()}/${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getDate().toString().padStart(2,'0')} ${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
}

function formatAmount(amount) {
  if (!amount) return '0';
  return Number(amount).toLocaleString();
}

async function checkAuth() {
  try {
    const res = await fetch('/api/auth/me');
    if (res.ok) {
      const data = await res.json();
      return data.user;
    }
  } catch (e) {
    console.error('Auth check failed:', e);
  }
  return null;
}

async function logout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/';
  } catch (e) {
    console.error('Logout failed:', e);
  }
}

function setHeader(user) {
  const header = document.querySelector('header');
  if (!header || !user) return;
  
  const adminLink = user.role === 'admin' 
    ? `<a href="admin.html" class="nav-link">管理画面</a>` 
    : '';
  
  header.innerHTML = `
    <h1>経費精算システム</h1>
    <div class="user-info">
      <span>${user.username} (${user.role === 'admin' ? '管理者' : '一般'})</span>
      ${adminLink}
      <a href="form.html" class="nav-link">入力フォーム</a>
      <button onclick="logout()">ログアウト</button>
    </div>
  `;
}
