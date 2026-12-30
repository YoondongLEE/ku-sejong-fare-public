"""예약 작업의 인증과 판독 결과 전달을 담당한다. 증빙과 판독문은 디스크에 남기지 않는다."""
import base64
import json
import os
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import quote, urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener, ProxyHandler
from PIL import Image

# 모듈 테스트와 /srv에서의 독립 실행이 같은 판독 코드를 사용한다.
if __package__:
    from .recognition.engine import png
    from .recognition.certificates import read_jpeg
else:
    from recognition.engine import png
    from recognition.certificates import read_jpeg

ENDPOINT = os.environ.get("SCAN_ENDPOINT", "")
METADATA = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience="


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        """다른 주소로 요청이 전달되는 것을 막는다."""
        return None


def fetch(request, limit=850000):
    """리디렉션을 따르지 않고 정해진 응답 크기까지만 가져온다."""
    with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=8) as res:
        data = res.read(limit + 1)
        if res.status != 200 or len(data) > limit:
            raise ValueError()
        return data


def vision_reading(response):
    # Preserve document lines and per-word confidence, without keeping raw API data.
    """보조 판독 응답에서 심사에 사용할 텍스트와 점수를 추출한다."""
    replies = response.get("responses", [])
    if len(replies) != 1 or "error" in replies[0]:
        raise ValueError()
    pages = replies[0]["fullTextAnnotation"]["pages"]
    if len(pages) != 1:
        raise ValueError()
    lines, scores = [], []
    for block in pages[0]["blocks"]:
        for paragraph in block["paragraphs"]:
            row = []
            for word in paragraph["words"]:
                symbols = word["symbols"]
                value = "".join(symbol["text"] for symbol in symbols).strip()
                if not value or len(value.split()) != 1:
                    raise ValueError()
                confidence = word.get("confidence", 0)
                if not 0 <= confidence <= 1:
                    raise ValueError()
                row.append(value)
                scores.append(round(100 * confidence, 2))
                br = (
                    symbols[-1].get("property", {}).get("detectedBreak", {}).get("type")
                )
                if br in ("EOL_SURE_SPACE", "LINE_BREAK", "HYPHEN"):
                    lines.append(" ".join(row))
                    row = []
            if row:
                lines.append(" ".join(row))
    text = "\n".join(lines)
    if not scores or len(text) > 12000:
        raise ValueError()
    return dict(text=text, scores=scores, confidence=int(sum(scores) / len(scores)))


def vision_call(images):
    """보조 판독 요청을 전송하고 제한된 크기의 응답만 읽는다."""
    if not 1 <= len(images) <= 3:
        raise ValueError()
    # Attached service identity, no API key or user credential.
    credentials = fetch(
        Request(
            "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
            headers={"Metadata-Flavor": "Google"},
        ),
        8192,
    )
    access = json.loads(credentials)["access_token"]
    requests = [
        dict(
            image=dict(content=base64.b64encode(image).decode("ascii")),
            features=[dict(type="DOCUMENT_TEXT_DETECTION")],
            imageContext=dict(languageHints=["ko", "en"]),
        )
        for image in images
    ]
    data = fetch(
        Request(
            "https://vision.googleapis.com/v1/images:annotate",
            headers={
                "Authorization": "Bearer " + access,
                "Content-Type": "application/json",
            },
            data=json.dumps({"requests": requests}).encode(),
        ),
        4500000,
    )
    results = json.loads(data)["responses"]
    if len(results) != len(images):
        raise ValueError()
    return [vision_reading({"responses": [item]}) for item in results]


def check_vision(call, token):
    # A single non-personal health check, charged against the same ceiling.
    """합성 문구로 보조 판독기의 준비 상태를 검사하고 결과를 회신한다."""
    from PIL import ImageDraw

    image = Image.new("L", (190, 32), 255)
    ImageDraw.Draw(image).text((12, 9), "VISION TEST 12345", fill=0)
    try:
        result = vision_call([png(image.resize((950, 160)))])[0]
        state = "ready" if "12345" in "".join(result["text"].split()) else "error"
    except Exception as err:
        state = "denied" if getattr(err, "code", None) == 403 else "error"
    call({"probeResult": state, "token": token, "stop": True})


def second_read(call, body, images, start):
    """남은 시간과 서버 허용 여부를 확인한 뒤 보조 판독을 요청한다."""
    try:
        grant = call(dict(body, preview=True))
        indexes = grant.get("indexes")
        if not isinstance(indexes, list) or not indexes or len(indexes) > 3:
            return
        if len(set(indexes)) != len(indexes) or any(
            type(i) is not int or not 0 <= i < len(images) for i in indexes
        ):
            return
        if time.monotonic() - start > 82:
            return
        secondary = vision_call([images[i] for i in indexes])
        body["secondary"] = secondary
    except Exception:
        # Cap, no consent, provider failure or timeout: finish using the original review.
        return


def evidence_bytes(url):
    """증빙 주소를 검사한 뒤 파일을 메모리로 읽는다."""
    parsed = urlsplit(url)
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or not parsed.hostname.endswith(".r2.cloudflarestorage.com")
    ):
        raise ValueError()
    return fetch(Request(url))


def tick():
    """서버가 배정한 작업을 가져와 처리하고 결과를 돌려준다."""
    if not ENDPOINT.startswith("https://"):
        raise RuntimeError("SCAN_ENDPOINT must be configured")
    start = time.monotonic()
    token = (
        fetch(
            Request(
                METADATA + quote(ENDPOINT, safe=""),
                headers={"Metadata-Flavor": "Google"},
            ),
            8192,
        )
        .decode()
        .strip()
    )
    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}

    def call(payload):
        """작업을 배정한 서버에 인증 헤더와 처리 결과를 함께 보낸다."""
        return json.loads(
            fetch(
                Request(ENDPOINT, data=json.dumps(payload).encode(), headers=headers),
                16384,
            )
        )

    body = {"probe": True}
    for step in range(16):
        response = call(body)
        if response.get("probeToken"):
            check_vision(call, response["probeToken"])
            body = {}
            continue
        if not response.get("lease"):
            return
        body = {"lease": response["lease"]}
        try:
            if not 1 <= len(response["urls"]) <= 3:
                raise ValueError()
            certificate = (
                response.get("certificate") is True and len(response["urls"]) == 1
            )
            images = [evidence_bytes(url) for url in response["urls"]]
            body["scans"] = [read_jpeg(image, certificate) for image in images]
            if response.get("visionV1") is True and time.monotonic() - start < 70:
                second_read(call, body, images, start)
            del images
        except Exception:
            body["failed"] = True
        if time.monotonic() - start >= 32 or step == 15:
            body["stop"] = True
            call(body)
            return


class Service(BaseHTTPRequestHandler):
    def log_message(self, *args):
        """기본 HTTP 로그에 요청 정보가 남지 않도록 한다."""
        pass

    def do_POST(self):
        """예약 실행 경로만 처리하고 내부 예외 내용은 응답에서 제외한다."""
        if self.path != "/tick":
            self.send_error(404)
            return
        try:
            tick()
            self.send_response(204)
        except Exception:
            # Never print exception messages, signed URLs, tokens or document contents.
            self.send_response(503)
        self.end_headers()


def main():
    """컨테이너에 지정된 포트에서 예약 작업 요청을 받는다."""
    HTTPServer(("0.0.0.0", int(os.getenv("PORT", "8080"))), Service).serve_forever()


if __name__ == "__main__":
    main()
