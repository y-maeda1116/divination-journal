import type { ExportedHandler, ScheduledController } from '@cloudflare/workers-types'
import { parseConfig } from './config'
import { decide } from './decide'
import type { Env } from './env'
import { dispatchWorkflow } from './github'

// workflow_dispatch は既定ブランチのワークフローファイルに対して走る。
const WORKFLOW_REF = 'main'
const REPOSITORY_PATTERN = /^[^/]+\/[^/]+$/

export default {
  // LEAGUE_START_AT が空 (初期状態) のときと期間外のときは何もせず正常終了する。
  // 設定が不正なときと dispatch に失敗したときは例外を投げ、Cron Events と
  // Workers Logs に失敗として残る。設定ミスのままリーグ開始を迎えないようにするため。
  async scheduled(controller: ScheduledController, env: Env): Promise<void> {
    const result = parseConfig(env)
    if (!result.ok) {
      if (result.reason === 'invalid-config') {
        throw new Error(`Invalid configuration: ${result.detail}`)
      }
      return
    }
    if (!REPOSITORY_PATTERN.test(env.GITHUB_REPOSITORY)) {
      throw new Error('Invalid configuration: GITHUB_REPOSITORY must be "owner/repo"')
    }
    if (decide(controller.scheduledTime, result.config) !== 'dispatch') {
      return
    }

    const [owner, repo] = env.GITHUB_REPOSITORY.split('/')

    await dispatchWorkflow(env.GITHUB_DISPATCH_TOKEN, {
      owner,
      repo,
      workflowId: env.WORKFLOW_ID,
      ref: WORKFLOW_REF,
      inputs: { hourly: 'true', league: result.config.leagueName },
    })
  },
} satisfies ExportedHandler<Env>
