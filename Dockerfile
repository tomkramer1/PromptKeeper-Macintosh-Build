# ---------- 1️⃣ build the React UI ----------
FROM node:20 AS ui
WORKDIR /ui
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ .
RUN npm run build         # → /ui/dist

# ---------- 2️⃣ build the FastAPI image ----------
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy FastAPI code
COPY backend/ ./backend

# Copy built static bundle
COPY --from=ui /ui/dist ./static

# Fly (and Docker) will inject PORT; fallback to 8080
ENV PORT=8080
EXPOSE $PORT

CMD ["uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8080"]
