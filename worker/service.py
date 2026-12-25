"""Private Cloud Scheduler target. Images and OCR results never go to disk."""
import base64
import csv
import io
import json
import os
import re
import subprocess
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import quote, urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener, ProxyHandler
from PIL import Image, ImageOps, ImageFilter, ImageChops

ENDPOINT = "https://api.example.invalid/functions/v1/fare/scan"
METADATA = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience="


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch(request, limit=850000):
    with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=8) as res:
        data = res.read(limit + 1)
        if res.status != 200 or len(data) > limit:
            raise ValueError()
        return data


def recognize(data, mode=3, scored=False, anchors=None, lang="kor", layout=None):
    out = subprocess.run(
        ['tesseract', 'stdin', 'stdout', '-l', lang, '--psm', str(mode), 'tsv'],
        input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        timeout=3 if mode in (7, 13) else 10, check=True
    )
    lines = {}
    values = []
    boxes = {}
    for row in csv.DictReader(io.StringIO(out.stdout.decode()), delimiter='\t',
                              quoting=csv.QUOTE_NONE):
        word = row['text']
        if row['level'] != '5' or not word.strip():
            continue
        key = (row['block_num'], row['par_num'], row['line_num'])
        lines.setdefault(key, []).append(word)
        values.append(float(row['conf']))
        if anchors is not None or layout is not None:
            x, y, w, h = (int(row[k]) for k in ('left', 'top', 'width', 'height'))
            boxes.setdefault(key, []).extend([(x, y, x+w, y+h)] * len(word))
    text = '\n'.join(' '.join(v) for v in lines.values())
    if len(text) > 12000 or not values:
        text, values = '', []
    if layout is not None and text:
        offset = 0
        for key, words in lines.items():
            coords = boxes[key]
            x, y, r, b = zip(*coords)
            layout.append((''.join(words), min(x), min(y), max(r), max(b),
                           min(values[offset:offset+len(words)])))
            offset += len(words)
    if anchors is not None and text:
        for key, words in lines.items():
            ends = set()
            offset = 0
            for word in words:
                offset += len(word)
                ends.add(offset)
            for m in re.finditer('성명|이름', ''.join(words)):
                a, b = boxes[key][m.start():m.end()]
                # A token that includes the start of a name cannot delimit a value crop.
                if m.end() in ends:
                    anchors.append((a[0], min(a[1], b[1]), b[2], max(a[3], b[3])))
    result = {'text': text, 'confidence': int(sum(values) / len(values)) if values else 0}
    if scored:
        result['scores'] = [round(v, 2) for v in values]
    return result


def enhanced(data):
    # Read in memory only. Suppress pale backgrounds, preserve dark strokes.
    with Image.open(io.BytesIO(data), formats=['JPEG']) as img:
        if img.width * img.height > 8000000:
            raise ValueError()
        gray = ImageOps.autocontrast(img.convert('L'), cutoff=(0, 1))
        factor = min(2, 2400 / max(gray.size))
        size = tuple(max(1, round(n * factor)) for n in gray.size)
        gray = gray.resize(size, Image.Resampling.LANCZOS)
        gray = gray.point(lambda v: max(0, min(255, (v - 40) * 1.55)))
        return gray


def png(im):
    buf = io.BytesIO()
    im.save(buf, format='PNG')
    return buf.getvalue()


