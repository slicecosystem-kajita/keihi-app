// Check auth and admin role
let currentUser = null;

(async () => {
  const user = await checkAuth();
  if (!user) {
    window.location.href = '/';
    return;
  }
  if (user.role !== 'admin') {
    window.location.href = 'form.html';
    return;
  }
  currentUser = user;
  setHeader(user);
  loadExpenses();
  loadUsers();
  loadDriveStatus();
})();

// Load Google Drive status
async function loadDriveStatus() {
  const statusDiv = document.getElementById('driveStatus');
  try {
    const res = await fetch('/api/auth/google/status');
    const data = await res.json();
    
    if (data.connected) {
      statusDiv.innerHTML = `
        <div class="alert alert-success">
          <strong>接続済み</strong> - Google Driveと連携しています。<br>
          画像は自動的にGoogle Driveにアップロードされます。
        </div>
      `;
    } else {
      statusDiv.innerHTML = `
        <div class="alert alert-info">
          <strong>未接続</strong> - Google Drive連携が必要です。<br>
          <a href="/auth/google" class="btn btn-primary" style="margin-top: 0.5rem; width: auto;">Google Driveと連携する</a>
        </div>
      `;
    }
  } catch (err) {
    console.error('Drive status error:', err);
    statusDiv.innerHTML = `
      <div class="alert alert-error">
        状態確認に失敗しました。
      </div>
    `;
  }
}

