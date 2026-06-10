// Check auth and set header
(async () => {
  const user = await checkAuth();
  if (!user) {
    window.location.href = '/';
    return;
  }
  setHeader(user);
})();

// Set max date to today (local timezone)
const dateInput = document.getElementById('date');
const now = new Date();
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
dateInput.setAttribute('max', today);
dateInput.value = today;

// Image preview
const receiptInput = document.getElementById('receipt');
const previewImg = document.getElementById('preview');

receiptInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      previewImg.src = e.target.result;
      previewImg.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
  } else {
    previewImg.classList.add('hidden');
  }
});

// Form submission
const expenseForm = document.getElementById('expenseForm');

expenseForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  
  const formData = new FormData(expenseForm);
  
  // Validate date is not future
  const date = formData.get('date');
  const selected = new Date(date);
  const todayDate = new Date();
  // Compare only dates (ignore time)
  const selectedDate = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate());
  const currentDate = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate());
  if (selectedDate > currentDate) {
    showMessage('message', '未来日付は入力できません', 'error');
    return;
  }
  
  const btn = expenseForm.querySelector('button[type="submit"]');
  btn.disabled = true;
  btn.textContent = '登録中...';
  
  try {
    const res = await fetch('/api/expense', {
      method: 'POST',
      body: formData
    });
    
    const data = await res.json();
    
    if (res.ok) {
      showMessage('message', data.message || '経費を登録しました', 'success');
      expenseForm.reset();
      previewImg.classList.add('hidden');
      dateInput.value = today;
    } else {
      showMessage('message', data.error || '登録に失敗しました', 'error');
    }
  } catch (err) {
    console.error('Submit error:', err);
    showMessage('message', '通信エラーが発生しました', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = '登録する';
  }
});
