"""Made-up personal values. Identifiers use forms that are never issued, so none can belong to a real person."""
from random import Random
from string import ascii_uppercase, digits

Place = tuple[str, str, str]

FIRST_NAMES = (
    "Aarav Aditi Ajay Amit Ananya Anil Anita Arjun Asha Bhavna Chetan Deepa Dinesh Divya Farhan Gaurav Geeta Harish "
    "Imran Isha Jaya Jignesh Kavita Kiran Lakshmi Mahesh Manish Meena Mohan Nandini Neha Nikhil Pooja Pradeep Priya "
    "Rahul Rajesh Rekha Ritu Rohan Sanjay Savita Shreya Sunil Sunita Tanvi Usha Varun Vijay Yasmin"
).split()
LAST_NAMES = (
    "Agarwal Ansari Bose Chauhan Chavan Das Desai Deshmukh Dutta Gowda Gupta Iyer Jadhav Jain Joshi Kapoor Khan Kulkarni "
    "Kumar Mehta Mishra Nair Pandey Parmar Patel Patil Pillai Prajapati Rao Rathod Reddy Shah Sharma Shaikh Singh "
    "Solanki Thakur Trivedi Verma Yadav"
).split()
STREETS = "Station Road,Gandhi Marg,Nehru Nagar,Temple Street,Market Road,Shivaji Chowk,Lake View Road,College Road".split(",")


def _digits(rng: Random, count: int) -> str:
    return "".join(rng.choices(digits, k=count))


def _letters(rng: Random, count: int) -> str:
    return "".join(rng.choices(ascii_uppercase, k=count))


PROVIDERS = {
    "IN_NAME": lambda rng, place: f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}",
    # Indian mobile numbers start with 6 to 9
    "IN_PHONE": lambda rng, place: "5" + _digits(rng, 9),
    # example.com is reserved and receives no mail
    "EMAIL": lambda rng, place: f"{rng.choice(FIRST_NAMES).lower()}.{_digits(rng, 6)}@example.com",
    "IN_ADDRESS": lambda rng, place: f"{rng.randint(1, 250)}, {rng.choice(STREETS)}, {place[1]}",
    # Aadhaar numbers never start with 0 or 1
    "IN_AADHAAR": lambda rng, place: "1" + _digits(rng, 11),
    # The fourth letter of a PAN is the holder type; X is not one
    "IN_PAN": lambda rng, place: f"{_letters(rng, 3)}X{_letters(rng, 1)}{_digits(rng, 4)}{_letters(rng, 1)}",
    "ACCOUNT_NUMBER": lambda rng, place: "9" + _digits(rng, 13),
    "IN_STATE": lambda rng, place: place[0],
    "IN_DISTRICT": lambda rng, place: place[1],
    "IN_PINCODE": lambda rng, place: place[2],
    "MASK": lambda rng, place: "REDACTED",
}
