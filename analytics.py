import re


LABELS = {
    "impressions": r"(?:post )?impressions?",
    "reach": r"(?:members? reached|unique (?:viewers?|reach)|reach)",
    "followers": r"(?:followers? (?:(?:gained|acquired)(?: from this post)?|from this post)|new followers?(?: from this post)?)",
    "leads": r"(?:leads?(?: generated)?|lead form submissions?)",
    "reactions": r"reactions?",
    "comments": r"comments?",
    "reposts": r"(?:reposts?|shares?)",
    "saves": r"saves?",
    "sends": r"sends?",
    "profileViews": r"profile (?:viewers?|views?)(?: from this post)?",
    "linkClicks": r"(?:link clicks?|clicks? on links?)",
    "videoViews": r"video views?",
}
NUMBER = r"[+]?(?:\d{1,3}(?:[, .\u00a0]\d{3})+|\d+)(?:\.\d+)?[KMBkmb]?"


def parse_count(value):
    value = value.lower().lstrip("+").replace(",", "").replace(" ", "").replace("\u00a0", "")
    magnitude = {"k": 1_000, "m": 1_000_000, "b": 1_000_000_000}.get(value[-1])
    count = round(float(value[:-1]) * magnitude) if magnitude else int(value.replace(".", ""))
    return count if 0 <= count <= 1_000_000_000 else None


def extract_metrics(text):
    lines = [line.strip(" \t|") for line in text.splitlines() if line.strip()]
    found = {}
    all_labels = re.compile(rf"^(?:{'|'.join(LABELS.values())})\s*:?$", re.I)
    order = next(
        (bool(re.fullmatch(NUMBER, left)) for left, right in zip(lines, lines[1:])
         if (re.fullmatch(NUMBER, left) and all_labels.fullmatch(right))
         or (all_labels.fullmatch(left) and re.fullmatch(NUMBER, right))),
        None,
    )
    for key, label in LABELS.items():
        same_line = re.compile(
            rf"^(?:({NUMBER})\s+{label}|{label}(?:\s*[:–-]\s*|\s+)({NUMBER}))$", re.I
        )
        label_only = re.compile(rf"^{label}\s*:?$", re.I)
        for index, line in enumerate(lines):
            match = same_line.fullmatch(line)
            value = next((group for group in match.groups() if group), None) if match else None
            if value is None and label_only.fullmatch(line):
                previous = lines[index - 1] if index else ""
                following = lines[index + 1] if index + 1 < len(lines) else ""
                # Keep the same label/value orientation across a list of adjacent metrics.
                adjacent = previous if order else following
                value = adjacent if re.fullmatch(NUMBER, adjacent) else None
            if value is not None:
                count = parse_count(value)
                if count is not None:
                    found[key] = count
                    break
    return found
