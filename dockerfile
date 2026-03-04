FROM node:20

WORKDIR /app

COPY package*.json ./
RUN npm install --production

COPY . .
COPY src ./src

EXPOSE 3000

CMD ["node", "src/server.js"]