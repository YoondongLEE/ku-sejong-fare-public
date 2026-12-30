"""증빙 종류와 화면 비율에 따라 판독 순서와 재시도 범위를 결정한다."""
import io
import re
import subprocess
from PIL import Image, ImageFilter, ImageChops

from . import engine
from .engine import enhanced, graduation_page, name_crops, png, spaced_label
from .portal import (
    badge_rows,
    confirmed_native_profile,
    include_native_heading,
    monitor_profile,
    needs_native_check,
    portal_layout,
)
from .mobile import mobile_column_retry, mobile_profile_retry


def certificate_rows(native):
    # Separate dark printed rows from faint security patterns. Never use a
    # viewer's file name as the heading or infer the title from the form.
    """원본에서 증명서 판독에 필요한 행을 수집한다."""
    clean = native.point(lambda v: max(0, min(255, (v - 155) * 4 + 255)))
    ink = clean.point(lambda v: 255 if v < 160 else 0)
    for m in re.finditer(rb"\x01+", bytes(ink.getprojection()[1])):
        y, b = m.span()
        h = b - y
        if y > clean.height * 0.35:
            break
        if h < max(10, clean.height * 0.011):
            continue
        left, _, right, _ = ink.crop((0, y, ink.width, b)).getbbox()
        if not (
            4 * h < right - left < 12 * h
            and abs(left + right - clean.width) < clean.width * 0.18
        ):
            continue
        row = clean.crop(
            (max(0, left - h), y - h // 2, min(clean.width, right + h), b + h // 2)
        )
        row = row.resize(
            (round(row.width * 68 / row.height), 68), Image.Resampling.LANCZOS
        )
        title = engine.recognize(png(row), 7, True)
        if "".join(title["text"].split()) == "졸업증명서":
            return [title, engine.recognize(png(clean), 11, True)]
        break


def monitor_copy(data, *, after_timeout=False):
    # A photographed pixel grid can exhaust the OCR timeout before the
    # usual PC layout retry. Detect widespread fine texture at native size.
    """모니터 촬영본의 재판독 범위를 시간 여유에 맞춰 정한다."""
    with Image.open(io.BytesIO(data), formats=["JPEG"]) as image:
        if image.width * image.height > 8000000:
            raise ValueError()
        if image.width <= image.height:
            return
        if not after_timeout:
            gray = image.convert("L")
            smooth = gray.filter(ImageFilter.GaussianBlur(0.95))
            delta = ImageChops.difference(gray, smooth).histogram()
            if sum(delta[10:]) < 0.15 * gray.width * gray.height:
                return
        # Keep the original upload for storage and any consented Vision
        # fallback. All local OCR passes use the same complete page.
        buf = io.BytesIO()
        image.convert("RGB").filter(ImageFilter.GaussianBlur(0.95)).save(
            buf, format="JPEG", quality=95, subsampling=2
        )
        return buf.getvalue()


def read_jpeg(data, certificate=False):
    """업로드한 JPEG를 열고 증빙 유형에 맞는 판독 경로를 선택한다."""
    if not data.startswith(b"\xff\xd8\xff") or len(data) > 850000:
        raise ValueError()
    if not certificate:
        # Preserve row order in gallery details and transaction histories.
        # Sparse mode can recover text separated by icons, but never let it
        # override a conflicting amount, time, refund or travel status.
        rows = engine.recognize(data, 6)
        if not rows["text"] or rows["confidence"] >= 88:
            return rows
        sparse = engine.recognize(data, 11)

        def content(scan):
            text = "".join(scan["text"].split())
            # Ignore only a route separator (occasionally read as a stray
            # consonant) between Korean words. Preserve numeric punctuation.
            return re.sub(r"(?<=[가-힣])[→>ㄱ-ㅎ-](?=[가-힣])", "", text)

        if sparse["confidence"] >= 88 and content(sparse) == content(rows):
            return sparse
        return rows
    cleaned = monitor_copy(data)
    if cleaned:
        return read_certificate(cleaned)
    try:
        return read_certificate(data)
    except subprocess.TimeoutExpired:
        # Retry a less noisy landscape once, without retrying a failed
        # retry, portrait, or unrelated receipt.
        retry = monitor_copy(data, after_timeout=True)
        if not retry:
            raise
        return read_certificate(retry)


def scroll_profiles(native):
    # The long side of a scrolling capture was limited at upload. Re-read
    # just the top of the same page without clipping thin, grey strokes.
    """긴 스크롤 캡처에서 인적 사항 영역을 별도로 판독한다."""
    if native.height <= 3 * native.width or native.width >= 900:
        return []
    top = native.crop((0, 0, native.width, round(native.width * 1.48)))
    profiles = []
    for width in (960, 1120, 1280):
        size = (width, round(width * top.height / top.width))
        page = top.resize(size, Image.Resampling.LANCZOS)
        profiles.append(engine.recognize(png(page), 6, True))
    return profiles


def read_certificate(data):
    """전체 화면과 보조 영역을 순서대로 읽고 검토 근거를 보존한다."""
    anchors = []
    result = engine.recognize(data, scored=True, anchors=anchors)
    # Only one evidence image. Never combine applicants or independent files.
    gray, native = enhanced(data)
    ratio = gray.height / native.height
    original_anchors = [tuple(round(n * ratio) for n in box) for box in anchors]
    anchors = original_anchors.copy()
    corrected = png(gray)
    rows = []
    result["variants"] = [
        engine.recognize(corrected, 6, True, anchors),
        engine.recognize(corrected, 11, True, anchors, layout=rows),
    ]
    # KUPID has no 성명 label. Use a second language model for its
    # basic-information block without sending applicant input to OCR.
    texts = ["".join(p["text"].split()) for p in [result, *result["variants"]]]
    if any("기본정보" in text for text in texts):
        try:
            profiles = scroll_profiles(native)
            if profiles:
                result["scroll"] = profiles
        except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
            pass  # Keep the full-page checks even if a retry times out.
    clipped = (
        native.height > native.width
        and not any("기본정보" in t for t in texts)
        and any("학적정보" in t for t in texts)
        and any("개인정보변경" in t for t in texts)
        and any(re.fullmatch("악과[/／]전공", r[0]) for r in rows)
        and bool(badge_rows(rows))
    )
    if (
        clipped
        or any("학적정보" in text and "기본정보" in text for text in texts)
        or (
            any(re.search("학과[/／]?전공", t) for t in texts)
            and any("개인정보변경" in t for t in texts)
        )
    ):
        # PSM 3 reorders sparse mobile layouts into columns. Keep the
        # unscaled text and use the same row layout for the high-accuracy pass.
        result.update(engine.recognize(data, 6, True))
        result["academicBest"] = engine.recognize(corrected, 6, True, lang="kor_best")
        pages = (result["text"], result["academicBest"]["text"])
        confirmed = None
        layout = portal_layout(gray, rows, native, pages, clipped=clipped)
        if native.width > native.height and not layout:
            layout = monitor_profile(native)
        elif layout and needs_native_check(layout, pages):
            try:
                original_rows = []
                original = engine.recognize(data, 11, True, layout=original_rows)
                retry = portal_layout(native, original_rows, native, pages)
                confirmed = confirmed_native_profile(
                    layout, retry, native, original_rows, pages
                )
                if confirmed:
                    layout = confirmed
                    if not any("기본정보" in "".join(page.split()) for page in pages):
                        include_native_heading(result["variants"][1], original)
            except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
                pass  # Optional checks must not destroy the primary evidence.
        elif not layout:
            # Resampling can merge a mobile badge with the status or portrait.
            # Retry the entire layout on the original grid, never splice rows.
            original_rows = []
            engine.recognize(data, 11, True, layout=original_rows)
            with Image.open(io.BytesIO(data)) as source:
                native = source.convert("L")
            retry = portal_layout(native, original_rows, native, pages)
            if retry and not retry["desktop"]:
                layout = retry
            elif not retry:
                try:
                    layout = mobile_profile_retry(native, original_rows, result["text"])
                    if not layout:
                        layout = mobile_column_retry(native, original_rows, pages)
                except (subprocess.TimeoutExpired, subprocess.CalledProcessError):
                    # A failed optional retry must preserve the first reading.
                    pass
        if layout and (not clipped or confirmed):
            result["portal"] = layout
        return result
    if graduation_page(texts):
        # Clipping midtones can erase thin strokes. Use the native scale
        # for sparse headings and the enlarged image for small body text.
        with Image.open(io.BytesIO(data)) as source:
            native = source.convert("L")
        gray = native.resize(gray.size, Image.Resampling.LANCZOS)
        anchors = original_anchors
        block = engine.recognize(png(gray), 6, True, anchors)
        sparse = engine.recognize(png(native), 11, True)
        result["variants"] = [block, sparse]
    focused = {}
    if not anchors:
        hit = spaced_label(gray)
        if hit:
            box, end = hit
            anchors = [box]
            gray = gray.crop((0, 0, end, gray.height))
    for kind, crop in name_crops(gray, anchors):
        mode = 13 if kind in ("word", "normal") else 7
        focused[kind] = [
            engine.recognize(crop, mode, True, lang=lang)
            for lang in ("kor", "kor_best")
        ]
    result["focus"] = focused
    if focused and not all("졸업증명서" in t for t in texts):
        with Image.open(io.BytesIO(data)) as source:
            extra = certificate_rows(source.convert("L"))
        if extra:
            result["certificateRows"] = extra
    return result
