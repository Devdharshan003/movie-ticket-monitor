FROM node:20-slim

# Install Playwright dependencies
RUN apt-get update && apt-get install -y \
    wget \
    gnupg \
    ca-certificates \
    procps \
    libsqlite3-dev \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy package files
COPY package*.json ./
COPY client/package*.json ./client/

# Install root & client dependencies
RUN npm install
RUN npx playwright install chromium --with-deps

# Copy application source
COPY . .

# Build client and typescript backend
RUN npm run build

EXPOSE 3001

CMD ["npm", "start"]
