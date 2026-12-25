package main

import (
	"math/rand"
	"time"
)

type BenchmarkResult struct {
	Size          int     `json:"size"`
	Algo          string  `json:"algo"`
	Case          string  `json:"case"`
	Runs          int     `json:"runs"`
	Rounds        int     `json:"rounds"`
	TotalNs       int64   `json:"totalNs"`
	AvgNs         float64 `json:"avgNs"`
	MinRoundAvgNs float64 `json:"minRoundAvgNs"`
	MaxRoundAvgNs float64 `json:"maxRoundAvgNs"`
}

type BenchmarkReport struct {
	DatasetSize int               `json:"datasetSize"`
	Iterations  int               `json:"iterations"`
	Rounds      int               `json:"rounds"`
	Sizes       []int             `json:"sizes"`
	Results     []BenchmarkResult `json:"results"`
	StartedAt   time.Time         `json:"startedAt"`
	DurationMs  int64             `json:"durationMs"`
}

const benchRounds = 7

const minRoundDuration = 10 * time.Millisecond

var benchSink int

func runBenchmark(movies []Movie, iterations int) BenchmarkReport {
	if iterations <= 0 {
		iterations = 20000
	}
	if iterations > 200000 {
		iterations = 200000
	}

	started := time.Now()
	sizes := benchSizes(len(movies))
	rng := rand.New(rand.NewSource(42))

	report := BenchmarkReport{
		DatasetSize: len(movies),
		Iterations:  iterations,
		Rounds:      benchRounds,
		Sizes:       sizes,
		StartedAt:   started.UTC(),
	}

	results := make([]BenchmarkResult, len(sizes)*6)
	resultIndex := 0

	for i := 0; i < len(sizes); i++ {
		size := sizes[i]
		part := movies[:size]

		bestTargets := make([]int, iterations)
		middle := (size - 1) / 2
		for j := 0; j < iterations; j++ {
			bestTargets[j] = part[middle].MovieID
		}

		hitTargets := make([]int, iterations)
		for j := 0; j < iterations; j++ {
			hitTargets[j] = part[rng.Intn(size)].MovieID
		}

		missTargets := make([]int, iterations)
		maxID := part[size-1].MovieID
		for j := 0; j < iterations; j++ {
			missTargets[j] = maxID + 1 + rng.Intn(1000000)
		}

		results[resultIndex] = benchAlgo("iterative", "best", part, bestTargets, iterations)
		resultIndex++
		results[resultIndex] = benchAlgo("recursive", "best", part, bestTargets, iterations)
		resultIndex++
		results[resultIndex] = benchAlgo("iterative", "hit", part, hitTargets, iterations)
		resultIndex++
		results[resultIndex] = benchAlgo("recursive", "hit", part, hitTargets, iterations)
		resultIndex++
		results[resultIndex] = benchAlgo("iterative", "miss", part, missTargets, iterations)
		resultIndex++
		results[resultIndex] = benchAlgo("recursive", "miss", part, missTargets, iterations)
		resultIndex++
	}

	report.Results = results
	report.DurationMs = time.Since(started).Milliseconds()
	return report
}

func runSearch(algo string, part []Movie, target int) int {
	if algo == "recursive" {
		return binarySearchRecursive(part, target)
	}
	return binarySearchIterative(part, target)
}

func benchAlgo(algo string, caseName string, part []Movie, targets []int, iterations int) BenchmarkResult {
	for i := 0; i < iterations; i++ {
		benchSink += runSearch(algo, part, targets[i])
	}

	var total int64
	minAvg := 0.0
	maxAvg := 0.0

	totalRuns := 0
	for r := 0; r < benchRounds; r++ {
		t0 := time.Now()
		local := 0
		runs := 0
		var elapsed time.Duration
		// ulangi sampai cukup lama supaya terbaca oleh timer (penting di Windows)
		for elapsed < minRoundDuration {
			for i := 0; i < iterations; i++ {
				local += runSearch(algo, part, targets[i])
			}
			runs += iterations
			elapsed = time.Since(t0)
		}
		el := elapsed.Nanoseconds()
		benchSink += local
		total += el
		totalRuns += runs

		avg := float64(el) / float64(runs)
		if r == 0 || avg < minAvg {
			minAvg = avg
		}
		if r == 0 || avg > maxAvg {
			maxAvg = avg
		}
	}

	overall := float64(total) / float64(totalRuns)
	return BenchmarkResult{
		Size: len(part), Algo: algo, Case: caseName,
		Runs: totalRuns, Rounds: benchRounds,
		TotalNs: total, AvgNs: overall,
		MinRoundAvgNs: minAvg, MaxRoundAvgNs: maxAvg,
	}
}

func benchSizes(n int) []int {
	candidates := []int{100, 1000, 5000, 10000, 25000, 50000, 100000}
	sizes := make([]int, len(candidates)+1)
	count := 0

	for i := 0; i < len(candidates); i++ {
		if candidates[i] <= n {
			sizes[count] = candidates[i]
			count++
		}
	}

	if n > 0 && (count == 0 || sizes[count-1] != n) {
		sizes[count] = n
		count++
	}

	return sizes[:count]
}