def form_headers(gray):
    # Recover widely spaced labels missed by page OCR. Require two square
    # glyphs, a separate value column, and explicit label recognition.
    scale = min(1, 800 / gray.width)
    small = gray.resize((int(gray.width * scale), int(gray.height * scale)))
    def runs(seq):
        return [m.span() for m in re.finditer(rb'\x01+', bytes(seq))]
    # Only consider page interiors. Identify white gutters to exclude viewer borders.
    light = small.point(lambda p: 255 if p > 200 else 0)
    x0,x1 = 0, small.width
    if light.getbbox():
        x0,_,x1,_ = light.getbbox()
    if x1-x0 < 100:
        return
    step = max(1,(x1-x0)//100)
    ink = small.crop((x0+step,0,x1-step,small.height)).point(lambda p:255 if p<155 else 0)
    for y,b in runs(ink.getprojection()[1]):
        h = b-y
        if not (6<=h<=small.height//20):
            continue
        cols = runs(ink.crop((0,y,ink.width,b)).getprojection()[0])
        chunks = []
        for l,r in cols:
            if chunks and l-chunks[-1][1] < h*0.7:
                chunks[-1][1] = r
            else:
                chunks.append([l,r])
        if not 3<=len(chunks)<=10:
            continue
        if chunks[-1][1] >= ink.width-step:
            continue
        (l,r),(left,right),(start,_) = chunks[:3]
        if not (0.4*h<=r-l<=1.5*h and 0.4*h<=right-left<=1.5*h and
                h<left-r<=7*h and start-right>=h):
            continue
        yield tuple(round(i/scale) for i in (x0+step+l,y,x0+step+right,b,x1-step))


def spaced_label(gray):
    hits = []
    candidates = list(form_headers(gray))
    if len(candidates) > 6:
        return None
    for x,y,r,b,end in candidates:
        h = b-y
        label = gray.crop((x-h//2,y-h//3,r+h//2,b+h//3))
        reading = recognize(png(label), 7, True)
        if (''.join(reading['text'].split()) in ('성명', '이름')
                and reading['confidence'] >= 88):
            hits.append(((x,y,r,b),end))
    return hits[0] if len(hits) == 1 else None


def name_crops(gray, anchors):
    # Locate a single physical row. Do not guess a location from page size or
    # applicant input. Keep the entire right side, including possible suffixes.
    candidates = []
    for x, y, right, bottom in anchors:
        h = bottom-y
        if 8 <= h <= gray.height/8 and 1.05*h <= right-x <= 9*h:
            candidates.append((x, y, right, bottom))
    if not candidates:
        return
    x, y, right, bottom = min(candidates, key=lambda b: b[2]-b[0])
    h = bottom-y
    if any(abs((t+b)-(y+bottom)) > h or abs(l-x) > 2*h for l,t,r,b in candidates):
        return
    top, end = max(0, y-h//3), min(gray.height, bottom+h//3)
    # Ignore only a continuous dark viewer margin outside the page. A
    # suffix or a bar inside the page must still be read with the name.
    light = gray.point(lambda v: 255 if v > 235 else 0).getbbox()
    page_end = light[2] if light else gray.width
    if (right < page_end < gray.width and
            gray.crop((page_end+min(3,gray.width-page_end-1),top,gray.width,end)).getextrema()[1] < 95):
        gray = gray.crop((0,0,page_end,gray.height))
    row = gray.crop((max(0,x-h//2), top, gray.width, end))
    # Shrink only wide horizontal whitespace, never remove printed strokes.
    def packed(im, threshold):
        ink = im.point(lambda v: 255 if v < threshold else 0)
        columns = ink.getprojection()[0]
        groups = list(re.finditer(rb'\x01+', bytes(columns)))
        if not groups or len(groups) > 200:
            return None
        out = Image.new('L', im.size, 255)
        dest = prev = 0
        for group in groups:
            left, last = group.span()
            if prev:
                dest += min(left-prev, h//4)
            out.paste(im.crop((left, 0, last, im.height)), (dest,0))
            dest += last-left
            prev = last
        return out.crop((0,0,dest,im.height))
    for kind, im in [('row',row), ('value',gray.crop((right,top,gray.width,end)))]:
        if im.width < h:
            continue
        crop = packed(im, 160)
        if crop is None or crop.width < h or crop.width > h*48:
            continue
        if kind == 'value':
            # Tesseract's line layout sometimes drops a short name entirely.
            # Normalize at two scales without merging adjacent strokes.
            ink_box = im.point(lambda v: 255 if v < 155 else 0).getbbox()
            if ink_box:
                ink = im.crop(ink_box)
                if h*0.6 <= ink.height <= 1.4*h and 1.3 <= ink.width/ink.height <= 9:
                    w = round(ink.width * 48 * 0.9 / ink.height)
                    raw = ink.resize((w,48),Image.Resampling.LANCZOS)
                    yield 'word', png(ImageOps.expand(raw,border=(12,16),fill=255))
                    normal = ink.resize((round(ink.width*32*0.9/ink.height),32),Image.Resampling.LANCZOS)
                    yield 'normal', png(ImageOps.expand(normal,border=(6,13),fill=255))
        # Keep fine strokes in the longer labelled line at a larger scale.
        height = 88 if kind == 'row' else 68
        w = round(crop.width * height / crop.height)
        scaled = crop.resize((w,height),Image.Resampling.LANCZOS)
        yield kind, png(ImageOps.expand(scaled,border=12,fill=255))


def graduation_page(texts):
    # Keep the original passes for manual review if they reveal an invalid
    # document, another title or multiple names (see certificate in screen.ts).
    warning = (r'제적|자퇴|견본|예시|샘플|미납|졸업예정|수료예정|발급취소|사본확인용|미재학'
               r'|(?:재학|휴학|수료|졸업유예)증명서|학사학위취득유예확인서')
    return (any('졸업증명서' in text for text in texts)
            and not any(re.search(warning, text) or len(re.findall('성명|이름', text)) > 1
                        for text in texts))


def monitor_pass(source, width):
    # Local background subtraction for photographs of a PC monitor.
    w = min(width, source.width)
    im = source.resize((w, round(source.height*w/source.width)))
    diff = ImageChops.subtract(im, im.filter(ImageFilter.GaussianBlur(10)), offset=255)
    clean = diff.point(lambda v: max(0, min(255, (v-175)*4)))
    rows = []
    page = recognize(png(clean), 11, True, layout=rows)
    layout = portal_layout(clean, rows)
    if layout and layout['desktop']:
        layout['monitor'] = page
        return layout


def monitor_profile(source):
    # Scaling can change how the badge and its neighbours are segmented.
    # Select a complete layout, never combine names or IDs across passes.
    best = None
    for w in dict.fromkeys(min(source.width, n) for n in (1800, 1550, 2050)):
        layout = monitor_pass(source, w)
        if not layout:
            continue
        if best and any(layout[k]['text'] != best[k]['text'] for k in ('digits','status','name')):
            return None
        if not best or min(layout[k]['confidence'] for k in ('digits','status','name')) > min(
                best[k]['confidence'] for k in ('digits','status','name')):
            best = layout
    return best


def portal_layout(gray, rows, native=None):
    # Sparse mode keeps the columns separate. Locate the grade badge and
    # its adjacent status, then the number and name in that same column.
    badges = [row for row in rows if re.fullmatch(r'\d{1,2}학(?:년|기)', row[0])]
    if len(badges) != 1:
        return
    grade, x, y, right, bottom, _ = badges[0]
    h = bottom-y
    states = [r for r in rows if right <= r[1] < right+4*h
              and abs(r[2]+r[4]-y-bottom) <= h
              and re.fullmatch(r'[가-힣]{2,10}', r[0])]
    numbers = [r for r in rows if x-3*h <= r[1] <= x+h and
               y-4*h <= r[2] and r[4] <= y and re.fullmatch(r'\d{9,11}', r[0])]
    if len(numbers) != 1 or len(states) != 1:
        return
    original, left, top, end, base, confidence = numbers[0]
    height = base-top
    if height < 8 or not 4*height <= end-left <= 12*height:
        return
    names = [r for r in rows if abs(r[1]-left) <= height and
             top-9*height <= r[2] and r[4] < top and
             re.fullmatch(r'[가-힣]{2,6}', r[0]) and r[0] != '기본정보']
    departments = [r for r in rows if re.fullmatch('학과[/／]?전공', r[0])]
    if len(names) != 1 or len(departments) != 1:
        return
    name = names[0]
    dept = departments[0]
    desktop = dept[1] > end and name[2]-height < dept[2] < top
    if desktop:
        if not any(r[0] == '과정' and r[1] > dept[3] and
                   abs(r[2]-dept[2]) < height for r in rows):
            return
    elif not (dept[2] > bottom and dept[1] < left):
        return
    # No application data is used as an OCR hint. Read the entire numeric
    # cell with a Latin model to avoid Hangul OCR splitting one digit in two.
    pad = height//3
    cell = gray.crop((max(0,left-pad),top-pad,end+pad,base+pad))
    digits = recognize(png(cell), 7, True, lang='eng')
    result = dict(desktop=desktop, grade=grade, digits=digits,
                  name=dict(text=name[0], confidence=int(name[5]), scores=[name[5]]),
                  status=dict(text=states[0][0], confidence=int(states[0][5]), scores=[states[0][5]]),
                  original=dict(text=original, confidence=int(confidence), scores=[confidence]))
    if desktop:
        # Read the department and course together, excluding the identity
        # and banking rows beneath them.
        band = gray.crop((dept[1]-pad,dept[2]-pad,gray.width,dept[4]+pad))
        result['program'] = recognize(png(band), 7, True)
    elif native is not None:
        # Same name box at the native scale, without the adjacent portrait.
        _, x, y, r, b, _ = name
        scale = native.width/gray.width
        for field, margin in [('nameCell', .1), ('nameWide', .24)]:
            pad = (r-x)*margin
            bounds = tuple(round(v*scale) for v in (x-pad, y-pad, r+pad, b+pad))
            if 0 <= bounds[0] < bounds[2] <= native.width and 0 <= bounds[1] < bounds[3] <= native.height:
                cell = png(native.crop(bounds))
                result[field] = [recognize(cell, 7, True, lang=lang)
                                 for lang in ('kor', 'kor_best')]
    return result


def certificate_rows(native):
    # Separate dark printed rows from faint security patterns. Never use a
    # viewer's file name as the heading or infer the title from the form.
    clean = native.point(lambda v: max(0, min(255, (v-155)*4+255)))
    ink = clean.point(lambda v: 255 if v < 160 else 0)
    for m in re.finditer(rb'\x01+', bytes(ink.getprojection()[1])):
        y, b = m.span()
        h = b-y
        if y > clean.height*.35:
            break
        if h < max(10, clean.height*.011):
            continue
        left, _, right, _ = ink.crop((0,y,ink.width,b)).getbbox()
        if not (4*h < right-left < 12*h and abs(left+right-clean.width) < clean.width*.18):
            continue
        row = clean.crop((max(0,left-h),y-h//2,min(clean.width,right+h),b+h//2))
        row = row.resize((round(row.width*68/row.height),68),Image.Resampling.LANCZOS)
        title = recognize(png(row), 7, True)
        if ''.join(title['text'].split()) == '졸업증명서':
            return [title, recognize(png(clean), 11, True)]
        break


def read_jpeg(data, certificate=False):
    if not data.startswith(b'\xff\xd8\xff') or len(data) > 850000:
        raise ValueError()
    if not certificate:
        # Preserve row order in gallery details and transaction histories.
        # Sparse mode can recover text separated by icons, but never let it
        # override a conflicting amount, time, refund or travel status.
        rows = recognize(data, 6)
        if not rows['text'] or rows['confidence'] >= 88:
            return rows
        sparse = recognize(data, 11)

        def content(scan):
            text = ''.join(scan['text'].split())
            # Ignore only a route separator (occasionally read as a stray
            # consonant) between Korean words. Preserve numeric punctuation.
            return re.sub(r'(?<=[가-힣])[→>ㄱ-ㅎ-](?=[가-힣])', '', text)

        if sparse['confidence'] >= 88 and content(sparse) == content(rows):
            return sparse
        return rows
    return read_certificate(data)


def read_certificate(data):
    anchors = []
    result = recognize(data, scored=True, anchors=anchors)
    # Only one evidence image. Never combine applicants or independent files.
    gray = enhanced(data)
    with Image.open(io.BytesIO(data)) as source:
        ratio = gray.height / source.height
    original_anchors = [tuple(round(n * ratio) for n in box) for box in anchors]
    anchors = original_anchors.copy()
    corrected = png(gray)
    rows = []
    result['variants'] = [recognize(corrected, 6, True, anchors),
                          recognize(corrected, 11, True, anchors, layout=rows)]
    # KUPID has no 성명 label. Use a second language model for its
    # basic-information block without sending applicant input to OCR.
    texts = [''.join(p['text'].split()) for p in [result, *result['variants']]]
    if any('학적정보' in text and '기본정보' in text for text in texts) or (
            any(re.search('학과[/／]?전공', t) for t in texts)
            and any('개인정보변경' in t for t in texts)):
        # PSM 3 reorders sparse mobile layouts into columns. Keep the
        # unscaled text and use the same row layout for the high-accuracy pass.
        result.update(recognize(data, 6, True))
        result['academicBest'] = recognize(corrected, 6, True, lang='kor_best')
        with Image.open(io.BytesIO(data)) as source:
            native = source.convert('L')
        layout = portal_layout(gray, rows, native)
        if native.width > native.height and not layout:
            layout = monitor_profile(native)
        elif not layout:
            # Resampling can merge a mobile badge with the status or portrait.
            # Retry the entire layout on the original grid, never splice rows.
            original_rows = []
            recognize(data, 11, True, layout=original_rows)
            retry = portal_layout(native, original_rows, native)
            if retry and not retry['desktop']:
                layout = retry
        if layout:
            result['portal'] = layout
        return result
    if graduation_page(texts):
        # Clipping midtones can erase thin strokes. Use the native scale
        # for sparse headings and the enlarged image for small body text.
        with Image.open(io.BytesIO(data)) as source:
            native = source.convert('L')
        gray = native.resize(gray.size, Image.Resampling.LANCZOS)
        anchors = original_anchors
        block = recognize(png(gray), 6, True, anchors)
        sparse = recognize(png(native), 11, True)
        result['variants'] = [block, sparse]
    focused = {}
    if not anchors:
        hit = spaced_label(gray)
        if hit:
            box, end = hit
            anchors = [box]
            gray = gray.crop((0,0,end,gray.height))
    for kind, crop in name_crops(gray, anchors):
        mode = 13 if kind in ("word", "normal") else 7
        focused[kind] = [recognize(crop, mode, True, lang=lang)
                         for lang in ('kor', 'kor_best')]
    result['focus'] = focused
    if focused and not all('졸업증명서' in t for t in texts):
        with Image.open(io.BytesIO(data)) as source:
            extra = certificate_rows(source.convert('L'))
        if extra:
            result['certificateRows'] = extra
    return result


def vision_reading(response):
    # Preserve document lines and per-word confidence, without keeping raw API data.
    replies = response.get('responses', [])
    if len(replies) != 1 or 'error' in replies[0]:
        raise ValueError()
    pages = replies[0]['fullTextAnnotation']['pages']
    if len(pages) != 1:
        raise ValueError()
    lines, scores = [], []
    for block in pages[0]['blocks']:
        for paragraph in block['paragraphs']:
            row = []
            for word in paragraph['words']:
                symbols = word['symbols']
                value = ''.join(symbol['text'] for symbol in symbols).strip()
                if not value or len(value.split()) != 1:
                    raise ValueError()
                confidence = word.get('confidence', 0)
                if not 0 <= confidence <= 1:
                    raise ValueError()
                row.append(value)
                scores.append(round(100*confidence, 2))
                br = symbols[-1].get('property', {}).get('detectedBreak', {}).get('type')
                if br in ('EOL_SURE_SPACE','LINE_BREAK','HYPHEN'):
                    lines.append(' '.join(row))
                    row = []
            if row:
                lines.append(' '.join(row))
    text = '\n'.join(lines)
    if not scores or len(text)>12000:
        raise ValueError()
    return dict(text=text, scores=scores, confidence=int(sum(scores)/len(scores)))


def vision_call(images):
    if not 1 <= len(images) <= 3:
        raise ValueError()
    # Attached service identity, no API key or user credential.
    credentials = fetch(Request('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token',
                                headers={'Metadata-Flavor':'Google'}),8192)
    access = json.loads(credentials)['access_token']
    requests = [dict(image=dict(content=base64.b64encode(image).decode('ascii')),
                     features=[dict(type='DOCUMENT_TEXT_DETECTION')],
                     imageContext=dict(languageHints=['ko','en'])) for image in images]
    data = fetch(Request('https://vision.googleapis.com/v1/images:annotate',
                         headers={'Authorization':'Bearer '+access,'Content-Type':'application/json'},
                         data=json.dumps({'requests':requests}).encode()), 4500000)
    results = json.loads(data)['responses']
    if len(results) != len(images):
        raise ValueError()
    return [vision_reading({'responses':[item]}) for item in results]


def check_vision(call, token):
    # A single non-personal health check, charged against the same ceiling.
    from PIL import ImageDraw
    image = Image.new('L',(190,32),255)
    ImageDraw.Draw(image).text((12,9),'VISION TEST 12345',fill=0)
    try:
        result = vision_call([png(image.resize((950,160)))])[0]
        state = 'ready' if '12345' in ''.join(result['text'].split()) else 'error'
    except Exception as err:
        state = 'denied' if getattr(err,'code',None)==403 else 'error'
    call({'probeResult':state,'token':token,'stop':True})


def second_read(call, body, images, start):
    try:
        grant = call(dict(body, preview=True))
        indexes = grant.get('indexes')
        if not isinstance(indexes,list) or not indexes or len(indexes) > 3:
            return
        if len(set(indexes))!=len(indexes) or any(type(i) is not int or not 0<=i<len(images) for i in indexes):
            return
        if time.monotonic()-start > 82:
            return
        secondary = vision_call([images[i] for i in indexes])
        body['secondary'] = secondary
    except Exception:
        # Cap, no consent, provider failure or timeout: finish using the original review.
        return


def evidence_bytes(url):
    parsed = urlsplit(url)
    if (parsed.scheme != 'https' or not parsed.hostname or
            not parsed.hostname.endswith('.r2.cloudflarestorage.com')):
        raise ValueError()
    return fetch(Request(url))


def tick():
    start = time.monotonic()
    token = fetch(Request(METADATA + quote(ENDPOINT, safe=''),
                          headers={'Metadata-Flavor': 'Google'}), 8192).decode().strip()
    headers = {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}
    def call(payload):
        return json.loads(fetch(Request(ENDPOINT, data=json.dumps(payload).encode(),
                                        headers=headers), 16384))
    body = {'probe': True}
    for step in range(16):
        response = call(body)
        if response.get('probeToken'):
            check_vision(call,response['probeToken'])
            body = {}
            continue
        if not response.get('lease'):
            return
        body = {'lease': response['lease']}
        try:
            if not 1 <= len(response['urls']) <= 3:
                raise ValueError()
            certificate = response.get('certificate') is True and len(response['urls']) == 1
            images = [evidence_bytes(url) for url in response['urls']]
            body['scans'] = [read_jpeg(image,certificate) for image in images]
            if response.get('visionV1') is True and time.monotonic()-start < 70:
                second_read(call,body,images,start)
            del images
        except Exception:
            body['failed'] = True
        if time.monotonic() - start >= 32 or step == 15:
            body['stop'] = True
            call(body)
            return


class Service(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        if self.path != '/tick':
            self.send_error(404)
            return
        try:
            tick()
            self.send_response(204)
        except Exception:
            # Never print exception messages, signed URLs, tokens or document contents.
            self.send_response(503)
        self.end_headers()


if __name__ == '__main__':
    HTTPServer(('0.0.0.0', int(os.getenv('PORT', '8080'))), Service).serve_forever()
