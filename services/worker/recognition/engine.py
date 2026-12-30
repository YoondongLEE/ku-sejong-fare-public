"""Tesseract 실행과 문서의 명암·이름 행 전처리."""
import csv
import io
import re
import subprocess
from PIL import Image, ImageOps


def recognize(data, mode=3, scored=False, anchors=None, lang="kor", layout=None):
    """이미지 바이트를 표준 입력으로 넘기고 단어별 점수와 위치를 복원한다."""
    out = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", lang, "--psm", str(mode), "tsv"],
        input=data,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        timeout=3 if mode in (7, 13) else 10,
        check=True,
    )
    lines = {}
    values = []
    boxes = {}
    for row in csv.DictReader(
        io.StringIO(out.stdout.decode()), delimiter="\t", quoting=csv.QUOTE_NONE
    ):
        word = row["text"]
        if row["level"] != "5" or not word.strip():
            continue
        key = (row["block_num"], row["par_num"], row["line_num"])
        lines.setdefault(key, []).append(word)
        values.append(float(row["conf"]))
        if anchors is not None or layout is not None:
            x, y, w, h = (int(row[k]) for k in ("left", "top", "width", "height"))
            boxes.setdefault(key, []).extend([(x, y, x + w, y + h)] * len(word))
    text = "\n".join(" ".join(v) for v in lines.values())
    if len(text) > 12000 or not values:
        text, values = "", []
    if layout is not None and text:
        offset = 0
        for key, words in lines.items():
            coords = boxes[key]
            x, y, r, b = zip(*coords)
            layout.append(
                (
                    "".join(words),
                    min(x),
                    min(y),
                    max(r),
                    max(b),
                    min(values[offset : offset + len(words)]),
                )
            )
            offset += len(words)
    if anchors is not None and text:
        for key, words in lines.items():
            ends = set()
            offset = 0
            for word in words:
                offset += len(word)
                ends.add(offset)
            for m in re.finditer("성명|이름", "".join(words)):
                a, b = boxes[key][m.start() : m.end()]
                # A token that includes the start of a name cannot delimit a value crop.
                if m.end() in ends:
                    anchors.append((a[0], min(a[1], b[1]), b[2], max(a[3], b[3])))
    result = {
        "text": text,
        "confidence": int(sum(values) / len(values)) if values else 0,
    }
    if scored:
        result["scores"] = [round(v, 2) for v in values]
    return result


