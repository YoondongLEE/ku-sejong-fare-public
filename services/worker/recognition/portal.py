"""포털 학적 화면에서 한 사람의 이름·학번·상태를 같은 영역에서 확인한다."""
import re
from PIL import ImageFilter, ImageChops

from . import engine
from .engine import png


def monitor_pass(source, width):
    # Local background subtraction for photographs of a PC monitor.
    """모니터 촬영본의 배경 밝기 차이를 보정한다."""
    w = min(width, source.width)
    im = source.resize((w, round(source.height * w / source.width)))
    diff = ImageChops.subtract(im, im.filter(ImageFilter.GaussianBlur(10)), offset=255)
    clean = diff.point(lambda v: max(0, min(255, (v - 175) * 4)))
    rows = []
    page = engine.recognize(png(clean), 11, True, layout=rows)
    layout = portal_layout(clean, rows)
    if layout and layout["desktop"]:
        layout["monitor"] = page
        return layout


def monitor_profile(source):
    # Scaling can change how the badge and its neighbours are segmented.
    # Select a complete layout, never combine names or IDs across passes.
    """배율별 후보에서 온전한 인적 사항 한 묶음을 선택한다."""
    best = None
    for w in dict.fromkeys(min(source.width, n) for n in (1800, 1550, 2050)):
        layout = monitor_pass(source, w)
        if not layout:
            continue
        if best and any(
            layout[k]["text"] != best[k]["text"] for k in ("digits", "status", "name")
        ):
            return None
        if not best or min(
            layout[k]["confidence"] for k in ("digits", "status", "name")
        ) > min(best[k]["confidence"] for k in ("digits", "status", "name")):
            best = layout
    return best


def enrollment_notice(rows, grade):
    # A future leave is a qualifier of the current status. Require the
    # complete notice, either on one line or aligned across the grade badge.
    """학년 옆 상태에 딸린 휴학 예정 안내를 확인한다."""
    _, _, y, right, bottom, _ = grade
    h = bottom - y
    for text, x, top, end, base, score in rows:
        if not right <= x < right + 4 * h or not y - 2 * h < top < bottom:
            continue
        label = text.replace("（", "(").replace("）", ")")
        if label == "재학(군입대휴학예정)" and abs(top + base - y - bottom) <= h:
            yield ("재학", x, top, end, base, score)
        elif label == "재학(군입대휴학" and top <= y + h / 2:
            for tail, left, t, _, b, confidence in rows:
                if (
                    tail in ("예정)", "예정）")
                    and abs(left - x) <= h / 2
                    and base - h / 3 <= t <= base + h
                    and b > base
                    and abs(top + b - y - bottom) <= h
                ):
                    yield ("재학", x, top, end, b, min(score, confidence))


def badge_rows(rows):
    # Sparse mode keeps the columns separate. Locate the grade badge and
    # its adjacent status, then the number and name in that same column.
    """학년 표시와 인접한 학적 상태의 기준 행을 찾는다."""
    badges = [row for row in rows if re.fullmatch(r"\d{1,2}학(?:년|기)", row[0])]
    if len(badges) != 1:
        return
    grade, x, y, right, bottom, _ = badges[0]
    h = bottom - y
    states = [
        r
        for r in rows
        if right <= r[1] < right + 4 * h
        and abs(r[2] + r[4] - y - bottom) <= h
        and re.fullmatch(r"[가-힣]{2,10}", r[0])
    ]
    states.extend(enrollment_notice(rows, badges[0]))
    # Sparse OCR sometimes inserts punctuation between two intact digits.
    # Such a row locates the numeric cell only, never supplies an ID.
    numbers = [
        r
        for r in rows
        if x - 3 * h <= r[1] <= x + h
        and y - 4 * h <= r[2]
        and r[4] <= y
        and re.fullmatch(r"\d{9,11}|(?=.{11}$)\d+[?.,·]\d+", r[0])
    ]
    if len(numbers) != 1 or len(states) != 1:
        return
    return badges[0], states[0], numbers[0]


