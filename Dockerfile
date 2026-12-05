# ==============================================================================
# Chryspar Multi-Stage Dockerfile (ADR-013: Single-Container Koyeb & Production)
# ==============================================================================

# Stage 1: Build Frontend (Vite + React + Tailwind)
FROM node:22-alpine AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Backend (TypeScript -> JavaScript)
FROM node:22-alpine AS backend-builder
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build

# Stage 3: Production Runner
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8000

# Install production dependencies for backend only
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev

# Copy compiled backend
COPY --from=backend-builder /app/backend/dist ./backend/dist
COPY backend/src/db/schema.sql ./backend/dist/db/schema.sql
COPY backend/src/db/schema.sql ./backend/src/db/schema.sql

# Copy compiled frontend distribution
COPY --from=frontend-builder /app/frontend/dist ./frontend/dist

WORKDIR /app/backend
EXPOSE 8000

CMD ["node", "dist/index.js"]
