package main

import "testing"

func loadTestMovies(t *testing.T) []Movie {
	t.Helper()
	ms, err := loadMovies("movie.csv")
	if err != nil {
		t.Fatalf("loadMovies: %v", err)
	}
	return ms
}

func TestDatasetSortedAndNonEmpty(t *testing.T) {
	ms := loadTestMovies(t)
	if len(ms) < 1000 {
		t.Fatalf("dataset terlalu kecil: %d", len(ms))
	}
	for i := 1; i < len(ms); i++ {
		if ms[i-1].MovieID >= ms[i].MovieID {
			t.Fatalf("dataset tidak terurut ascending di indeks %d: %d >= %d",
				i, ms[i-1].MovieID, ms[i].MovieID)
		}
	}
}

func TestIterativeAndRecursiveAgree(t *testing.T) {
	ms := loadTestMovies(t)

	for i := 0; i < len(ms); i += 97 {
		id := ms[i].MovieID
		ai := binarySearchIterative(ms, id)
		ar := binarySearchRecursive(ms, id)
		if ai != i || ar != i {
			t.Fatalf("id %d: iteratif=%d rekursif=%d, diharapkan %d", id, ai, ar, i)
		}
	}

	missingIDs := []int{-5, 0, 999999999, ms[len(ms)-1].MovieID + 1}
	for i := 0; i < len(missingIDs); i++ {
		id := missingIDs[i]
		ai := binarySearchIterative(ms, id)
		ar := binarySearchRecursive(ms, id)
		if ai != -1 || ar != -1 {
			t.Fatalf("id tak-ada %d: iteratif=%d rekursif=%d, diharapkan -1", id, ai, ar)
		}
	}
}

func TestTraceMatchesSearch(t *testing.T) {
	ms := loadTestMovies(t)
	checkIDs := []int{1, 2, 100, 5000, ms[len(ms)-1].MovieID}

	for i := 0; i < len(checkIDs); i++ {
		id := checkIDs[i]
		iIdx, iSteps := binarySearchIterativeTrace(ms, id)
		rIdx, rSteps := binarySearchRecursiveTrace(ms, id)
		if iIdx != binarySearchIterative(ms, id) {
			t.Fatalf("trace iteratif tidak cocok untuk id %d", id)
		}
		if rIdx != binarySearchRecursive(ms, id) {
			t.Fatalf("trace rekursif tidak cocok untuk id %d", id)
		}
		if len(iSteps) == 0 || len(rSteps) == 0 {
			t.Fatalf("trace kosong untuk id %d", id)
		}
	}
}
