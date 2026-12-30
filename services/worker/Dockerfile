FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3-pil tesseract-ocr tesseract-ocr-eng ca-certificates && rm -rf /var/lib/apt/lists/*
COPY kor.traineddata.gz /tmp/
RUN echo "78c21276ab14c9bb734d83be1055d9fe5469a4e7e977c51ad385be5737e61126  /tmp/kor.traineddata.gz" | sha256sum -c - && gzip -dc /tmp/kor.traineddata.gz > /usr/share/tesseract-ocr/5/tessdata/kor.traineddata
COPY kor_best.traineddata /usr/share/tesseract-ocr/5/tessdata/kor_best.traineddata
# Fail the build on OCR runtime drift. Re-run check-profile.mjs on both
# positive and negative cases before accepting updated packages or models.
RUN cd /usr/share/tesseract-ocr/5/tessdata && \
    echo "f888d4038348a0c3d25151e7f452bda0d74ca275b18cab146798bcbb94084fff  kor_best.traineddata" | sha256sum -c - && \
    echo "7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2  eng.traineddata" | sha256sum -c - && \
    test "$(dpkg-query -W -f='${Version} ' libjpeg62-turbo liblept5 libtesseract5 python3-pil tesseract-ocr)" = "1:2.1.5-2 1.82.0-3+b3 5.3.0-2 9.4.0-1.1+deb12u1 5.3.0-2 "
ENV OMP_THREAD_LIMIT=1 PYTHONDONTWRITEBYTECODE=1
COPY --chmod=644 service.py /srv/service.py
COPY --chmod=644 recognition/*.py /srv/recognition/
USER 65532
CMD ["python3", "-I", "-c", "import sys; sys.path.insert(0, '/srv'); from service import main; main()"]
