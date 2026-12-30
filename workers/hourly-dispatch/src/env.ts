// Worker に設定する変数とシークレット。
// vars は wrangler.jsonc に、GITHUB_DISPATCH_TOKEN は `wrangler secret put` で設定する。
export interface Env {
  /** fine-grained PAT。対象はこのリポジトリのみ、権限は Actions の読み書きのみ。 */
  GITHUB_DISPATCH_TOKEN: string
  /** "owner/repo" 形式のリポジトリ名。 */
  GITHUB_REPOSITORY: string
  /** 起動するワークフローのファイル名。 */
  WORKFLOW_ID: string
  /** リーグ開始日時 (YYYY-MM-DDTHH:MM:SSZ)。空文字列の間は何も起動しない。 */
  LEAGUE_START_AT: string
  /** 毎時実行で取得するリーグ ID。fetch-data.yml の league input に渡す。 */
  LEAGUE_NAME: string
  /** リーグ開始から何時間まで毎時起動するか。 */
  WINDOW_HOURS: string
}
