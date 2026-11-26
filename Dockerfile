FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY --chown=node:node . .
RUN mkdir -p /app/public/uploads/profile \
  && chown -R node:node /app/public/uploads

ENV NODE_ENV=production
EXPOSE 5000

USER node

CMD ["sh", "-c", "npm run migrate && npm start"]
