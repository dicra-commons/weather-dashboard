FROM alpine:3.24

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apk add --no-cache python3 py3-pip
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir --break-system-packages -r requirements.txt
COPY sync ./sync

USER nobody
ENTRYPOINT ["python3", "-m", "sync"]
CMD ["observations", "alerts"]
