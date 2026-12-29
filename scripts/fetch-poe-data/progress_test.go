package main

import (
	"errors"
	"testing"

	"github.com/poe-diary/fetch-poe-data/models"
)

// TestValidateFetchOptions は --progress が --league なしでは指定できないことを検証する。
func TestValidateFetchOptions(t *testing.T) {
	if err := validateFetchOptions(true, ""); !errors.Is(err, errProgressRequiresLeague) {
		t.Errorf("expected errProgressRequiresLeague, got %v", err)
	}
	if err := validateFetchOptions(true, "Covens"); err != nil {
		t.Errorf("unexpected error: %v", err)
	}
	if err := validateFetchOptions(false, ""); err != nil {
		t.Errorf("unexpected error: %v", err)
	}
}

// TestBuildProgressPointFiltersLeagueAndSortsByName は指定リーグのキャラだけを
// 名前順で並べ、レベルと経験値をそのまま載せることを検証する。
func TestBuildProgressPointFiltersLeagueAndSortsByName(t *testing.T) {
	chars := []models.APICharacter{
		{Name: "Zeta", League: "Standard", Level: 90, Experience: 1},
		{Name: "Beta", League: "Covens", Level: 20, Experience: 321234567},
		{Name: "Alpha", League: "Covens", Level: 5, Experience: 0},
		{Name: "Gamma", League: "HC Covens", Level: 12},
	}

	point := buildProgressPoint(chars, "Covens", "2026-11-13T19:12:40Z")

	if point.FetchedAt != "2026-11-13T19:12:40Z" {
		t.Errorf("unexpected fetchedAt: %q", point.FetchedAt)
	}
	want := []models.ProgressEntry{
		{Name: "Alpha", Level: 5, Experience: 0},
		{Name: "Beta", Level: 20, Experience: 321234567},
	}
	if len(point.Characters) != len(want) {
		t.Fatalf("expected %d entries, got %+v", len(want), point.Characters)
	}
	for i, w := range want {
		if point.Characters[i] != w {
			t.Errorf("entry %d: expected %+v, got %+v", i, w, point.Characters[i])
		}
	}
}

// TestBuildProgressPointEmptyLeague は該当キャラがいなくても空の一覧を持つ点を
// 返すことを検証する (null ではなく [] として保存するため)。
func TestBuildProgressPointEmptyLeague(t *testing.T) {
	point := buildProgressPoint([]models.APICharacter{{Name: "A", League: "Standard"}}, "Covens", "2026-11-13T19:12:40Z")

	if point.Characters == nil {
		t.Fatal("expected non-nil empty slice, got nil")
	}
	if len(point.Characters) != 0 {
		t.Errorf("expected no entries, got %+v", point.Characters)
	}
}
