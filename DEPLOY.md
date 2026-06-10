# クラウドデプロイ手順（Render.com）

## 1. 事前準備

### 必要なファイル
- `render.yaml` - デプロイ設定（作成済み）
- `package.json` - 依存関係（作成済み）
- `server.js` - アプリケーション本体
- `public/` - フロントエンドファイル

### 機密情報の取り扱い（重要）
以下のファイルは**GitHubにコミットしない**でください：
- `service-account.json` - Googleサービスアカウントキー
- `tokens.json` - Google OAuth2トークン
- `.env` - 環境変数

## 2. Render.com でのデプロイ手順

### ステップ1: Render.com アカウント作成
1. [Render.com](https://render.com) にアクセス
2. GitHubアカウントでサインアップ

### ステップ2: 新しいWebサービスを作成
1. ダッシュボードで「New +」→「Web Service」を選択
2. GitHubリポジトリを連携（またはPublicリポジトリのURLを入力）
3. 設定：
   - **Name**: `keihi-app`（任意）
   - **Environment**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
   - **Plan**: Free

### ステップ3: 環境変数を設定
Render.comダッシュボード → サービス → Environment → 以下を追加：

```
PORT=10000
SPREADSHEET_ID=19CxtglzJeknykCyIcK5ubcG-RDLHbDrdpQ6O-XD9lCE
DRIVE_FOLDER_ID=1wKjY4Ahef4hAP_JQUlXXjuzh9A8hDVlV
SESSION_SECRET=keihi_app_secret_2024
GOOGLE_CLIENT_ID=20474094445-rlrvsb00htqco8t5oakag7il9c8h11b7.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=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
```

### ステップ4: サービスアカウントキーの設定
**方法A: 環境変数として設定（推奨）**
1. `service-account.json` の内容をコピー
2. Render.comの環境変数に `GOOGLE_SERVICE_ACCOUNT_JSON` として追加
3. `server.js` を修正して環境変数から読み込む

**方法B: Secretファイルとしてアップロード**
1. Render.comダッシュボード → Secret Files
2. `service-account.json` をアップロード
3. パスを `/opt/render/project/src/service-account.json` に設定

### ステップ5: デプロイ実行
1. 「Create Web Service」をクリック
2. ビルドとデプロイが自動実行される（5-10分）
3. デプロイ完了後、URLが発行される（例: `https://keihi-app.onrender.com`）

### ステップ6: Google Drive連携（デプロイ後）
1. デプロイされたURLにアクセス
2. `https://keihi-app.onrender.com/auth/google` にアクセス
3. Googleアカウントで認証
4. リフレッシュトークンが自動保存される

## 3. 無料プランの制限

- **スリープ**: 15分間アクセスがないとスリープ（再起動に数秒かかる）
- **ディスク**: 1GB（画像ファイル用）
- **帯域**: 100GB/月
- **ビルド時間**: 500分/月

## 4. トラブルシューティング

### サーバーが起動しない
- ログを確認: Render.comダッシュボード → Logs
- 環境変数が正しく設定されているか確認

### Google Drive連携ができない
- OAuth2コールバックURLを更新: Google Cloud Console → 認証情報 → OAuth 2.0クライアントID → 承認済みリダイレクトURIに追加
  - `https://keihi-app.onrender.com/auth/google/callback`

### 画像が表示できない
- ディスクがマウントされているか確認
- `uploads` フォルダの権限を確認

## 5. 継続的デプロイ（CI/CD）

GitHubリポジトリにプッシュすると、Render.comが自動的に再デプロイします。
- `main` ブランチへのプッシュで自動デプロイ
- プルリクエストでプレビュー環境を作成

---

## 注意事項

- **無料プラン**では15分間アクセスがないとスリープします
- 定期的にアクセスするか、UptimeRobotなどでpingを送ると良いです
- サービスアカウントキーは**絶対に**GitHubにコミットしないでください
