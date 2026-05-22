"""
Phone number normalization utility.

All phone numbers entering the system MUST pass through normalize_phone().
Do NOT duplicate this logic elsewhere — always import from this module.
"""
import re


def normalize_phone(raw: str) -> str:
    """
    Normalize an Egyptian phone number to the international format: 20XXXXXXXXXX (12 digits).

    Accepted input formats:
        01012345678       → 201012345678
        +201012345678     → 201012345678
        201012345678      → 201012345678
        +20 101 234 5678  → 201012345678

    Raises:
        ValueError: if the resulting number is not exactly 12 digits starting with '20'.
    """
    if not raw or not isinstance(raw, str):
        raise ValueError("يجب أن يكون رقم الهاتف نصاً غير فارغ.")

    # Strip spaces, dashes, parentheses, dots
    cleaned = re.sub(r"[\s\-\(\)\.]", "", raw)

    # Remove leading '+'
    if cleaned.startswith("+"):
        cleaned = cleaned[1:]

    # Replace leading '0' with country code '20'
    if cleaned.startswith("0"):
        cleaned = "20" + cleaned[1:]

    # Validate: must be exactly 12 digits starting with '20'
    if not re.fullmatch(r"20\d{10}", cleaned):
        raise ValueError(
            f"رقم الهاتف المصري غير صالح: '{raw}'. "
            "التنسيق المتوقع: 01XXXXXXXXX, +2001XXXXXXXXX, أو 2001XXXXXXXXX."
        )

    return cleaned
