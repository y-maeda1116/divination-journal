import type { Character } from '../types/character'
import type { League } from '../types/league'
import type { DiaryEntry, DiaryMeta } from '../types/diary'
import type { HistorySnapshot } from '../types/history'
import type { LeagueProgress } from '../types/progress'

// 注意: JSON の取り込みに query: '?url' を付けると URL 文字列が返ってしまい
// 実データが埋め込まれない(全フィールドが undefined になる)。データとして
// バンドルに含めるため、query なしで import: 'default' のみ指定する。
const characterModules = import.meta.glob<Character>('/content/characters/*.json', {
  eager: true,
  import: 'default',
})

const leagueModules = import.meta.glob<League>('/content/leagues/*.json', {
  eager: true,
  import: 'default',
})

// 履歴は日々ファイルが増えるため main bundle に含めず、開いたときに
// 動的 import する(glob を eager にしない = ローダー関数が得られる)。
const historyModules = import.meta.glob<HistorySnapshot>('/content/history/*.json', {
  import: 'default',
})

// リーグ開始直後の時間単位の進捗も、同様に開いたときに動的 import する。
const progressModules = import.meta.glob<LeagueProgress>('/content/progress/*.json', {
  import: 'default',
})

const diaryModules = import.meta.glob<string>('/content/diary/**/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
})

export function loadCharacters(): Character[] {
  return Object.entries(characterModules).map(([, data]) => data)
}

export function loadCharacterByName(name: string): Character | undefined {
  return loadCharacters().find((c) => c.name === name)
}

export function loadLeagues(): League[] {
  return Object.entries(leagueModules).map(([, data]) => data)
}

export function loadLeagueById(id: string): League | undefined {
  return loadLeagues().find((l) => l.id === id)
}

export function loadDiaryEntries(): DiaryEntry[] {
  return Object.entries(diaryModules)
    .map(([path, raw]) => parseDiaryEntry(path, raw))
    .sort((a, b) => b.date.localeCompare(a.date))
}

export function loadDiaryByDate(date: string): DiaryEntry | undefined {
  return loadDiaryEntries().find((e) => e.date === date)
}

let historyCache: Promise<HistorySnapshot[]> | null = null

// loadHistory は全履歴スナップショットを日付昇順で読み込む。履歴ファイルが
// 無くても空配列で解決する。Promise 単位でキャッシュし、複数の詳細画面を
// 開いても再読込しない。
export function loadHistory(): Promise<HistorySnapshot[]> {
  historyCache ??= Promise.all(
    Object.entries(historyModules)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, load]) => load()),
  )
  return historyCache
}

let progressCache: Promise<LeagueProgress[]> | null = null

// loadLeagueProgress は全リーグの進捗ファイルを読み込む。ファイルが無ければ
// (まだリーグ開始直後の取得が一度も走っていなければ) 空配列で解決する。
export function loadLeagueProgress(): Promise<LeagueProgress[]> {
  progressCache ??= Promise.all(Object.values(progressModules).map((load) => load()))
  return progressCache
}

function parseDiaryEntry(path: string, raw: string): DiaryEntry {
  const frontmatterMatch = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)

  if (!frontmatterMatch) {
    const fileName = path.split('/').pop()?.replace('.md', '') ?? ''
    return {
      title: fileName,
      date: '1970-01-01',
      league: '',
      character: '',
      tags: [],
      content: raw,
    }
  }

  const [, frontmatterText, content] = frontmatterMatch
  const meta = parseFrontmatter(frontmatterText)

  return {
    ...meta,
    content: content.trim(),
  }
}

function parseFrontmatter(text: string): DiaryMeta {
  const meta: DiaryMeta = {
    title: '',
    date: '',
    league: '',
    character: '',
    tags: [],
  }

  const lines = text.split('\n')
  for (const line of lines) {
    const [key, ...rest] = line.split(':')
    const value = rest.join(':').trim()

    switch (key.trim()) {
      case 'title':
        meta.title = value.replace(/^["']|["']$/g, '')
        break
      case 'date':
        meta.date = value.replace(/^["']|["']$/g, '')
        break
      case 'league':
        meta.league = value.replace(/^["']|["']$/g, '')
        break
      case 'character':
        meta.character = value.replace(/^["']|["']$/g, '')
        break
      case 'tags': {
        const tagsStr = value.replace(/^\[|\]$/g, '')
        meta.tags = tagsStr.split(',').map((t) => t.trim().replace(/^["']|["']$/g, ''))
        break
      }
    }
  }

  return meta
}
