FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json ./
COPY apps/admin/package.json apps/admin/package.json
RUN npm install --workspace=apps/admin

COPY apps/admin apps/admin
ENV NODE_OPTIONS="--max-old-space-size=768"
RUN npm run build --workspace=apps/admin

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /app/package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/apps/admin/package.json ./apps/admin/package.json
COPY --from=builder /app/apps/admin/.next ./apps/admin/.next
COPY --from=builder /app/apps/admin/next.config.ts ./apps/admin/next.config.ts

WORKDIR /app/apps/admin
EXPOSE 3000
CMD ["npm", "run", "start"]
