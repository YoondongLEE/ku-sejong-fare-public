"""모바일 캡처의 사진과 이름이 붙어 읽힌 경우 원본 좌표로 다시 판독한다."""
import re
from PIL import Image

from . import engine
from .engine import png
from .portal import badge_rows, portal_layout


def mobile_profile_retry(native, original_rows, text):
    # A portrait mask or faint divider can join the name to the gender
    # marker. Re-segment one complete page on another pixel grid.
    """새로운 배율에서 읽은 이름과 학번을 원본과 대조한다."""
    original = badge_rows(original_rows)
    if native.width >= native.height or not original:
        return
    grade, state, id_row = original
    number = id_row[0]
    if not re.fullmatch(r"(?:19|20)\d{8}", number):
        return
    width = 1120 if native.width == 1280 else 1280
    scale = min(width / native.width, 2600 / native.height, 2)
    size = (round(native.width * scale), round(native.height * scale))
    if size == native.size:
        return
    page = native.resize(size, Image.Resampling.LANCZOS)
    rows = []
    engine.recognize(png(page), 11, True, layout=rows)
    profile = portal_layout(page, rows, native)
    if not profile or profile["desktop"]:
        return
    # No applicant input is used. Keep only a complete, unique ID confirmed
    # both on the original grid and by the separate numeric-cell reader.
    if (
        profile["original"]["text"] != number
        or "".join(profile["digits"]["text"].split()) != number
    ):
        return
    if grade[0] != profile["grade"] or state[0] != profile["status"]["text"]:
        return
    # Validate the entire name, not a prefix of a longer name. Both language
    # models must also reproduce it from the same native name box.
    name = profile["name"]["text"]
    body = "".join(text.split())
    if body.count("기본정보") != 1 or body.count(number) != 1:
        return
    block = body.split("기본정보")[1]
    if number not in block[:100] or not re.match(
        re.escape(name) + r"(?:[_.·:|\-]+[남여])?(?![가-힣])", block
    ):
        return
    if not any(
        len(pair) == 2
        and all(
            "".join(v["text"].split()) == name and v["confidence"] >= 88 for v in pair
        )
        for pair in (profile.get("nameCell", []), profile.get("nameWide", []))
    ):
        return
    return profile


