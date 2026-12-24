FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3-pil tesseract-ocr tesseract-ocr-eng ca-certificates && rm -rf /var/lib/apt/lists/*
COPY kor.traineddata.gz /tmp/
RUN echo "78c21276ab14c9bb734d83be1055d9fe5469a4e7e977c51ad385be5737e61126  /tmp/kor.traineddata.gz" | sha256sum -c - && gzip -dc /tmp/kor.traineddata.gz > /usr/share/tesseract-ocr/5/tessdata/kor.traineddata
COPY kor_best.traineddata /usr/share/tesseract-ocr/5/tessdata/kor_best.traineddata
ENV OMP_THREAD_LIMIT=1 PYTHONDONTWRITEBYTECODE=1
COPY service.py /srv/service.py
USER 65532
CMD ["python3", "-I", "/srv/service.py"]
