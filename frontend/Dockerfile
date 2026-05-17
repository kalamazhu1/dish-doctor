FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
ARG NPM_REGISTRY=https://registry.npmjs.org/
RUN npm ci --registry=$NPM_REGISTRY

COPY . .

EXPOSE 5173
