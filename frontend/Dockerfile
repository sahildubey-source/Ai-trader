FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

RUN npm run build

# Run next.js standard server mapped to port 3000 (Render uses this port internally)
CMD npm start