// Load expenses
async function loadExpenses() {
  const tbody = document.getElementById('expenseBody');
  tbody.innerHTML = '<tr><td colspan="7" class="empty-state">読み込み中...</td></tr>';
  
  try {
    const res = await fetch('/api/expenses');
    const data = await res.json();
    
    if (!data.expenses || data.expenses.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7" class="empty-state">データがありません</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.expenses.map((exp, index) => `
      <tr>
        <td>${formatDate(exp.date)}</td>
        <td>${exp.category}</td>
        <td style="text-align: right;">¥${formatAmount(exp.amount)}</td>
        <td>${exp.purpose}</td>
        <td>${exp.payee}</td>
        <td><a href="${exp.imageUrl}" target="_blank" class="img-link">表示</a></td>
        <td>${exp.registeredBy}</td>
        <td><button class="btn btn-danger" onclick="deleteExpense(${index})">削除</button></td>
      </tr>
    `).join('');
  } catch (err) {
    console.error('Load expenses error:', err);
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state">読み込みに失敗しました</td></tr>';
  }
}

// Load users
async function loadUsers() {
  const tbody = document.getElementById('userBody');
  tbody.innerHTML = '<tr><td colspan="3" class="empty-state">読み込み中...</td></tr>';
  
  try {
    const res = await fetch('/api/admin/users');
    const data = await res.json();
    
    if (!data.users || data.users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="3" class="empty-state">ユーザーがありません</td></tr>';
      return;
    }
    
    tbody.innerHTML = data.users.map(u => `
      <tr>
        <td>${u.username}</td>
        <td>${u.role === 'admin' ? '管理者' : '一般ユーザー'}</td>
        <td>
          ${u.username !== 'admin' 
            ? `<button class="btn btn-danger" onclick="deleteUser('${u.username}')">削除</button>` 
            : '<span style="color: #888; font-size: 0.85rem;">削除不可</span>'}
        </td>
      </tr>
    `).join('');
  } catch (err) {
    console.error('Load users error:', err);
    tbody.innerHTML = '<tr><td colspan="3" class="empty-state">読み込みに失敗しました</td></tr>';
  }
}

// Download CSV
function downloadCSV() {
  const start = document.getElementById('startDate').value;
  const end = document.getElementById('endDate').value;
  
  let url = '/api/expenses/csv';
  const params = [];
  if (start) params.push(`startDate=${start}`);
  if (end) params.push(`endDate=${end}`);
  if (params.length > 0) url += '?' + params.join('&');
  
  window.location.href = url;
}

// User modal
function showUserModal() {
  document.getElementById('userModal').style.display = 'block';
  document.getElementById('newUsername').focus();
}

function hideUserModal() {
  document.getElementById('userModal').style.display = 'none';
  document.getElementById('userForm').reset();
}

// Close modal when clicking outside
window.onclick = (e) => {
  const modal = document.getElementById('userModal');
  if (e.target === modal) {
    hideUserModal();
  }
};

// Create user
document.getElementById('userForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const username = document.getElementById('newUsername').value.trim();
  const password = document.getElementById('newPassword').value;
  const role = document.getElementById('newRole').value;
  
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = '作成中...';
  
  try {
    const res = await fetch('/api/admin/user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, role })
    });
    
    const data = await res.json();
    
    if (res.ok) {
      showMessage('message', data.message || 'ユーザーを作成しました', 'success');
      hideUserModal();
      loadUsers();
    } else {
      showMessage('message', data.error || '作成に失敗しました', 'error');
    }
  } catch (err) {
    console.error('Create user error:', err);
    showMessage('message', '通信エラーが発生しました', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '作成';
  }
});

// Delete expense with double confirmation
async function deleteExpense(rowIndex) {
  // Get current expense data for confirmation
  const tableRows = document.querySelectorAll('#expenseBody tr');
  const targetRow = tableRows[rowIndex];
  if (!targetRow) return;
  
  const cells = targetRow.querySelectorAll('td');
  const date = cells[0]?.textContent || '';
  const category = cells[1]?.textContent || '';
  const amount = cells[2]?.textContent || '';
  const purpose = cells[3]?.textContent || '';
  const registeredBy = cells[6]?.textContent || '';
  
  // First confirmation
  const firstConfirm = window.confirm(
    `以下の経費データを削除しようとしています。\n\n` +
    `日付: ${date}\n` +
    `科目: ${category}\n` +
    `金額: ${amount}\n` +
    `用途: ${purpose}\n` +
    `登録者: ${registeredBy}\n\n` +
    `本当に削除しますか？\nこの操作は元に戻せません。`
  );
  
  if (!firstConfirm) return;
  
  // Second confirmation - type required
  const secondConfirm = window.confirm(
    `最終確認です。\n\n` +
    `経費データ「${date} ${category} ${amount}」を完全に削除します。\n` +
    `この操作は取り消せません。\n\n` +
    `削除する場合は「OK」を押してください。`
  );
  
  if (!secondConfirm) return;
  
  try {
    const res = await fetch(`/api/expense/${rowIndex}`, {
      method: 'DELETE'
    });
    
    const data = await res.json();
    
    if (res.ok) {
      showMessage('message', data.message || '経費データを削除しました', 'success');
      loadExpenses();
      loadMonthlySummary();
    } else {
      showMessage('message', data.error || '削除に失敗しました', 'error');
    }
  } catch (err) {
    console.error('Delete expense error:', err);
    showMessage('message', '通信エラーが発生しました', 'error');
  }
}

// Delete user
async function deleteUser(username) {
  if (!confirm(`ユーザー「${username}」を削除しますか？\nこの操作は元に戻せません。`)) {
    return;
  }
  
  try {
    const res = await fetch(`/api/admin/user/${username}`, {
      method: 'DELETE'
    });
    
    const data = await res.json();
    
    if (res.ok) {
      showMessage('message', data.message || 'ユーザーを削除しました', 'success');
      loadUsers();
    } else {
      showMessage('message', data.error || '削除に失敗しました', 'error');
    }
  } catch (err) {
    console.error('Delete user error:', err);
    showMessage('message', '通信エラーが発生しました', 'error');
  }
}

// Set default month
const monthInput = document.getElementById('summaryMonth');
if (monthInput) {
  const now = new Date();
  monthInput.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

// Load monthly summary
async function loadMonthlySummary() {
  const month = document.getElementById('summaryMonth').value;
  if (!month) {
    showMessage('message', '月を選択してください', 'error');
    return;
  }
  
  const container = document.getElementById('summaryContainer');
  container.innerHTML = '<div class="empty-state">読み込み中...</div>';
  
  const [year, monthNum] = month.split('-');
  
  try {
    const res = await fetch(`/api/expenses/summary?year=${year}&month=${monthNum}`);
    const data = await res.json();
    
    if (!data.summary || data.summary.length === 0) {
      container.innerHTML = '<div class="empty-state">該当するデータがありません</div>';
      return;
    }
    
    // Generate HTML
    let html = `
      <div class="summary-header">
        <h3>経費精算書 ${year}年${monthNum}月分</h3>
        <p>作成日: ${new Date().toLocaleDateString('ja-JP')}</p>
      </div>
    `;
    
    data.summary.forEach(({ employee, expenses, total }) => {
      html += `
        <div class="employee-section">
          <h4>従業員: ${employee}（合計: ¥${formatAmount(total)}）</h4>
          <div class="table-container">
            <table class="summary-table">
              <thead>
                <tr>
                  <th>日付</th>
                  <th>科目</th>
                  <th>金額</th>
                  <th>用途</th>
                  <th>支払先</th>
                  <th>領収書</th>
                </tr>
              </thead>
              <tbody>
                ${expenses.map(exp => `
                  <tr>
                    <td>${formatDate(exp.date)}</td>
                    <td>${exp.category}</td>
                    <td style="text-align: right;">¥${formatAmount(exp.amount)}</td>
                    <td>${exp.purpose}</td>
                    <td>${exp.payee}</td>
                    <td><a href="${exp.imageUrl}" target="_blank" class="img-link">表示</a></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    });
    
    html += `
      <div class="summary-total">
        総合計: ¥${formatAmount(data.grandTotal)}
      </div>
    `;
    
    container.innerHTML = html;
    
    // Add print class to the card
    const card = container.closest('.card');
    if (card) {
      card.classList.add('print-target');
    }
  } catch (err) {
    console.error('Summary error:', err);
    container.innerHTML = '<div class="empty-state">読み込みに失敗しました</div>';
  }
}

// Print summary
function printSummary() {
  const month = document.getElementById('summaryMonth').value;
  const container = document.getElementById('summaryContainer');
  
  if (!month || container.innerHTML.includes('月を選択して')) {
    showMessage('message', '先に集計を表示してください', 'error');
    return;
  }
  
  window.print();
}
