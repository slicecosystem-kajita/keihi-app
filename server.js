require('dotenv').config();

const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const { GoogleSpreadsheet } = require('google-spreadsheet');
const { google } = require('googleapis');
const { JWT, OAuth2Client } = require('google-auth-library');

const app = express();
const PORT = process.env.PORT || 3000;
const SPREADSHEET_ID = process.env.SPREADSHEET_ID;
const DRIVE_FOLDER_ID = process.env.DRIVE_FOLDER_ID;
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;
const REDIRECT_URI = `http://localhost:${PORT}/auth/google/callback`;

// Service account setup - support env variable, local file, or Render secret file
let serviceAccount;
if (process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
  serviceAccount = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON);
  console.log('Loaded service account from environment variable');
} else {
  // Try multiple paths for local and Render.com
  const possiblePaths = [
    path.join(__dirname, 'service-account.json'),
    '/etc/secrets/service-account.json',
    '/opt/render/project/src/service-account.json'
  ];
  
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) {
      serviceAccount = require(p);
      console.log('Loaded service account from file:', p);
      break;
    }
  }
  
  if (!serviceAccount) {
    console.error('ERROR: service-account.json not found in any path');
    console.error('Searched paths:', possiblePaths);
  }
}

// Token storage
const TOKENS_FILE = path.join(__dirname, 'tokens.json');

// Google Sheets setup (service account)
const jwt = new JWT({
  email: serviceAccount.client_email,
  key: serviceAccount.private_key,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const doc = new GoogleSpreadsheet(SPREADSHEET_ID, jwt);

// Google OAuth2 setup (for user account Drive access)
const oauth2Client = new OAuth2Client(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, REDIRECT_URI);

// Load saved tokens if they exist
function loadTokens() {
  if (fs.existsSync(TOKENS_FILE)) {
    const tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8'));
    oauth2Client.setCredentials(tokens);
    console.log('OAuth2 tokens loaded from file');
    return true;
  }
  return false;
}

function saveTokens(tokens) {
  fs.writeFileSync(TOKENS_FILE, JSON.stringify(tokens, null, 2));
  console.log('OAuth2 tokens saved to file');
}

// Get Drive API with user's OAuth2 credentials
function getUserDrive() {
  return google.drive({ version: 'v3', auth: oauth2Client });
}

// Ensure uploads directory exists
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static('public'));

app.use(session({
  secret: process.env.SESSION_SECRET || 'default-secret',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// Multer config
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueName = `${uuidv4()}-${file.originalname}`;
    cb(null, uniqueName);
  }
});
const upload = multer({
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 }
});

// Initialize Google Sheets
async function initGoogleSheets() {
  await doc.loadInfo();
  
  if (!doc.sheetsByTitle['経費データ']) {
    await doc.addSheet({ title: '経費データ', headerValues: ['日付', '勘定科目', '金額', '用途', '支払先', '画像URL', '登録者', '登録日時'] });
  }
  if (!doc.sheetsByTitle['ユーザー']) {
    const userSheet = await doc.addSheet({ title: 'ユーザー', headerValues: ['ユーザー名', 'パスワードハッシュ', '権限'] });
    const adminHash = await bcrypt.hash('admin', 10);
    await userSheet.addRow({ ユーザー名: 'admin', パスワードハッシュ: adminHash, 権限: 'admin' });
  } else {
    const userSheet = doc.sheetsByTitle['ユーザー'];
    const rows = await userSheet.getRows();
    const adminExists = rows.some(r => (r.ユーザー名 || r._rawData?.[0]) === 'admin');
    if (!adminExists) {
      const adminHash = await bcrypt.hash('admin', 10);
      await userSheet.addRow({ ユーザー名: 'admin', パスワードハッシュ: adminHash, 権限: 'admin' });
      console.log('Admin user recreated');
    }
  }
}

// Auth middleware
function requireAuth(req, res, next) {
  if (req.session.user) {
    next();
  } else {
    res.status(401).json({ error: '認証が必要です' });
  }
}

function requireAdmin(req, res, next) {
  if (req.session.user && req.session.user.role === 'admin') {
    next();
  } else {
    res.status(403).json({ error: '管理者権限が必要です' });
  }
}

// ---------- GOOGLE OAUTH2 ROUTES ----------

app.get('/auth/google', (req, res) => {
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    scope: ['https://www.googleapis.com/auth/drive'],
    prompt: 'consent'
  });
  res.redirect(authUrl);
});

