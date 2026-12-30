const GITHUB_API_BASE = 'https://api.github.com'
// ヘッダーを省略したときの既定値と同じ値。明示して固定しておく。
const GITHUB_API_VERSION = '2022-11-28'
const REQUEST_TIMEOUT_MS = 10_000
// パスに使える文字に限る。owner / repo / workflowId から別の URL を作らせない。
// "." と ".." はパスの正規化で別の場所を指すため含めない。
const PATH_SEGMENT_PATTERN = /^(?!\.{1,2}$)[\w.-]+$/
const ERROR_BODY_MAX_LENGTH = 200

export interface DispatchInput {
  readonly owner: string
  readonly repo: string
  readonly workflowId: string
  readonly ref: string
  readonly inputs: Record<string, string>
}

export class DispatchError extends Error {
  readonly status: number | null

  constructor(message: string, status: number | null) {
    super(message)
    this.name = 'DispatchError'
    this.status = status
  }
}

// GitHub Actions の workflow_dispatch を呼ぶ。成功 (2xx) なら何も返さず、
// それ以外は DispatchError を投げる。メッセージにトークンは含めない。
export async function dispatchWorkflow(
  token: string,
  input: DispatchInput,
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const { owner, repo, workflowId } = input
  for (const segment of [owner, repo, workflowId]) {
    if (!PATH_SEGMENT_PATTERN.test(segment)) {
      throw new DispatchError('owner, repo and workflowId must be path segments', null)
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  let failure: { readonly status: number; readonly body: string } | null = null
  try {
    const response = await fetchImpl(
      `${GITHUB_API_BASE}/repos/${owner}/${repo}/actions/workflows/${workflowId}/dispatches`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': GITHUB_API_VERSION,
          'User-Agent': 'poe-hourly-dispatch',
        },
        body: JSON.stringify({ ref: input.ref, inputs: input.inputs }),
        signal: controller.signal,
      },
    )
    if (!response.ok) {
      // 本文の読み出しもタイムアウトの対象にするため、タイマーを止める前に読む
      const body = (await response.text().catch(() => '')).slice(0, ERROR_BODY_MAX_LENGTH)
      failure = { status: response.status, body }
    }
  } catch (error) {
    throw new DispatchError(`workflow_dispatch request failed: ${describe(error)}`, null)
  } finally {
    clearTimeout(timer)
  }

  if (failure) {
    throw new DispatchError(`workflow_dispatch returned ${failure.status}: ${failure.body}`, failure.status)
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
