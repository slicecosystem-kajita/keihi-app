document.getElementById('loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value;
  
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = 'ログイン中...';
  
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    
    const data = await res.json();
    
    if (res.ok) {
      showMessage('message', 'ログイン成功！', 'success');
      setTimeout(() => {
        window.location.href = 'form.html';
      }, 500);
    } else {
      showMessage('message', data.error || 'ログインに失敗しました', 'error');
    }
  } catch (err) {
    showMessage('message', '通信エラーが発生しました', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'ログイン';
  }
});