app.get('/auth/google/callback', async (req, res) => {
  const { code } = req.query;
  if (!code) {
    return res.status(400).send('認証コードがありません');
  }
  
  try {
    const { tokens } = await oauth2Client.getToken(code);
    oauth2Client.setCredentials(tokens);
    saveTokens(tokens);
    
    res.send(`
      <h1>認証成功！</h1>
      <p>Google Driveとの連携が完了しました。</p>
      <p>これで経費精算アプリから画像をあなたのGoogle Driveにアップロードできます。</p>
      <a href="/form.html">経費入力フォームへ</a>
    `);
  } catch (err) {
    console.error('OAuth2 callback error:', err);
    res.status(500).send(`認証に失敗しました: ${err.message}`);
  }
});

app.get('/api/auth/google/status', (req, res) => {
  const hasTokens = fs.existsSync(TOKENS_FILE);
  res.json({ connected: hasTokens });
});

// ---------- AUTH API ----------

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: 'ユーザー名とパスワードを入力してください' });
  }
  
  try {
    const userSheet = doc.sheetsByTitle['ユーザー'];
    const rows = await userSheet.getRows();
    
    const userRow = rows.find(r => {
      const rowName = r._rawData?.[0] || r.ユーザー名;
      return rowName === username;
    });
    
    if (!userRow) {
      return res.status(401).json({ error: 'ユーザー名またはパスワードが正しくありません' });
    }
    
    const storedHash = userRow._rawData?.[1] || userRow.パスワードハッシュ;
    const valid = await bcrypt.compare(password, storedHash);
    if (!valid) {
      return res.status(401).json({ error: 'ユーザー名またはパスワードが正しくありません' });
    }
    
    const userName = userRow._rawData?.[0] || userRow.ユーザー名;
    const userRole = userRow._rawData?.[2] || userRow.権限;
    
    req.session.user = {
      username: userName,
      role: userRole
    };
    
    res.json({
      success: true,
      user: { username: userName, role: userRole }
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'ログイン処理に失敗しました' });
  }
});

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

app.get('/api/auth/me', (req, res) => {
  if (req.session.user) {
    res.json({ user: req.session.user });
  } else {
    res.status(401).json({ error: '未ログイン' });
  }
});

// ---------- EXPENSE API ----------

app.post('/api/expense', requireAuth, upload.single('receipt'), async (req, res) => {
  const { date, category, amount, purpose, payee } = req.body;
  
  if (!date || !category || !amount || !purpose || !payee) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: '全ての項目を入力してください' });
  }
  
  const inputDate = new Date(date);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const inputDateNormalized = new Date(inputDate.getFullYear(), inputDate.getMonth(), inputDate.getDate());
  if (inputDateNormalized > today) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: '未来日付は入力できません' });
  }
  
  const numAmount = parseFloat(amount);
  if (isNaN(numAmount) || numAmount <= 0) {
    if (req.file) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: '金額は正の数値を入力してください' });
  }
  
  if (!req.file) {
    return res.status(400).json({ error: '領収書画像を添付してください' });
  }
  
  try {
    let imageUrl;
    
    // Check if OAuth2 tokens exist and are valid
    if (fs.existsSync(TOKENS_FILE)) {
      try {
        const tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8'));
        oauth2Client.setCredentials(tokens);
        
        // Refresh token if needed
        if (tokens.expiry_date && tokens.expiry_date < Date.now()) {
          const { credentials } = await oauth2Client.refreshAccessToken();
          saveTokens(credentials);
        }
        
        // Upload to user's Google Drive
        const drive = getUserDrive();
        const fileMetadata = {
          name: req.file.filename,
          parents: [DRIVE_FOLDER_ID]
        };
        const media = {
          mimeType: req.file.mimetype,
          body: fs.createReadStream(req.file.path)
        };
        
        const driveResponse = await drive.files.create({
          resource: fileMetadata,
          media: media,
          fields: 'id, webViewLink'
        });
        
        imageUrl = driveResponse.data.webViewLink || `https://drive.google.com/file/d/${driveResponse.data.id}/view`;
        console.log('Uploaded to Google Drive:', imageUrl);
        
        // Clean up local file
        fs.unlinkSync(req.file.path);
      } catch (driveErr) {
        console.error('Google Drive upload failed:', driveErr);
        // Fallback to local storage
        const protocol = req.headers['x-forwarded-proto'] || req.protocol;
        const host = req.headers.host || `localhost:${PORT}`;
        imageUrl = `${protocol}://${host}/uploads/${req.file.filename}`;
        console.log('Fallback to local storage:', imageUrl);
      }
    } else {
      // No OAuth2 tokens, use local storage
      const protocol = req.headers['x-forwarded-proto'] || req.protocol;
      const host = req.headers.host || `localhost:${PORT}`;
      imageUrl = `${protocol}://${host}/uploads/${req.file.filename}`;
      console.log('Using local storage (no OAuth2):', imageUrl);
    }
    
    // Save to Google Sheets
    const expenseSheet = doc.sheetsByTitle['経費データ'];
    const nowStr = new Date().toISOString();
    await expenseSheet.addRow({
      日付: date,
      勘定科目: category,
      金額: numAmount,
      用途: purpose,
      支払先: payee,
      画像URL: imageUrl,
      登録者: req.session.user.username,
      登録日時: nowStr
    });
    
    res.json({ success: true, message: '経費を登録しました' });
  } catch (err) {
    console.error('Expense error:', err);
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    res.status(500).json({ error: '登録に失敗しました: ' + err.message });
  }
});

