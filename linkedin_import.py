import csv
import io
import re
import warnings
from pathlib import PurePosixPath
from urllib.parse import urlsplit
from zipfile import BadZipFile, ZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException


MAX_ROWS = 15000
MAX_UNPACKED = 40 * 1024**2
COUNT_HEADERS = {
    "impressions": ("impressions", "post impressions", "total impressions"),
    "reach": ("reach", "members reached", "unique reach", "unique impressions"),
    "followers": ("new followers", "followers gained", "followers gained from this post"),
    "leads": ("leads", "leads generated", "lead form submissions"),
    "reactions": ("reactions", "likes"),
    "comments": ("comments",),
    "reposts": ("reposts", "shares"),
    "engagements": ("engagements", "total engagements"),
    "linkClicks": ("link clicks", "clicks"),
}
HEADERS = {
    **COUNT_HEADERS,
    "url": ("post url", "post link", "linkedin post url", "sharelink", "share link", "url", "post"),
    "text": ("sharecommentary", "share commentary", "post text", "post content", "text", "content", "commentary", "description"),
    "date": ("post publish date", "post publication date", "publish date", "published on", "shared date", "date", "created at"),
}


def normalize(value):
    return " ".join(re.findall(r"[a-z0-9]+", str(value or "").lower()))


def count(value):
    if isinstance(value, bool):
        return None
    raw = re.sub(r"[,\s]", "", str(value or "0") if value == 0 else str(value or ""))
    if re.fullmatch(r"\d+(?:\.0+)?", raw):
        number = int(raw.split(".")[0])
        if number <= 1_000_000_000:
            return number
    return None


def linkedin_post_url(value):
    value = str(value or "").strip()
    try:
        url = urlsplit(value)
        if url.scheme in ("http", "https") and url.hostname in ("linkedin.com", "www.linkedin.com") and url.path.startswith(("/posts/", "/feed/update/")):
            return f"https://www.linkedin.com{url.path.rstrip('/')}"
    except ValueError:
        pass
    return ""


def posts_in_rows(rows):
    fields = {}
    for index, row in enumerate(rows):
        if index >= MAX_ROWS:
            raise ValueError("This export has too many rows. Export a shorter date range.")
        cells = [normalize(value) for value in row]
        matches = {
            key: next((cells.index(alias) for alias in aliases if alias in cells), None)
            for key, aliases in HEADERS.items()
        }
        if matches["url"] is not None or matches["text"] is not None:
            fields = {key: pos for key, pos in matches.items() if pos is not None}
            continue
        if not fields:
            continue

        def cell(key):
            pos = fields.get(key, len(row))
            return row[pos] if pos < len(row) else None

        url = linkedin_post_url(cell("url"))
        text = str(cell("text") or "").strip()
        if not url and (not text or not (cell("date") or any(cell(key) is not None for key in COUNT_HEADERS))):
            continue
        numbers = {key: value for key in COUNT_HEADERS if (value := count(cell(key))) is not None}
        yield {"url": url, "text": text[:1200], "date": str(cell("date") or "")[:50], "metrics": numbers}


def csv_rows(data):
    try:
        text = data.decode("utf-8-sig")
    except UnicodeError as error:
        raise ValueError("Save the CSV as UTF-8 and try again.") from error
    if "\x00" in text:
        raise ValueError("The CSV contains unsupported characters.")
    try:
        dialect = csv.Sniffer().sniff(text[:8192], delimiters=",;\t")
    except csv.Error:
        dialect = "excel"
    return csv.reader(io.StringIO(text, newline=""), dialect)


def workbook_posts(data):
    with ZipFile(io.BytesIO(data)) as archive:
        if len(archive.infolist()) > 512 or sum(item.file_size for item in archive.infolist()) > MAX_UNPACKED:
            raise ValueError("This spreadsheet is too large. Export a shorter date range.")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True, keep_links=False)
    try:
        return [post for sheet in workbook.worksheets for post in posts_in_rows(sheet.values)]
    finally:
        workbook.close()


def extract_posts(data, extension):
    try:
        if extension == "csv":
            return list(posts_in_rows(csv_rows(data)))
        if extension == "xlsx":
            return workbook_posts(data)
        with ZipFile(io.BytesIO(data)) as archive:
            entries = [
                entry for entry in archive.infolist()
                if PurePosixPath(entry.filename).name.lower() in {"shares.csv", "posts.csv"}
            ]
            if len(entries) > 10 or sum(entry.file_size for entry in entries) > MAX_UNPACKED:
                raise ValueError("This archive has too much post data. Upload Shares.csv directly.")
            return [post for entry in entries for post in posts_in_rows(csv_rows(archive.read(entry)))]
    except (BadZipFile, InvalidFileException, KeyError, RuntimeError, csv.Error, SyntaxError, OSError) as error:
        raise ValueError("This export could not be read. Try a fresh copy from LinkedIn.") from error