def portal_layout(gray, rows, native=None, pages=(), *, clipped=False):
    """같은 열에 있는 학번과 이름을 읽고 학과·과정 영역을 구분한다."""
    badge = badge_rows(rows)
    if not badge:
        return
    grade_row, state, number = badge
    grade, bottom = grade_row[0], grade_row[4]
    original, left, top, end, base, confidence = number
    height = base - top
    if height < 8 or not 4 * height <= end - left <= 12 * height:
        return
    names = [
        r
        for r in rows
        if abs(r[1] - left) <= height
        and top - 9 * height <= r[2]
        and r[4] < top
        and re.fullmatch(r"[가-힣]{2,6}", r[0])
        and r[0] != "기본정보"
    ]
    # On scrolled mobile pages the enlarged sparse pass can lose the first
    # stroke. Use that label only as a locator, never as program evidence.
    label = "[학악]과[/／]전공" if clipped else "학과[/／]?전공"
    departments = [r for r in rows if re.fullmatch(label, r[0])]
    if len(names) != 1 or len(departments) != 1:
        return
    name = names[0]
    dept = departments[0]
    desktop = dept[1] > end and name[2] - height < dept[2] < top
    if desktop:
        if not any(
            r[0] == "과정" and r[1] > dept[3] and abs(r[2] - dept[2]) < height
            for r in rows
        ):
            return
    elif not (dept[2] > bottom and dept[1] < left):
        return
    # No application data is used as an OCR hint. Read the entire numeric
    # cell with a Latin model to avoid Hangul OCR splitting one digit in two.
    pad = height // 3
    cell = gray.crop((max(0, left - pad), top - pad, end + pad, base + pad))
    digits = engine.recognize(png(cell), 7, True, lang="eng")
    if not original.isdecimal():
        # Require both full-page models and the independent cell read to
        # agree. Keep the noisy original so it cannot count as another vote.
        value = digits["text"]
        if (
            desktop
            or not re.fullmatch(r"(?:19|20)\d{8}", value)
            or digits["confidence"] < 88
            or re.sub(r"[?.,·]", "", original) != value
            or len(pages) != 2
        ):
            return
        for page in pages:
            profile = re.split(r"학\s*과\s*[/／]?\s*전\s*공|주민등록번호|계좌번호", page, 1)[0]
            if re.findall(r"(?<!\S)(?:19|20)\d{8}(?!\S)", profile) != [value]:
                return
    result = dict(
        desktop=desktop,
        grade=grade,
        digits=digits,
        name=dict(text=name[0], confidence=int(name[5]), scores=[name[5]]),
        status=dict(text=state[0], confidence=int(state[5]), scores=[state[5]]),
        original=dict(text=original, confidence=int(confidence), scores=[confidence]),
    )
    if desktop:
        # Read the department and course together, excluding the identity
        # and banking rows beneath them.
        band = gray.crop((dept[1] - pad, dept[2] - pad, gray.width, dept[4] + pad))
        result["program"] = engine.recognize(png(band), 7, True)
    elif native is not None:
        # Same name box at the native scale, without the adjacent portrait.
        _, x, y, r, b, _ = name
        scale = native.width / gray.width
        for field, margin in [("nameCell", 0.1), ("nameWide", 0.24)]:
            pad = (r - x) * margin
            bounds = tuple(
                round(v * scale) for v in (x - pad, y - pad, r + pad, b + pad)
            )
            if (
                0 <= bounds[0] < bounds[2] <= native.width
                and 0 <= bounds[1] < bounds[3] <= native.height
            ):
                cell = png(native.crop(bounds))
                result[field] = [
                    engine.recognize(cell, 7, True, lang=lang)
                    for lang in ("kor", "kor_best")
                ]
    return result


STUDENT_STATES = {"재학", "휴학", "수료", "초과학기", "졸업유예", "학사학위취득유예"}


