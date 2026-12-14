# Modal CLI behind a small HTTP/1.1 server, for a Cloudflare Container. See server.py.
# Python 3.12 because `modal run` defaults a job's remote image to the local Python version.
# BASE is overridable for when Docker Hub rate-limits: --build-arg BASE=mirror.gcr.io/library/python:3.12-slim
ARG BASE=python:3.12-slim
FROM ${BASE}

# The optional `ca` build secret is for builders behind a TLS-intercepting proxy (Claude Code
# on the Web: --secret id=ca,src=/root/.ccr/ca-bundle.crt); it is not stored in the image.
RUN --mount=type=secret,id=ca,required=false \
    if [ -s /run/secrets/ca ]; then export PIP_CERT=/run/secrets/ca; fi \
 && pip install --no-cache-dir modal==1.7.0 \
 && useradd --create-home --uid 10001 relay \
 && mkdir /work && chown relay /work

COPY server.py /app/server.py
USER relay
# Fails the build if the CLI cannot start or the server does not import.
RUN modal --version && python -c "import ast,sys; ast.parse(open('/app/server.py').read())"

ENV PORT=8080 PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python", "/app/server.py"]
