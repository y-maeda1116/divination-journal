package output

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/poe-diary/fetch-poe-data/models"
)

func progressEntry(name string, level int) []models.ProgressEntry {
	return []models.ProgressEntry{{Name: name, Level: level}}
}

func readProgress(t *testing.T, dir, league string) *models.LeagueProgress {
	t.Helper()
	data, err := os.ReadFile(filepath.Join(dir, "progress", league+".json"))
	if err != nil {
		t.Fatalf("reading progress file: %v", err)
	}
	var progress models.LeagueProgress
	if err := json.Unmarshal(data, &progress); err != nil {
		t.Fatalf("unmarshaling progress file: %v", err)
	}
	return &progress
}

func pointAt(fetchedAt string, level int) models.ProgressPoint {
	return models.ProgressPoint{FetchedAt: fetchedAt, Characters: progressEntry("MyChar", level)}
}

// TestWriteProgressPointCreatesFile は初回に progress/<league>.json が期待する形状で
// 作られることを検証する。
func TestWriteProgressPointCreatesFile(t *testing.T) {
	dir := t.TempDir()

	if err := WriteProgressPoint(dir, "Covens", pointAt("2026-11-13T19:12:40Z", 1)); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	progress := readProgress(t, dir, "Covens")
	if progress.League != "Covens" {
		t.Errorf("unexpected league: %q", progress.League)
	}
	if len(progress.Points) != 1 {
		t.Fatalf("expected 1 point, got %+v", progress.Points)
	}
	if progress.Points[0].FetchedAt != "2026-11-13T19:12:40Z" || progress.Points[0].Characters[0].Level != 1 {
		t.Errorf("unexpected point: %+v", progress.Points[0])
	}
}

// TestWriteProgressPointReplacesSameHour は同じ UTC 時間帯の再実行では点が上書きされ、
// ファイルが増えないことを検証する。
func TestWriteProgressPointReplacesSameHour(t *testing.T) {
	dir := t.TempDir()

	for _, p := range []models.ProgressPoint{
		pointAt("2026-11-13T19:12:40Z", 1),
		pointAt("2026-11-13T20:12:40Z", 8),
		pointAt("2026-11-13T19:48:02Z", 3),
	} {
		if err := WriteProgressPoint(dir, "Covens", p); err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
	}

	progress := readProgress(t, dir, "Covens")
	if len(progress.Points) != 2 {
		t.Fatalf("expected 2 points, got %+v", progress.Points)
	}
	if progress.Points[0].Characters[0].Level != 3 {
		t.Errorf("expected the 19:xx point to be replaced with level 3, got %+v", progress.Points[0])
	}
	if progress.Points[1].Characters[0].Level != 8 {
		t.Errorf("unexpected 20:xx point: %+v", progress.Points[1])
	}
}

// TestWriteProgressPointKeepsTimeOrder は古い時間帯の点を後から書いても fetchedAt 昇順に
// 並ぶことを検証する。並び順は時刻を解釈して決めるので、表記が揃っていても正しく並ぶ。
func TestWriteProgressPointKeepsTimeOrder(t *testing.T) {
	dir := t.TempDir()

	for _, p := range []models.ProgressPoint{
		pointAt("2026-11-13T21:12:40Z", 15),
		pointAt("2026-11-13T19:12:40Z", 1),
		pointAt("2026-11-13T20:12:40+00:00", 8),
	} {
		if err := WriteProgressPoint(dir, "Covens", p); err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
	}

	progress := readProgress(t, dir, "Covens")
	for i, want := range []string{"2026-11-13T19:12:40Z", "2026-11-13T20:12:40+00:00", "2026-11-13T21:12:40Z"} {
		if progress.Points[i].FetchedAt != want {
			t.Errorf("point %d: expected %s, got %s", i, want, progress.Points[i].FetchedAt)
		}
	}
}

// TestWriteProgressPointKeepsUnparsableExistingPoint は既存ファイルに時刻を解釈できない
// 点が混ざっていても、エラーにせずその点を保持して追記できることを検証する。
func TestWriteProgressPointKeepsUnparsableExistingPoint(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "progress", "Covens.json")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	existing := `{"league":"Covens","points":[{"fetchedAt":"not-a-time","characters":[]}]}`
	if err := os.WriteFile(path, []byte(existing), 0o644); err != nil {
		t.Fatalf("writing fixture: %v", err)
	}

	if err := WriteProgressPoint(dir, "Covens", pointAt("2026-11-13T19:12:40Z", 1)); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	progress := readProgress(t, dir, "Covens")
	if len(progress.Points) != 2 {
		t.Fatalf("expected 2 points, got %+v", progress.Points)
	}
	if progress.Points[1].FetchedAt != "not-a-time" {
		t.Errorf("expected the unparsable point to be kept, got %+v", progress.Points)
	}
}

