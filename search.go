package main

func binarySearchIterative(movies []Movie, target int) int {
	low, high := 0, len(movies)-1
	for low <= high {
		mid := low + (high-low)/2
		if movies[mid].MovieID == target {
			return mid
		} else if movies[mid].MovieID < target {
			low = mid + 1
		} else {
			high = mid - 1
		}
	}
	return -1
}

func binarySearchRecursive(movies []Movie, target int) int {
	return binarySearchRecursiveRange(movies, target, 0, len(movies)-1)
}

func binarySearchRecursiveRange(movies []Movie, target, low, high int) int {
	if low > high {
		return -1
	}
	mid := low + (high-low)/2
	if movies[mid].MovieID == target {
		return mid
	} else if movies[mid].MovieID < target {
		return binarySearchRecursiveRange(movies, target, mid+1, high)
	} else {
		return binarySearchRecursiveRange(movies, target, low, mid-1)
	}
}

type SearchStep struct {
	Step      int    `json:"step"`
	Low       int    `json:"low"`
	Mid       int    `json:"mid"`
	High      int    `json:"high"`
	MidValue  int    `json:"midValue"`
	MidTitle  string `json:"midTitle,omitempty"`
	Decision  string `json:"decision"`
	Found     bool   `json:"found"`
	OutOfStep bool   `json:"outOfRange,omitempty"`
}

type traceData struct {
	steps [64]SearchStep
	count int
}

func recordStep(data *traceData, step SearchStep) {
	if data.count < 64 {
		step.Step = data.count + 1
		data.steps[data.count] = step
		data.count++
	}
}

func binarySearchIterativeTrace(movies []Movie, target int) (int, []SearchStep) {
	low, high := 0, len(movies)-1
	var data traceData

	for low <= high {
		mid := low + (high-low)/2
		if mid < 0 || mid >= len(movies) {
			break
		}
		step := SearchStep{
			Low: low, Mid: mid, High: high,
			MidValue: movies[mid].MovieID, MidTitle: movies[mid].Title,
		}
		if movies[mid].MovieID == target {
			step.Decision = "mid == target, ditemukan"
			step.Found = true
			recordStep(&data, step)
			return mid, data.steps[:data.count]
		} else if movies[mid].MovieID < target {
			step.Decision = "mid < target, pindah ke kanan (low = mid+1)"
			low = mid + 1
		} else {
			step.Decision = "mid > target, pindah ke kiri (high = mid-1)"
			high = mid - 1
		}
		recordStep(&data, step)
	}

	recordStep(&data, SearchStep{
		Low: low, High: high,
		Decision: "low > high, target tidak ada dalam dataset",
	})
	return -1, data.steps[:data.count]
}

func binarySearchRecursiveTrace(movies []Movie, target int) (int, []SearchStep) {
	var data traceData
	idx := binarySearchRecursiveRangeTrace(movies, target, 0, len(movies)-1, &data)
	return idx, data.steps[:data.count]
}

func binarySearchRecursiveRangeTrace(movies []Movie, target, low, high int, data *traceData) int {
	if low > high {
		recordStep(data, SearchStep{
			Low: low, High: high,
			Decision: "low > high, target tidak ada dalam dataset",
		})
		return -1
	}

	mid := low + (high-low)/2
	step := SearchStep{
		Low: low, Mid: mid, High: high,
		MidValue: movies[mid].MovieID, MidTitle: movies[mid].Title,
	}

	if movies[mid].MovieID == target {
		step.Decision = "mid == target, ditemukan"
		step.Found = true
		recordStep(data, step)
		return mid
	} else if movies[mid].MovieID < target {
		step.Decision = "mid < target, panggil rekursi kanan (mid+1, high)"
		recordStep(data, step)
		return binarySearchRecursiveRangeTrace(movies, target, mid+1, high, data)
	} else {
		step.Decision = "mid > target, panggil rekursi kiri (low, mid-1)"
		recordStep(data, step)
		return binarySearchRecursiveRangeTrace(movies, target, low, mid-1, data)
	}
}
