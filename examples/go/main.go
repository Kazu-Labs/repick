package main

func delivery(subtotal int) int {
	if subtotal >= 75 {
		return 0
	}
	return 5
}

func main() {
	if delivery(60) != 5 {
		panic("Unexpected shipping fee")
	}
}
