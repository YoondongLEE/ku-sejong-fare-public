FROM python:3.12-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends tesseract-ocr ca-certificates && rm -rf /var/lib/apt/lists/*
COPY kor.traineddata.gz /tmp/
RUN echo "78c21276ab14c9bb734d83be1055d9fe5469a4e7e977c51ad385be5737e61126  /tmp/kor.traineddata.gz" | sha256sum -c - && gzip -dc /tmp/kor.traineddata.gz > /usr/share/tesseract-ocr/5/tessdata/kor.traineddata
ENV OMP_THREAD_LIMIT=1 PYTHONDONTWRITEBYTECODE=1
COPY service.py /srv/service.py
USER 65532
CMD ["python", "-I", "/srv/service.py"]
