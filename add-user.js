const bcrypt = require('bcryptjs');
const { GoogleSpreadsheet } = require('google-spreadsheet');
const { JWT } = require('google-auth-library');
const path = require('path');

const SPREADSHEET_ID = '19CxtglzJeknykCyIcK5ubcG-RDLHbDrdpQ6O-XD9lCE';
const serviceAccountPath = path.join(__dirname, 'service-account.json');
const serviceAccount = require(serviceAccountPath);

const jwt = new JWT({
  email: serviceAccount.client_email,
  key: serviceAccount.private_key,
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});

const doc = new GoogleSpreadsheet(SPREADSHEET_ID, jwt);

async function addUser() {
  try {
    await doc.loadInfo();
    const userSheet = doc.sheetsByTitle['ユーザー'];
    const rows = await userSheet.getRows();
    
    // Check if user already exists
    const exists = rows.some(r => (r.ユーザー名 || r._rawData?.[0]) === 'Yuri');
    if (exists) {
      console.log('User "Yuri" already exists');
      return;
    }
    
    const hash = await bcrypt.hash('Yuri2026', 10);
    await userSheet.addRow({
      ユーザー名: 'Yuri',
      パスワードハッシュ: hash,
      権限: 'user'
    });
    
    console.log('User "Yuri" created successfully');
    console.log('Username: Yuri');
    console.log('Password: Yuri2026');
    console.log('Role: user (一般ユーザー)');
  } catch (err) {
    console.error('Error:', err);
  }
}

addUser();
