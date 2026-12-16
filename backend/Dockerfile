FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv libgomp1 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY ml/requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv && /opt/venv/bin/pip install --no-cache-dir -r /tmp/requirements.txt
COPY --chown=node:node src ./src
COPY --chown=node:node ml ./ml
ENV NODE_ENV=production PORT=5000 PYTHON_BIN=/opt/venv/bin/python DEMO_MODE=false
USER node
EXPOSE 5000
CMD ["node","src/index.js"]
