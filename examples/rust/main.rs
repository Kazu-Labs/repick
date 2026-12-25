fn delivery(subtotal: u32) -> u32 {
    if subtotal >= 75 { 0 } else { 5 }
}

fn main() {
    assert_eq!(delivery(60), 5);
}
