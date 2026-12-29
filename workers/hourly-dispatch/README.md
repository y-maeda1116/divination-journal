# poe-hourly-dispatch

リーグ開始直後の決まった時間だけ、毎時 1 回 "Fetch PoE Data" ワークフロー（`.github/workflows/fetch-data.yml`）を起動する Cloudflare Worker です。Workers Free プランの範囲で動きます。

GitHub Actions の `schedule` は時刻が大きくずれるため（ルートの README「定期実行」参照）、時刻が要る起動だけをこの Worker が担い、データの取得・commit・Pages のデプロイは既存のワークフローが行います。

## 仕組み

```
Cloudflare Workers (Cron: "7 * * * *" = 毎時 07 分 UTC)
  └─ 1. scheduledTime が「LEAGUE_START_AT から WINDOW_HOURS 時間以内」か判定する
     2. 期間内なら workflow_dispatch を呼ぶ (それ以外は何もしない)
          └─ GitHub Actions: fetch-data.yml (hourly: true, league: LEAGUE_NAME)
               ├─ guard: 前回取得から 50 分未満ならスキップ
               └─ fetch: 既存の取得処理 (commit → Pages デプロイ)
```

- 整数時ちょうどは混みやすいため、毎時 07 分にしています
- Worker は状態を持ちません。期間の判定は `scheduledTime`（Cron の予定時刻）と設定だけから決まります
- `LEAGUE_START_AT` が空（初期状態）のときと期間外のときは正常終了し、GitHub へのリクエストは発生しません
- 設定が不正なとき（`LEAGUE_START_AT` の形式違い、`LEAGUE_NAME` 未設定など）は失敗にします。期間外でも毎時失敗が残るので、リーグ開始前に気付けます
- dispatch が失敗したとき（トークンの期限切れ、ネットワークエラーなど）も失敗にします。失敗は Cron Events と Workers Logs から確認できます

## 設定

`wrangler.jsonc` の `vars` で設定します。

| 変数 | 既定値 | 説明 |
|---|---|---|
| `LEAGUE_START_AT` | `""`（無効） | リーグ開始日時。`YYYY-MM-DDTHH:MM:SSZ`（UTC）のみ。空の間は何も起動しない |
| `LEAGUE_NAME` | `""`（無効） | 毎時実行で取得するリーグ ID（例: `Covens`）。`content/leagues/` のファイル名と同じ |
| `WINDOW_HOURS` | `"72"` | 開始から何時間まで毎時起動するか（1〜720） |
| `GITHUB_REPOSITORY` | `y-maeda1116/divination-journal` | `owner/repo` 形式 |
| `WORKFLOW_ID` | `fetch-data.yml` | 起動するワークフローのファイル名 |

シークレットは 1 つだけです。

| シークレット | 説明 |
|---|---|
| `GITHUB_DISPATCH_TOKEN` | fine-grained personal access token。リポジトリアクセスはこのリポジトリのみ、権限は **Actions: Read and write** のみ |

PoE の資格情報（`POESESSID` など）は GitHub Actions の Secrets に置いたままです。Cloudflare 側には置きません。

## リーグが始まる前の作業

1. fine-grained PAT を作成する（上の表の権限）。有効期限はリーグ開始日を含む範囲にする
2. `LEAGUE_START_AT` と `LEAGUE_NAME` をリーグに合わせて `wrangler.jsonc` で更新し、マージする
3. デプロイする:

```bash
cd workers/hourly-dispatch
npx wrangler login
npx wrangler secret put GITHUB_DISPATCH_TOKEN   # 初回とトークンを更新したとき
npx wrangler deploy
```

4. Cloudflare のダッシュボードで **Workers & Pages → poe-hourly-dispatch → Settings → View events** を開き、次の :07 に Cron Events に実行が記録されることを確認する

期間が過ぎたあとに設定が残っていても何も起きません。

## ローカルで確認する

```bash
cd workers/hourly-dispatch
npm install
npm test
npm run typecheck
npx wrangler deploy --dry-run
```

`scheduled()` をローカルで呼ぶには、`.dev.vars`（git 管理外）にダミーの `GITHUB_DISPATCH_TOKEN` を置いてから:

```bash
npx wrangler dev --test-scheduled
# 別のターミナルから。time は controller.scheduledTime に渡す epoch ms
# (下の例は 2026-11-13T19:07:00Z)
curl "http://localhost:8787/cdn-cgi/local/scheduled?cron=7+*+*+*+*&time=1794596820000"
```

`.dev.vars` に `LEAGUE_START_AT` を書くと `wrangler.jsonc` の値より優先されます。期間内の時刻を渡すと GitHub へのリクエストが実際に飛ぶため、確認するときは期間外の時刻を使うか、結合テスト用の短い期間を設定してください。

- `LEAGUE_START_AT` が空のときと期間外のときは本文に `Ran scheduled event` と返ります
- 設定が不正なとき、ハンドラーが例外を投げたとき（GitHub が 401 / 403 を返したなど）は `/cdn-cgi/local/scheduled` は 500 になります
- 古い書き方の `/__scheduled?cron=...&time=...` も動きますが、例外が起きても 200 を返すため確認には向きません

## 捨てる・止めるとき

- `npx wrangler delete` で Worker を削除すると毎時の起動は止まります
- 一時的に止めるだけなら `wrangler.jsonc` の `LEAGUE_START_AT` を空にしてデプロイします
