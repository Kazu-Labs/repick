import unittest
from checkout import shipping, total


class CheckoutTests(unittest.TestCase):
    def test_shipping(self):
        self.assertEqual(shipping(60), 5)

    def test_quantities(self):
        self.assertEqual(total([{"price": 10, "quantity": 3}]), 30)
