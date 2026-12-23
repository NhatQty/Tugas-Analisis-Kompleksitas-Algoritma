package main

import (
	"encoding/csv"
	"fmt"
	"os"
	"strconv"
	"strings"
)

type Movie struct {
	MovieID int    `json:"movieId"`
	Title   string `json:"title"`
	Genres  string `json:"genres"`
}

func loadMovies(path string) ([]Movie, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("membuka dataset %s: %v", path, err)
	}

	reader := csv.NewReader(file)
	reader.LazyQuotes = true
	reader.FieldsPerRecord = -1

	rows, readErr := reader.ReadAll()
	file.Close()
	if readErr != nil {
		return nil, fmt.Errorf("membaca dataset: %v", readErr)
	}

	if len(rows) < 2 {
		return nil, fmt.Errorf("tidak ada data film valid")
	}

	movies := make([]Movie, len(rows)-1)
	count := 0

	for i := 1; i < len(rows); i++ {
		row := rows[i]
		if len(row) >= 3 {
			id, errID := strconv.Atoi(strings.TrimSpace(row[0]))
			if errID == nil {
				m := Movie{}
				m.MovieID = id
				m.Title = strings.TrimSpace(row[1])
				m.Genres = strings.TrimSpace(row[2])
				movies[count] = m
				count++
			}
		}
	}

	movies = movies[:count]

	if len(movies) == 0 {
		return nil, fmt.Errorf("tidak ada data film valid")
	}

	sortMoviesByMovieID(movies)

	return movies, nil
}

func sortMoviesByMovieID(movies []Movie) {
	if len(movies) < 2 {
		return
	}

	middle := len(movies) / 2

	left := make([]Movie, middle)
	right := make([]Movie, len(movies)-middle)
	for i := 0; i < middle; i++ {
		left[i] = movies[i]
	}
	for i := middle; i < len(movies); i++ {
		right[i-middle] = movies[i]
	}

	sortMoviesByMovieID(left)
	sortMoviesByMovieID(right)
	mergeMovies(left, right, movies)
}

func mergeMovies(left []Movie, right []Movie, result []Movie) {
	i := 0
	j := 0
	k := 0

	for i < len(left) && j < len(right) {
		if left[i].MovieID <= right[j].MovieID {
			result[k] = left[i]
			i++
		} else {
			result[k] = right[j]
			j++
		}
		k++
	}

	for i < len(left) {
		result[k] = left[i]
		i++
		k++
	}

	for j < len(right) {
		result[k] = right[j]
		j++
		k++
	}
}
