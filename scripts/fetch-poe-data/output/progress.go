package output

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/poe-diary/fetch-poe-data/models"
)

// progressHour は進捗点をどの時間帯に属するとみなすかの丸め単位。
const progressHour = time.Hour

// maxLeagueIDLength はファイル名に使えるリーグ ID の長さの上限。
const maxLeagueIDLength = 128

// WriteProgressPoint は progress/<league>.json に進捗点を追記する。
// 同じ UTC 時間帯に既にある点は置き換える (1 時間に 1 点。同じ時間内の再実行では
// 後の取得が勝つ)。点は fetchedAt 昇順で並べて保存する。
// 書き込みは一時ファイルに書いてから名前を変えるため、途中で止まっても
// 既存のファイルが壊れた状態で残らない。
func WriteProgressPoint(dir, league string, point models.ProgressPoint) error {
	if err := validateLeagueID(league); err != nil {
		return err
	}
	bucket, err := progressBucket(point.FetchedAt)
	if err != nil {
		return err
	}
	if point.Characters == nil {
		// キャラがいない時点も "characters": [] として保存する
		point.Characters = []models.ProgressEntry{}
	}

	progress := &models.LeagueProgress{League: league}
	existing, err := readLeagueProgress(dir, league)
	if err != nil {
		return err
	}
	if existing != nil {
		progress.Points = existing.Points
	}

	kept := make([]models.ProgressPoint, 0, len(progress.Points)+1)
	for _, p := range progress.Points {
		if b, err := progressBucket(p.FetchedAt); err == nil && b == bucket {
			continue
		}
		kept = append(kept, p)
	}
	progress.Points = append(kept, point)
	sortProgressPoints(progress.Points)

	data, err := json.MarshalIndent(progress, "", "  ")
	if err != nil {
		return fmt.Errorf("marshaling progress %s: %w", league, err)
	}
	path := filepath.Join(dir, "progress", league+".json")
	if err := writeFileAtomically(path, data); err != nil {
		return fmt.Errorf("writing progress file %s: %w", path, err)
	}

	fmt.Printf("  Written: %s\n", path)
	return nil
}

// sortProgressPoints は点を取得時刻の昇順に並べる。時刻を解釈できない点は
// 元の順序のまま最後に置く。
func sortProgressPoints(points []models.ProgressPoint) {
	times := make([]int64, len(points))
	for i, p := range points {
		t, err := time.Parse(time.RFC3339, p.FetchedAt)
		if err != nil {
			times[i] = math.MaxInt64
			continue
		}
		times[i] = t.UnixNano()
	}
	sort.SliceStable(points, func(i, j int) bool { return times[i] < times[j] })
}

// writeFileAtomically は data を同じディレクトリの一時ファイルに書いてから path へ
// 名前を変える。
func writeFileAtomically(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".*.tmp")
	if err != nil {
		return err
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath) // Rename が成功したあとは何もしない

	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := os.Chmod(tmpPath, 0o644); err != nil {
		return err
	}
	return os.Rename(tmpPath, path)
}

// progressBucket は fetchedAt (RFC 3339) を UTC の丸め単位に切り下げた値にする。
func progressBucket(fetchedAt string) (time.Time, error) {
	t, err := time.Parse(time.RFC3339, fetchedAt)
	if err != nil {
		return time.Time{}, fmt.Errorf("parsing progress fetchedAt %q: %w", fetchedAt, err)
	}
	return t.UTC().Truncate(progressHour), nil
}

func readLeagueProgress(dir, league string) (*models.LeagueProgress, error) {
	data, err := os.ReadFile(filepath.Join(dir, "progress", league+".json"))
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("reading progress file: %w", err)
	}

	var progress models.LeagueProgress
	if err := json.Unmarshal(data, &progress); err != nil {
		return nil, fmt.Errorf("decoding progress file: %w", err)
	}
	return &progress, nil
}

// validateLeagueID はリーグ ID がファイル名として使えることを確認する。
// 既存のリーグ ID には空白を含むものがある ("HC SSF Allflame" 等) ので、空白は
// 許す。パスの区切りになり得る文字、制御文字、前後の空白、長すぎる名前は弾く。
func validateLeagueID(league string) error {
	if league == "" {
		return fmt.Errorf("league id is empty")
	}
	if league == "." || league == ".." || strings.ContainsAny(league, `/\`) {
		return fmt.Errorf("league id %q cannot be used as a file name", league)
	}
	if league != strings.TrimSpace(league) || utf8.RuneCountInString(league) > maxLeagueIDLength {
		return fmt.Errorf("league id %q cannot be used as a file name", league)
	}
	for _, r := range league {
		if unicode.IsControl(r) {
			return fmt.Errorf("league id %q cannot be used as a file name", league)
		}
	}
	return nil
}