app.get('/api/expenses', requireAuth, async (req, res) => {
  try {
    const expenseSheet = doc.sheetsByTitle['経費データ'];
    const rows = await expenseSheet.getRows();
    
    const expenses = rows.map(r => ({
      date: r._rawData?.[0] || r.日付,
      category: r._rawData?.[1] || r.勘定科目,
      amount: r._rawData?.[2] || r.金額,
      purpose: r._rawData?.[3] || r.用途,
      payee: r._rawData?.[4] || r.支払先,
      imageUrl: r._rawData?.[5] || r.画像URL,
      registeredBy: r._rawData?.[6] || r.登録者,
      registeredAt: r._rawData?.[7] || r.登録日時
    }));
    
    expenses.sort((a, b) => new Date(b.date) - new Date(a.date));
    
    res.json({ expenses });
  } catch (err) {
    console.error('Get expenses error:', err);
    res.status(500).json({ error: '一覧取得に失敗しました' });
  }
});

app.get('/api/expenses/csv', requireAuth, async (req, res) => {
  const { startDate, endDate } = req.query;
  
  try {
    const expenseSheet = doc.sheetsByTitle['経費データ'];
    const rows = await expenseSheet.getRows();
    
    let filtered = rows;
    if (startDate) {
      filtered = filtered.filter(r => new Date(r._rawData?.[0] || r.日付) >= new Date(startDate));
    }
    if (endDate) {
      filtered = filtered.filter(r => new Date(r._rawData?.[0] || r.日付) <= new Date(endDate));
    }
    
    filtered.sort((a, b) => new Date(a._rawData?.[0] || a.日付) - new Date(b._rawData?.[0] || b.日付));
    
    let csv = '\uFEFF';
    csv += '日付,勘定科目,金額,用途,支払先,画像URL,登録者,登録日時\n';
    
    filtered.forEach(r => {
      const d = r._rawData;
      csv += `${d[0]},${d[1]},${d[2]},${d[3]},${d[4]},${d[5]},${d[6]},${d[7]}\n`;
    });
    
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="expenses_${new Date().toISOString().split('T')[0]}.csv"`);
    res.send(csv);
  } catch (err) {
    console.error('CSV export error:', err);
    res.status(500).json({ error: 'CSV出力に失敗しました' });
  }
});

// Get expenses summary by month and employee
app.get('/api/expenses/summary', requireAuth, async (req, res) => {
  const { year, month } = req.query;
  
  if (!year || !month) {
    return res.status(400).json({ error: '年と月を指定してください' });
  }
  
  try {
    const expenseSheet = doc.sheetsByTitle['経費データ'];
    const rows = await expenseSheet.getRows();
    
    // Filter by month
    const filtered = rows.filter(r => {
      const d = new Date(r._rawData?.[0] || r.日付);
      return d.getFullYear() === parseInt(year) && d.getMonth() === parseInt(month) - 1;
    });
    
    if (filtered.length === 0) {
      return res.json({ summary: [], grandTotal: 0 });
    }
    
    // Group by employee
    const byEmployee = {};
    filtered.forEach(r => {
      const rawData = r._rawData || [];
      const registeredBy = rawData[6] || r.登録者 || '不明';
      if (!byEmployee[registeredBy]) {
        byEmployee[registeredBy] = [];
      }
      byEmployee[registeredBy].push({
        date: rawData[0] || r.日付,
        category: rawData[1] || r.勘定科目,
        amount: parseFloat(rawData[2] || r.金額 || 0),
        purpose: rawData[3] || r.用途,
        payee: rawData[4] || r.支払先,
        imageUrl: rawData[5] || r.画像URL,
        registeredBy: registeredBy,
        registeredAt: rawData[7] || r.登録日時
      });
    });
    
    // Calculate totals
    const summary = Object.entries(byEmployee).map(([employee, expenses]) => ({
      employee,
      expenses,
      total: expenses.reduce((sum, exp) => sum + exp.amount, 0)
    }));
    
    const grandTotal = summary.reduce((sum, emp) => sum + emp.total, 0);
    
    res.json({ summary, grandTotal });
  } catch (err) {
    console.error('Summary error:', err);
    res.status(500).json({ error: '集計に失敗しました' });
  }
});

// Delete expense (admin only)
app.delete('/api/expense/:rowIndex', requireAdmin, async (req, res) => {
  const { rowIndex } = req.params;
  const index = parseInt(rowIndex);
  
  if (isNaN(index) || index < 0) {
    return res.status(400).json({ error: '無効な行番号です' });
  }
  
  try {
    const expenseSheet = doc.sheetsByTitle['経費データ'];
    const rows = await expenseSheet.getRows();
    
    if (index >= rows.length) {
      return res.status(404).json({ error: 'データが見つかりません' });
    }
    
    const target = rows[index];
    const deletedInfo = {
      date: target._rawData?.[0] || target.日付,
      amount: target._rawData?.[2] || target.金額,
      registeredBy: target._rawData?.[6] || target.登録者
    };
    
    await target.delete();
    console.log('Expense deleted:', deletedInfo);
    res.json({ success: true, message: '経費データを削除しました', deleted: deletedInfo });
  } catch (err) {
    console.error('Delete expense error:', err);
    res.status(500).json({ error: '削除に失敗しました' });
  }
});

// ---------- ADMIN API ----------

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    const userSheet = doc.sheetsByTitle['ユーザー'];
    const rows = await userSheet.getRows();
    
    const users = rows.map(r => ({
      username: r._rawData?.[0] || r.ユーザー名,
      role: r._rawData?.[2] || r.権限
    }));
    
    res.json({ users });
  } catch (err) {
    console.error('Get users error:', err);
    res.status(500).json({ error: 'ユーザー一覧取得に失敗しました' });
  }
});

app.post('/api/admin/user', requireAdmin, async (req, res) => {
  const { username, password, role } = req.body;
  
  if (!username || !password || !role) {
    return res.status(400).json({ error: '全ての項目を入力してください' });
  }
  
  if (role !== 'user' && role !== 'admin') {
    return res.status(400).json({ error: '権限は user または admin を指定してください' });
  }
  
  try {
    const userSheet = doc.sheetsByTitle['ユーザー'];
    const rows = await userSheet.getRows();
    
    if (rows.find(r => (r._rawData?.[0] || r.ユーザー名) === username)) {
      return res.status(400).json({ error: '既に存在するユーザー名です' });
    }
    
    const hash = await bcrypt.hash(password, 10);
    await userSheet.addRow({
      ユーザー名: username,
      パスワードハッシュ: hash,
      権限: role
    });
    
    res.json({ success: true, message: 'ユーザーを作成しました' });
  } catch (err) {
    console.error('Create user error:', err);
    res.status(500).json({ error: 'ユーザー作成に失敗しました' });
  }
});

app.delete('/api/admin/user/:username', requireAdmin, async (req, res) => {
  const { username } = req.params;
  
  if (username === 'admin') {
    return res.status(400).json({ error: '管理者アカウントは削除できません' });
  }
  
  try {
    const userSheet = doc.sheetsByTitle['ユーザー'];
    const rows = await userSheet.getRows();
    const target = rows.find(r => (r._rawData?.[0] || r.ユーザー名) === username);
    
    if (!target) {
      return res.status(404).json({ error: 'ユーザーが見つかりません' });
    }
    
    await target.delete();
    res.json({ success: true, message: 'ユーザーを削除しました' });
  } catch (err) {
    console.error('Delete user error:', err);
    res.status(500).json({ error: 'ユーザー削除に失敗しました' });
  }
});

// ---------- START SERVER ----------

loadTokens();

initGoogleSheets().then(() => {
  console.log('Google Sheets initialized');
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Google OAuth2: ${fs.existsSync(TOKENS_FILE) ? 'Connected' : 'Not connected'}`);
    if (!fs.existsSync(TOKENS_FILE)) {
      console.log(`To connect Google Drive, visit: http://localhost:${PORT}/auth/google`);
    }
  });
}).catch(err => {
  console.error('Failed to initialize:', err);
  process.exit(1);
});
