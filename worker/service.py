"""Private Cloud Scheduler target. Images and OCR results never go to disk."""
import csv
import io
import json
import os
import subprocess
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import quote, urlsplit
from urllib.request import Request, HTTPRedirectHandler, build_opener, ProxyHandler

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


def read_jpeg(data):
    if not data.startswith(b'\xff\xd8\xff') or len(data) > 850000:
        raise ValueError()
    out = subprocess.run(
        ['tesseract', 'stdin', 'stdout', '-l', 'kor', 'tsv'],
        input=data, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        timeout=10, check=True
    )
    lines = {}
    values = []
    for row in csv.DictReader(io.StringIO(out.stdout.decode()), delimiter='\t',
                              quoting=csv.QUOTE_NONE):
        word = row['text']
        if row['level'] != '5' or not word.strip():
            continue
        key = (row['block_num'], row['par_num'], row['line_num'])
        lines.setdefault(key, []).append(word)
        values.append(float(row['conf']))
    text = '\n'.join(' '.join(v) for v in lines.values())
    if len(text) > 12000 or not values:
        return {'text': '', 'confidence': 0}
    return {'text': text, 'confidence': int(sum(values) / len(values))}


def scan(url):
    parsed = urlsplit(url)
    if (parsed.scheme != 'https' or not parsed.hostname or
            not parsed.hostname.endswith('.r2.cloudflarestorage.com')):
        raise ValueError()
    return read_jpeg(fetch(Request(url)))


def tick():
    start = time.monotonic()
    token = fetch(Request(METADATA + quote(ENDPOINT, safe=''),
                          headers={'Metadata-Flavor': 'Google'}), 8192).decode().strip()
    headers = {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'}
    body = {}
    for _ in range(16):
        response = json.loads(fetch(Request(ENDPOINT, data=json.dumps(body).encode(),
                                           headers=headers), 16384))
        if not response.get('lease'):
            return
        body = {'lease': response['lease']}
        try:
            if not 1 <= len(response['urls']) <= 3:
                raise ValueError()
            body['scans'] = [scan(url) for url in response['urls']]
        except Exception:
            body['failed'] = True
        if time.monotonic() - start >= 32 or _ == 15:
            body['stop'] = True
            fetch(Request(ENDPOINT, data=json.dumps(body).encode(), headers=headers), 16384)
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
