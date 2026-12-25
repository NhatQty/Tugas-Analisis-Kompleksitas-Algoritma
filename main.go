package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

//go:embed web
var webFS embed.FS

var (
	movies       []Movie
	loadedAt     time.Time
	loadDuration time.Duration
)

func main() {
	datasetPath := resolveDatasetPath()

	t0 := time.Now()
	var err error
	movies, err = loadMovies(datasetPath)
	if err != nil {
		log.Fatalf("gagal memuat dataset %q: %v", datasetPath, err)
	}
	loadDuration = time.Since(t0)
	loadedAt = time.Now()
	log.Printf("dataset %q dimuat: %d film, terurut by movieId, dalam %s",
		datasetPath, len(movies), loadDuration.Round(time.Millisecond))

	webSub, errSub := fs.Sub(webFS, "web")
	if errSub != nil {
		log.Fatalf("menyiapkan folder web: %v", errSub)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/search", handleSearch)
	mux.HandleFunc("GET /api/stats", handleStats)
	mux.HandleFunc("GET /api/benchmark", handleBenchmark)
	mux.HandleFunc("GET /{$}", handleIndex)
	mux.Handle("GET /web/", http.StripPrefix("/web/", http.FileServer(http.FS(webSub))))

	addr := ":8080"
	if v := os.Getenv("PORT"); v != "" {
		addr = ":" + strings.TrimPrefix(v, ":")
	}
	log.Printf("CineFind berjalan di http://localhost%s", addr)
	log.Fatal(http.ListenAndServe(addr, mux))
}

func resolveDatasetPath() string {
	p := os.Getenv("MOVIE_CSV")
	if p != "" {
		return p
	}

	candidates := []string{"movie.csv", filepath.Join("data", "movie.csv")}
	for i := 0; i < len(candidates); i++ {
		_, err := os.Stat(candidates[i])
		if err == nil {
			return candidates[i]
		}
	}
	return "movie.csv"
}

func handleIndex(w http.ResponseWriter, r *http.Request) {
	data, err := fs.ReadFile(webFS, "web/index.html")
	if err != nil {
		http.Error(w, "index tidak tersedia", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Write(data)
}

type searchResponse struct {
	Found     bool          `json:"found"`
	MovieID   int           `json:"movieId,omitempty"`
	Title     string        `json:"title,omitempty"`
	Genres    string        `json:"genres,omitempty"`
	Algo      string        `json:"algo"`
	ElapsedNs int64         `json:"elapsedNs"`
	Steps     []SearchStep  `json:"steps,omitempty"`
	Both      *bothResponse `json:"both,omitempty"`
}

type bothResponse struct {
	Iterative movieHit `json:"iterative"`
	Recursive movieHit `json:"recursive"`
	Same      bool     `json:"same"`
}

type movieHit struct {
	Found     bool   `json:"found"`
	MovieID   int    `json:"movieId,omitempty"`
	Title     string `json:"title,omitempty"`
	Genres    string `json:"genres,omitempty"`
	ElapsedNs int64  `json:"elapsedNs"`
}

type errorResponse struct {
	Error string `json:"error"`
}

type statsResponse struct {
	DatasetSize    int       `json:"datasetSize"`
	LoadedAt       time.Time `json:"loadedAt"`
	LoadDurationMs int64     `json:"loadDurationMs"`
	SortedBy       string    `json:"sortedBy"`
	SearchMethod   string    `json:"searchMethod"`
}

func handleSearch(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()

	rawID := strings.TrimSpace(q.Get("movieId"))
	if rawID == "" {
		writeJSON(w, http.StatusBadRequest, errorResponse{Error: "movieId wajib diisi"})
		return
	}
	target, err := strconv.Atoi(rawID)
	if err != nil {
		writeJSON(w, http.StatusBadRequest, errorResponse{Error: "movieId harus berupa angka"})
		return
	}

	algo := strings.ToLower(strings.TrimSpace(q.Get("algo")))
	if algo == "" {
		algo = "iterative"
	}
	trace := q.Get("trace") == "1" || q.Get("trace") == "true"

	if algo == "iterative" || algo == "iteratif" {
		resp := searchOne(target, "iterative", trace)
		writeJSON(w, http.StatusOK, resp)
	} else if algo == "recursive" || algo == "rekursif" {
		resp := searchOne(target, "recursive", trace)
		writeJSON(w, http.StatusOK, resp)
	} else if algo == "both" || algo == "compare" {
		writeJSON(w, http.StatusOK, searchBoth(target))
	} else {
		writeJSON(w, http.StatusBadRequest, errorResponse{Error: "algo harus iterative, recursive, atau both"})
	}
}

func searchOne(target int, algo string, trace bool) searchResponse {
	t0 := time.Now()
	var idx int
	var steps []SearchStep

	if algo == "iterative" {
		if trace {
			idx, steps = binarySearchIterativeTrace(movies, target)
		} else {
			idx = binarySearchIterative(movies, target)
		}
	} else {
		if trace {
			idx, steps = binarySearchRecursiveTrace(movies, target)
		} else {
			idx = binarySearchRecursive(movies, target)
		}
	}
	elapsed := time.Since(t0).Nanoseconds()

	resp := searchResponse{Algo: algo, ElapsedNs: elapsed, Steps: steps}
	if idx >= 0 {
		m := movies[idx]
		resp.Found = true
		resp.MovieID = m.MovieID
		resp.Title = m.Title
		resp.Genres = m.Genres
	}
	return resp
}

func searchBoth(target int) searchResponse {
	t0 := time.Now()
	iIdx := binarySearchIterative(movies, target)
	iElapsed := time.Since(t0).Nanoseconds()

	t1 := time.Now()
	rIdx := binarySearchRecursive(movies, target)
	rElapsed := time.Since(t1).Nanoseconds()

	both := bothResponse{
		Iterative: hitAt(iIdx, iElapsed),
		Recursive: hitAt(rIdx, rElapsed),
	}
	both.Same = (iIdx >= 0) == (rIdx >= 0)
	if both.Same && iIdx >= 0 {
		both.Same = movies[iIdx].MovieID == movies[rIdx].MovieID
	}

	resp := searchResponse{Algo: "both", Found: both.Iterative.Found}
	if both.Iterative.Found {
		resp.MovieID = both.Iterative.MovieID
		resp.Title = both.Iterative.Title
		resp.Genres = both.Iterative.Genres
	}
	resp.Both = &both
	return resp
}

func hitAt(idx int, elapsed int64) movieHit {
	if idx < 0 {
		return movieHit{Found: false, ElapsedNs: elapsed}
	}
	m := movies[idx]
	return movieHit{Found: true, MovieID: m.MovieID, Title: m.Title, Genres: m.Genres, ElapsedNs: elapsed}
}

func handleStats(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, statsResponse{
		DatasetSize:    len(movies),
		LoadedAt:       loadedAt.UTC(),
		LoadDurationMs: loadDuration.Milliseconds(),
		SortedBy:       "movieId ascending",
		SearchMethod:   "binary search pada slice di memori",
	})
}

func handleBenchmark(w http.ResponseWriter, r *http.Request) {
	iterations := 20000
	if v := r.URL.Query().Get("iterations"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			iterations = n
		}
	}
	sizes, err := parseSizes(r.URL.Query().Get("sizes"), len(movies))
	if err != nil {
		writeJSON(w, http.StatusBadRequest, errorResponse{Error: err.Error()})
		return
	}
	report := runBenchmark(movies, iterations, sizes)
	writeJSON(w, http.StatusOK, report)
}

// parseSizes membaca ukuran input dari user, misalnya "10, 500, 2000".
// Jika kosong, dipakai ukuran bawaan.
func parseSizes(raw string, max int) ([]int, error) {
	if strings.TrimSpace(raw) == "" {
		return benchSizes(max), nil
	}
	parts := strings.Split(raw, ",")
	if len(parts) > 10 {
		return nil, fmt.Errorf("maksimal 10 ukuran input")
	}
	sizes := []int{}
	for _, p := range parts {
		n, err := strconv.Atoi(strings.TrimSpace(p))
		if err != nil || n < 1 || n > max {
			return nil, fmt.Errorf("ukuran input harus angka 1 sampai %d, dipisah koma, tanpa titik", max)
		}
		sizes = append(sizes, n)
	}
	slices.Sort(sizes)
	return slices.Compact(sizes), nil
}

func writeJSON(w http.ResponseWriter, status int, data interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	err := json.NewEncoder(w).Encode(data)
	if err != nil {
		log.Printf("gagal menulis response JSON: %v", err)
	}
}
