package main

import (
	"errors"
	"sort"

	"github.com/poe-diary/fetch-poe-data/models"
)

// errProgressRequiresLeague は --progress を --league なしで指定したときのエラー。
var errProgressRequiresLeague = errors.New("--progress requires --league")

// validateFetchOptions は fetch サブコマンドのオプションの組合せを確認する。
func validateFetchOptions(progress bool, league string) error {
	if progress && league == "" {
		return errProgressRequiresLeague
	}
	return nil
}

// buildProgressPoint は API から取得した全キャラのうち、指定リーグに属するキャラの
// レベルと経験値から 1 回分の進捗点を作る。API の返す順序に依存しないよう名前で並べる。
// 該当キャラがいなくても点自体は作る (リーグ開始直後にまだキャラを作っていない時間帯)。
func buildProgressPoint(chars []models.APICharacter, league, fetchedAt string) *models.ProgressPoint {
	// 空でも null ではなく [] で JSON 化されるようにする
	entries := make([]models.ProgressEntry, 0, len(chars))
	for _, c := range chars {
		if c.League != league {
			continue
		}
		entries = append(entries, models.ProgressEntry{
			Name:       c.Name,
			Level:      c.Level,
			Experience: c.Experience,
		})
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].Name < entries[j].Name })

	return &models.ProgressPoint{
		FetchedAt:  fetchedAt,
		Characters: entries,
	}
}
