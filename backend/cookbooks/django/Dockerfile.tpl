FROM python:${runtime_version}-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

RUN groupadd --system app && useradd --system --gid app app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt gunicorn

COPY --chown=app:app . .

USER app
EXPOSE ${port}

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:${port}${healthcheck_path}')" || exit 1

CMD ["sh", "-c", "python manage.py collectstatic --noinput || true; gunicorn config.wsgi:application --bind 0.0.0.0:${port}"]
