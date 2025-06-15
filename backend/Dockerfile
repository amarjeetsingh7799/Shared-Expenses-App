FROM node:20.11.1-alpine AS builder

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci

# Copy source code
COPY . .

# Final stage
FROM node:20.11.1-alpine

WORKDIR /app

# Copy built node modules and source code
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app .

# Define mount point for persistent SQLite DB
# We will mount a volume at /data in fly.toml
ENV DB_PATH=/data/expenses.db

EXPOSE 3001

CMD ["npm", "start"]