def page_polarity(gray):
    # A dark browser bar or a covered portrait alone is not dark mode.
    # Check both margins and the whole page before reversing light text.
    """양쪽 여백과 본문의 밝기로 어두운 화면인지 구분한다."""
    w, h = gray.size
    hist = gray.histogram()
    if sum(hist[:86]) < 0.68 * w * h or sum(hist[135:]) < 0.003 * w * h:
        return gray
    margin = max(1, w // 12)
    for x in (0, w - margin):
        edge = gray.crop((x, 0, x + margin, h))
        if sum(edge.histogram()[:86]) < 0.7 * margin * h:
            return gray
    return ImageOps.invert(gray)


def enhanced(data):
    # Only the secondary OCR views are adjusted. Keep the first reading
    # and the submitted JPEG intact, including for the original-grid retry.
    """원본을 보존하면서 보조 판독용 대비를 조정한다."""
    with Image.open(io.BytesIO(data), formats=["JPEG"]) as img:
        if img.width * img.height > 8000000:
            raise ValueError()
        native = page_polarity(img.convert("L"))
        gray = ImageOps.autocontrast(native, cutoff=(0, 1))
        factor = min(2, 2400 / max(gray.size))
        size = tuple(max(1, round(n * factor)) for n in gray.size)
        gray = gray.resize(size, Image.Resampling.LANCZOS)
        gray = gray.point(lambda v: max(0, min(255, (v - 40) * 1.55)))
        return gray, native


def png(im):
    """잘라낸 영역을 메모리에서 무손실 PNG로 인코딩한다."""
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


def form_headers(gray):
    # Recover widely spaced labels missed by page OCR. Require two square
    # glyphs, a separate value column, and explicit label recognition.
    """글자가 떨어진 서식에서 항목명과 값의 위치를 찾는다."""
    scale = min(1, 800 / gray.width)
    small = gray.resize((int(gray.width * scale), int(gray.height * scale)))

    def runs(seq):
        """투영 결과에서 연속으로 표시된 구간의 시작과 끝을 구한다."""
        return [m.span() for m in re.finditer(rb"\x01+", bytes(seq))]

    # Only consider page interiors. Identify white gutters to exclude viewer borders.
    light = small.point(lambda p: 255 if p > 200 else 0)
    x0, x1 = 0, small.width
    if light.getbbox():
        x0, _, x1, _ = light.getbbox()
    if x1 - x0 < 100:
        return
    step = max(1, (x1 - x0) // 100)
    ink = small.crop((x0 + step, 0, x1 - step, small.height)).point(
        lambda p: 255 if p < 155 else 0
    )
    for y, b in runs(ink.getprojection()[1]):
        h = b - y
        if not (6 <= h <= small.height // 20):
            continue
        cols = runs(ink.crop((0, y, ink.width, b)).getprojection()[0])
        chunks = []
        for l, r in cols:
            if chunks and l - chunks[-1][1] < h * 0.7:
                chunks[-1][1] = r
            else:
                chunks.append([l, r])
        if not 3 <= len(chunks) <= 10:
            continue
        if chunks[-1][1] >= ink.width - step:
            continue
        (l, r), (left, right), (start, _) = chunks[:3]
        if not (
            0.4 * h <= r - l <= 1.5 * h
            and 0.4 * h <= right - left <= 1.5 * h
            and h < left - r <= 7 * h
            and start - right >= h
        ):
            continue
        yield tuple(
            round(i / scale)
            for i in (x0 + step + l, y, x0 + step + right, b, x1 - step)
        )


def spaced_label(gray):
    """간격이 넓은 항목명의 판독 결과를 확인한다."""
    hits = []
    candidates = list(form_headers(gray))
    if len(candidates) > 6:
        return None
    for x, y, r, b, end in candidates:
        h = b - y
        label = gray.crop((x - h // 2, y - h // 3, r + h // 2, b + h // 3))
        reading = recognize(png(label), 7, True)
        if (
            "".join(reading["text"].split()) in ("성명", "이름")
            and reading["confidence"] >= 88
        ):
            hits.append(((x, y, r, b), end))
    return hits[0] if len(hits) == 1 else None


def name_crops(gray, anchors):
    # Locate a single physical row. Do not guess a location from page size or
    # applicant input. Keep the entire right side, including possible suffixes.
    """확인된 이름 행 전체를 서로 다른 배율로 준비한다."""
    candidates = []
    for x, y, right, bottom in anchors:
        h = bottom - y
        if 8 <= h <= gray.height / 8 and 1.05 * h <= right - x <= 9 * h:
            candidates.append((x, y, right, bottom))
    if not candidates:
        return
    x, y, right, bottom = min(candidates, key=lambda b: b[2] - b[0])
    h = bottom - y
    if any(
        abs((t + b) - (y + bottom)) > h or abs(l - x) > 2 * h
        for l, t, r, b in candidates
    ):
        return
    top, end = max(0, y - h // 3), min(gray.height, bottom + h // 3)
    # Ignore only a continuous dark viewer margin outside the page. A
    # suffix or a bar inside the page must still be read with the name.
    light = gray.point(lambda v: 255 if v > 235 else 0).getbbox()
    page_end = light[2] if light else gray.width
    if (
        right < page_end < gray.width
        and gray.crop(
            (page_end + min(3, gray.width - page_end - 1), top, gray.width, end)
        ).getextrema()[1]
        < 95
    ):
        gray = gray.crop((0, 0, page_end, gray.height))
    row = gray.crop((max(0, x - h // 2), top, gray.width, end))
    # Shrink only wide horizontal whitespace, never remove printed strokes.
    def packed(im, threshold):
        """글자의 획은 보존하고 글자 사이의 긴 여백만 줄인다."""
        ink = im.point(lambda v: 255 if v < threshold else 0)
        columns = ink.getprojection()[0]
        groups = list(re.finditer(rb"\x01+", bytes(columns)))
        if not groups or len(groups) > 200:
            return None
        out = Image.new("L", im.size, 255)
        dest = prev = 0
        for group in groups:
            left, last = group.span()
            if prev:
                dest += min(left - prev, h // 4)
            out.paste(im.crop((left, 0, last, im.height)), (dest, 0))
            dest += last - left
            prev = last
        return out.crop((0, 0, dest, im.height))

    for kind, im in [("row", row), ("value", gray.crop((right, top, gray.width, end)))]:
        if im.width < h:
            continue
        crop = packed(im, 160)
        if crop is None or crop.width < h or crop.width > h * 48:
            continue
        if kind == "value":
            # Tesseract's line layout sometimes drops a short name entirely.
            # Normalize at two scales without merging adjacent strokes.
            ink_box = im.point(lambda v: 255 if v < 155 else 0).getbbox()
            if ink_box:
                ink = im.crop(ink_box)
                if (
                    h * 0.6 <= ink.height <= 1.4 * h
                    and 1.3 <= ink.width / ink.height <= 9
                ):
                    w = round(ink.width * 48 * 0.9 / ink.height)
                    raw = ink.resize((w, 48), Image.Resampling.LANCZOS)
                    yield "word", png(ImageOps.expand(raw, border=(12, 16), fill=255))
                    normal = ink.resize(
                        (round(ink.width * 32 * 0.9 / ink.height), 32),
                        Image.Resampling.LANCZOS,
                    )
                    yield "normal", png(
                        ImageOps.expand(normal, border=(6, 13), fill=255)
                    )
        # Keep fine strokes in the longer labelled line at a larger scale.
        height = 88 if kind == "row" else 68
        w = round(crop.width * height / crop.height)
        scaled = crop.resize((w, height), Image.Resampling.LANCZOS)
        yield kind, png(ImageOps.expand(scaled, border=12, fill=255))


def graduation_page(texts):
    # Keep the original passes for manual review if they reveal an invalid
    # document, another title or multiple names (see certificate in screen.ts).
    """졸업 증빙으로 볼 수 있는 페이지를 선별한다."""
    warning = (
        r"제적|자퇴|견본|예시|샘플|미납|졸업예정|수료예정|발급취소|사본확인용|미재학"
        r"|(?:재학|휴학|수료|졸업유예)증명서|학사학위취득유예확인서"
    )
    return any("졸업증명서" in text for text in texts) and not any(
        re.search(warning, text) or len(re.findall("성명|이름", text)) > 1 for text in texts
    )