def mobile_column_retry(native, rows, pages):
    # When JPEG artefacts join the portrait and the name, use the unique
    # native number/grade column. Never use applicant input to locate text.
    """학번과 학년 열을 기준으로 잘리지 않은 이름 전체를 다시 확인한다."""
    anchor = badge_rows(rows)
    if not anchor or native.width >= native.height or len(pages) != 2:
        return
    grade, state, original = anchor
    number, x, y, right, bottom, confidence = original
    h = bottom - y
    if (
        not re.fullmatch(r"(19|20)\d{8}", number)
        or confidence < 70
        or h < 8
        or not 6 * h <= right - x <= 10 * h
        or not native.width * 0.3 < x < native.width * 0.65
        or y < 8 * h
        or right + h > native.width
        or x < h
        or not grade[0].endswith("학년")
        or state[5] < 88
    ):
        return
    # Require the complete name in both page models, in the same block,
    # plus a separate, intact number in at least one full-page reading.
    name_rows = []
    numbers = []
    programs = []
    confirm_column = confidence < 80
    for page in pages:
        body = "".join(page.split())
        if body.count("기본정보") != 1 or body.count("개인정보변경") != 1:
            return
        profile, _, program = body.split("기본정보")[1].partition("개인정보변경")
        program_line = re.match(r"([가-힣]{2})[/／]전공(.{2,80}?)과정학사과정", program)
        if not program_line:
            return
        programs.append(program_line.groups())
        # The neighbouring marker can be hidden or misread. Do not require
        # a gender token to locate the identity. Keep the entire Hangul run
        # until the independent name-cell reads establish its exact length.
        label = re.match(r"[가-힣]{2,7}(?![가-힣])", profile)
        if not label:
            return
        if grade[0] + state[0] not in profile[:100]:
            # Only the printed grade label can be damaged. A different
            # grade number, status, or a missing status cannot be inferred.
            damaged = grade[0][:-2] + r"[가-힣]년" + re.escape(state[0])
            if not any(
                re.fullmatch(damaged, line) and line in profile[:100]
                for line in ("".join(row.split()) for row in page.splitlines())
            ):
                return
            confirm_column = True
        name_rows.append(label[0])
        before_major = re.split(r"학\s*과\s*[/／]\s*전\s*공", page, 1)[0]
        ids = re.findall(r"(?<!\d)(?:19|20)\d{8}(?!\d)", before_major)
        if len(ids) > 1 or (
            ids
            and (ids != [number] or number + grade[0] + state[0] not in profile[:100])
        ):
            return
        numbers.extend(ids)
    if not numbers:
        return
    # A noisy field label is not a noisy department. One label must be
    # intact and both page models must agree on the entire value.
    if not any(key == "학과" for key, _ in programs) or programs[0][1] != programs[1][1]:
        return
    # Isolate a complete line above the Latin name. Never size the box
    # from a predicted name length. A wide gap separates the gender marker.
    left, top = x - h // 2, y - 8 * h
    ink = native.crop((left, top, right + h // 2, y - 3 * h)).point(
        lambda value: 255 if value < 160 else 0
    )
    bounds = ink.getbbox()
    if not bounds:
        return
    a, b, end, base = bounds
    if not (
        0 < b
        and base < ink.height
        and h * 0.8 <= base - b <= h * 1.8
        and abs(left + a - x) < h / 2
        and end < ink.width
    ):
        return
    gap = re.search(rb"\x00{%d,}" % h, bytes(ink.getprojection()[0])[a:end])
    if gap:
        end = a + gap.start()
    # Only a physically separate marker can be fused onto the end of a
    # name by page OCR. Never remove a syllable from the actual name cell.
    def candidates(row):
        """글자 간격이 확인되는 경우에만 성별 표지를 분리한 후보도 허용한다."""
        if gap and row.endswith(("남", "여")):
            return {row, row[:-1]}
        return {row}

    names = candidates(name_rows[0]) & candidates(name_rows[1])
    if not names:
        return
    pad = max(2, h // 3)
    cell = png(
        native.crop((left + a - pad, top + b - pad, left + end + pad, top + base + pad))
    )
    pair = [engine.recognize(cell, 7, True, lang=lang) for lang in ("kor", "kor_best")]
    name = "".join(pair[0]["text"].split())
    if name not in names or not 2 <= len(name) <= 6:
        return
    if not all(
        "".join(v["text"].split()) == name and v["scores"] and min(v["scores"]) >= 88
        for v in pair
    ):
        return
    digits = engine.recognize(
        png(native.crop((x - pad, y - pad, right + pad, bottom + pad))),
        7,
        True,
        lang="eng",
    )
    if digits["text"] != number or digits["confidence"] < 88:
        return
    if confirm_column:
        # A weak sparse row or damaged grade needs an isolated profile
        # column. An independent layout must see the same ID above the badge.
        column = native.crop((left, top, right + h, grade[4] + h // 2))
        extra = engine.recognize(png(column), 6, True, lang="kor_best")
        tokens = extra["text"].split()
        ids = [
            (t, s)
            for t, s in zip(tokens, extra["scores"])
            if re.fullmatch(r"(19|20)\d{8}", t)
        ]
        if (
            len(ids) != 1
            or ids[0][0] != number
            or ids[0][1] < 88
            or not "".join(tokens).endswith(number + grade[0] + state[0])
        ):
            return
    return dict(
        desktop=False,
        grade=grade[0],
        name=pair[0],
        nameCell=pair,
        status=dict(text=state[0], confidence=int(state[5]), scores=[state[5]]),
        digits=digits,
        original=dict(text=number, confidence=int(confidence), scores=[confidence]),
    )
