"""Prompt-injection isolation for untrusted transcripts, titles, and video metadata."""

import re


def sanitize_untrusted_text(raw: str, max_len: int = 20000) -> str:
    """Strip XML-like closing tags that could escape untrusted data delimiters."""
    cleaned = re.sub(r"</?\s*untrusted[^>]*>", "", raw, flags=re.IGNORECASE)
    return cleaned.strip()[:max_len]


def wrap_untrusted_transcript(transcript_text: str, filename: str = "") -> str:
    safe_name = sanitize_untrusted_text(filename, max_len=240)
    safe_body = sanitize_untrusted_text(transcript_text)
    return (
        "<untrusted_media_metadata>\n"
        f"filename: {safe_name}\n"
        "</untrusted_media_metadata>\n"
        "<untrusted_media_transcript>\n"
        f"{safe_body}\n"
        "</untrusted_media_transcript>"
    )
