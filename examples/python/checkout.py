def shipping(subtotal):
    return 0 if subtotal >= 75 else 5


def total(items):
    return sum(item["price"] * item["quantity"] for item in items)