def needs_native_check(profile, pages):
    # A geometrically valid sparse layout can still contain a confidently
    # wrong word. Never make the enhanced grid the sole source of truth.
    """보정된 화면을 원본과 대조해야 하는지 판정한다."""
    if profile["desktop"]:
        return False
    state = profile["status"]
    if state["text"] not in STUDENT_STATES:
        return not re.search("졸업|제적|자퇴|미재학|예정|수료후|학위수여", state["text"])
    number = profile["digits"]
    return (
        state["confidence"] < 88
        or number["confidence"] < 88
        or profile["original"]["text"] != number["text"]
        or not any("기본정보" in "".join(page.split()) for page in pages)
    )


def confirmed_native_profile(first, retry, native, rows, pages):
    # Only switch entire layouts for the same person and badge. Unknown
    # status text is never mapped to an eligible word by edit distance.
    """원본에서 인물과 학적 상태가 일치할 때만 대체 후보를 채택한다."""
    if not retry or retry["desktop"] or first["grade"] != retry["grade"]:
        return
    number = retry["digits"]["text"]
    if (
        not re.fullmatch(r"(19|20)\d{8}", number)
        or retry["digits"]["confidence"] < 88
        or first["digits"]["text"] != number
        or first["name"]["text"] != retry["name"]["text"]
    ):
        return
    for profile in (first, retry):
        raw = profile["original"]
        if (
            raw["confidence"] >= 88
            and re.fullmatch(r"(19|20)\d{8}", raw["text"])
            and raw["text"] != number
        ):
            return
    previous = first["status"]["text"]
    state = retry["status"]["text"]
    if not needs_native_check(first, pages):
        return
    if (
        previous == state
        and state in STUDENT_STATES
        and min(first["status"]["confidence"], retry["status"]["confidence"]) >= 88
    ):
        return retry
    # Never turn an explicit ineligible status, a different known state
    # or a wrapped notice into an eligible one by reading only a prefix.
    if state not in STUDENT_STATES and not needs_native_check(retry, pages):
        return
    badge = badge_rows(rows)
    if not badge or badge[0][0] != retry["grade"] or badge[1][0] != state:
        return
    _, x, y, right, bottom, _ = badge[1]
    pad = max(2, (bottom - y) // 4)
    cell = png(native.crop((x - pad, y - pad, right + pad, bottom + pad)))
    pair = [engine.recognize(cell, 7, True, lang=lang) for lang in ("kor", "kor_best")]
    value = "".join(pair[0]["text"].split())
    if (
        value not in STUDENT_STATES
        or any(
            label in STUDENT_STATES and label != value for label in (previous, state)
        )
        or any(
            "".join(v["text"].split()) != value
            or not v["scores"]
            or min(v["scores"]) < 88
            for v in pair
        )
    ):
        return
    # Require the whole line, never a substring of a future status.
    if not any(
        "".join(line.split()) == retry["grade"] + value
        for page in pages
        for line in page.splitlines()
    ):
        return
    return dict(retry, status=min(pair, key=lambda v: v["confidence"]))


def include_native_heading(sparse, original):
    # Scrolled screens may omit 기본정보. Keep the real native heading
    # and token scores together, without discarding any enhanced warnings.
    """스크롤된 화면에서 원본 제목과 판독 점수를 함께 보존한다."""
    lines = original["text"].splitlines()
    for i, line in enumerate(lines[:15]):
        if "".join(line.split()) != "학적정보":
            continue
        header = "\n".join(lines[: i + 1])
        if (
            "학사행정" in "".join(header.split())
            and len(header) < 256
            and len(header) + 1 + len(sparse["text"]) <= 12000
            and not re.search(r"\d{9}|기본정보|개인정보변경", "".join(header.split()))
        ):
            sparse["text"] = header + "\n" + sparse["text"]
            sparse["scores"] = (
                original["scores"][: len(header.split())] + sparse["scores"]
            )
            sparse["confidence"] = int(sum(sparse["scores"]) / len(sparse["scores"]))
        return
