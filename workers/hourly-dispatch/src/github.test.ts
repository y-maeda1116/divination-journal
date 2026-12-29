import { afterEach, describe, expect, it, vi } from 'vitest'
import { DispatchError, dispatchWorkflow } from './github'

const input = {
  owner: 'y-maeda1116',
  repo: 'divination-journal',
  workflowId: 'fetch-data.yml',
  ref: 'main',
  inputs: { hourly: 'true', league: 'Covens' },
}

// 204 などの null body が必須のステータスでは body を渡さない
function fetchReturning(status: number, body = '') {
  const response = body === '' ? new Response(null, { status }) : new Response(body, { status })
  return vi.fn<typeof fetch>().mockResolvedValue(response)
}

afterEach(() => {
  vi.useRealTimers()
})

describe('dispatchWorkflow', () => {
  it('workflow_dispatch のエンドポイントに PAT と inputs を付けて POST する', async () => {
    const fetchMock = fetchReturning(204)

    await dispatchWorkflow('test-token', input, fetchMock)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe(
      'https://api.github.com/repos/y-maeda1116/divination-journal/actions/workflows/fetch-data.yml/dispatches',
    )
    expect(init?.method).toBe('POST')
    expect(init?.headers).toMatchObject({
      Authorization: 'Bearer test-token',
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    })
    expect(JSON.parse(String(init?.body))).toEqual({ ref: 'main', inputs: input.inputs })
  })

  it('204 と、run ID を返す 200 をどちらも成功として扱う', async () => {
    await expect(dispatchWorkflow('t', input, fetchReturning(204))).resolves.toBeUndefined()
    await expect(
      dispatchWorkflow('t', input, fetchReturning(200, '{"workflow_run_id":1}')),
    ).resolves.toBeUndefined()
  })

  it.each([401, 403, 404, 422, 429, 500])('HTTP %i はステータスつきの DispatchError', async (status) => {
    const promise = dispatchWorkflow('test-token', input, fetchReturning(status, '{"message":"nope"}'))

    await expect(promise).rejects.toMatchObject({ name: 'DispatchError', status, message: expect.stringContaining(`${status}`) })
  })

  it('エラーメッセージにトークンを含めない', async () => {
    const promise = dispatchWorkflow('secret-value', input, fetchReturning(401, 'Bad credentials'))

    await expect(promise).rejects.toThrow(
      expect.not.stringContaining('secret-value'),
    )
  })

  it('ネットワークエラーは status null の DispatchError に包む', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('connection reset'))

    await expect(dispatchWorkflow('t', input, fetchMock)).rejects.toMatchObject({
      name: 'DispatchError',
      status: null,
      message: expect.stringContaining('connection reset'),
    })
  })

  it('応答がなければ 10 秒で中止する', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn<typeof fetch>((_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')))
      }),
    )

    const promise = dispatchWorkflow('t', input, fetchMock)
    const assertion = expect(promise).rejects.toThrow(DispatchError)
    await vi.advanceTimersByTimeAsync(9_999)
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    await assertion
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true)
  })

  it('owner・repo・workflowId にパスに使えない文字や ".", ".." があればリクエストしない', async () => {
    const fetchMock = fetchReturning(204)

    for (const override of [
      { repo: 'divination-journal/../orgs' },
      { owner: '..' },
      { owner: '.' },
      { workflowId: '' },
    ]) {
      await expect(dispatchWorkflow('t', { ...input, ...override }, fetchMock)).rejects.toThrow(
        DispatchError,
      )
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('エラー本文は 200 文字で切り詰める', async () => {
    const promise = dispatchWorkflow('t', input, fetchReturning(500, 'x'.repeat(500)))

    await expect(promise).rejects.toMatchObject({
      message: expect.stringMatching(/: x{200}$/),
    })
  })

  it('Error 以外で reject されたときは文字列にして包む', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValue('boom')

    await expect(dispatchWorkflow('t', input, fetchMock)).rejects.toMatchObject({
      name: 'DispatchError',
      status: null,
      message: expect.stringContaining('boom'),
    })
  })
})
