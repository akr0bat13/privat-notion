# Second Brain

Приложение поверх ваших баз Notion. Интерфейс тот же, что в артефакте Claude, но запросы идут через свой маленький сервер с вашим ключом Notion. Claude для работы не нужен.

## Запуск на Mac

Нужен Node.js 22.9 или новее (`node -v`).

1. Создайте интеграцию: https://www.notion.so/profile/integrations → New integration → Internal. Права: Read, Update, Insert content.
2. Откройте в Notion страницу **Second Brain** → `•••` → Connections → добавьте эту интеграцию. Базы внутри получат доступ вместе со страницей. Если какие-то базы лежат вне неё, добавьте интеграцию и к ним.
3. В папке репозитория: `cp .env.example .env` и впишите ключ в `NOTION_TOKEN`.
4. `npm start` и откройте http://localhost:3000.

## Приложение в Applications

`sh scripts/make-app.sh` собирает `dist/Second Brain.app`; перетащите его в Applications. Нужны Command Line Tools (`xcode-select --install`).

Приложение само запускает сервер из этой папки и гасит его при выходе; если порт уже отвечает (например, включён автозапуск), использует работающий. Ключ остаётся в `.env`, в приложение не копируется. Если перенесли репозиторий или сменили node, соберите заново.

## Без сборки

- Safari: File → Add to Dock. Chrome: меню → Cast, save and share → Install page as app.
- Чтобы сервер стартовал сам при входе в систему: `sh scripts/autostart.sh`. Отключить: `sh scripts/autostart.sh remove`.

## Railway (по желанию)

Задайте переменные `NOTION_TOKEN` и `APP_PASSWORD`, команда запуска `npm start`. Без пароля сервер в сети не запустится. Логин при входе любой.

## Проверка

`npm test`

Ключ лежит только в `.env`, файл в `.gitignore`.
