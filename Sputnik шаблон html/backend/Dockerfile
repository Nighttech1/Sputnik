# Используем официальный образ Node.js
FROM node:18-alpine

# Создаем рабочую директорию
WORKDIR /app

# Копируем package.json и package-lock.json
COPY package*.json ./

# Устанавливаем зависимости
RUN npm install --production

# Копируем весь код приложения
COPY . .

# Создаем директорию для хранения памяти
RUN mkdir -p /app/memory_storage

# Открываем порт
EXPOSE 3000

# Запускаем приложение
CMD ["npm", "start"]