// TestWriteProgressPointAcceptsLeagueIDWithSpaces は空白を含むリーグ ID が
// ファイル名として使えることを検証する (既存のリーグ ID に "HC SSF Allflame" 等がある)。
func TestWriteProgressPointAcceptsLeagueIDWithSpaces(t *testing.T) {
	dir := t.TempDir()

	if err := WriteProgressPoint(dir, "HC SSF Allflame", pointAt("2026-11-13T19:12:40Z", 1)); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "progress", "HC SSF Allflame.json")); err != nil {
		t.Errorf("expected the file to be created: %v", err)
	}
}

// TestWriteProgressPointLeavesNoTempFile は書き込み後に一時ファイルが残らないことを検証する。
func TestWriteProgressPointLeavesNoTempFile(t *testing.T) {
	dir := t.TempDir()

	for _, level := range []int{1, 5} {
		if err := WriteProgressPoint(dir, "Covens", pointAt("2026-11-13T19:12:40Z", level)); err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
	}

	entries, err := os.ReadDir(filepath.Join(dir, "progress"))
	if err != nil {
		t.Fatalf("readdir: %v", err)
	}
	if len(entries) != 1 || entries[0].Name() != "Covens.json" {
		t.Errorf("expected only Covens.json, got %v", entries)
	}
}

// TestWriteProgressPointRejectsBadLeagueAndTime はファイル名に使えないリーグ ID と
// 解析できない fetchedAt を拒否し、ファイルを作らないことを検証する。
func TestWriteProgressPointRejectsBadLeagueAndTime(t *testing.T) {
	dir := t.TempDir()

	for _, league := range []string{"", ".", "..", "a/b", `a\b`, " Covens", "Covens ", "Covens\n", strings.Repeat("x", 200)} {
		if err := WriteProgressPoint(dir, league, pointAt("2026-11-13T19:12:40Z", 1)); err == nil {
			t.Errorf("league %q: expected an error, got nil", league)
		}
	}
	if err := WriteProgressPoint(dir, "Covens", pointAt("2026-11-13 19:12", 1)); err == nil {
		t.Error("expected an error for an unparsable fetchedAt, got nil")
	}

	if _, err := os.Stat(filepath.Join(dir, "progress")); !os.IsNotExist(err) {
		t.Errorf("expected nothing to be written, stat err=%v", err)
	}
}

// TestWriteProgressPointFailsOnCorruptFile は既存ファイルが壊れているときに上書きせず
// エラーを返すことを検証する (記録済みの点を失わないようにする)。
func TestWriteProgressPointFailsOnCorruptFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "progress", "Covens.json")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := os.WriteFile(path, []byte("{not json"), 0o644); err != nil {
		t.Fatalf("writing fixture: %v", err)
	}

	err := WriteProgressPoint(dir, "Covens", pointAt("2026-11-13T19:12:40Z", 1))

	if err == nil {
		t.Fatal("expected an error, got nil")
	}
	if !strings.Contains(err.Error(), "decoding progress file") {
		t.Errorf("unexpected error: %v", err)
	}
	data, _ := os.ReadFile(path)
	if string(data) != "{not json" {
		t.Errorf("expected the existing file to be left as is, got %q", data)
	}
}

// TestWriteProgressPointSerializesEmptyCharacters はキャラがいない時点の点が
// "characters": [] として保存されることを検証する。
func TestWriteProgressPointSerializesEmptyCharacters(t *testing.T) {
	dir := t.TempDir()

	if err := WriteProgressPoint(dir, "Covens", models.ProgressPoint{FetchedAt: "2026-11-13T19:12:40Z"}); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}

	data, err := os.ReadFile(filepath.Join(dir, "progress", "Covens.json"))
	if err != nil {
		t.Fatalf("reading progress file: %v", err)
	}
	if strings.Contains(string(data), "null") {
		t.Errorf("expected no null in output, got %s", data)
	}
}
