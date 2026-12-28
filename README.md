# Second Brain

Приложение поверх ваших баз Notion. Интерфейс тот же, что в артефакте Claude, но запросы идут через свой маленький сервер с вашим ключом Notion. Claude для работы не нужен.

## Obsidian

Второе пространство приложения (переключатель в сайдбаре, ⌥1 Notion, ⌥2 Obsidian) работает с обычной папкой `.md`: добавьте `OBSIDIAN_VAULT=/путь/к/папке` в тот же `.env`. Правки сразу пишутся в файлы, Obsidian их подхватывает. Кнопка синхронизации делает commit заметок (без `.obsidian`), pull и push; сама по себе она ничего не отправляет. На сервере в сети это пространство отключено.

## Запуск на Mac

Нужен Node.js 22.9 или новее (`node -v`).

1. Создайте интеграцию: https://www.notion.so/profile/integrations → New integration → Internal. Права: Read, Update, Insert content.
2. Откройте в Notion страницу **Second Brain** → `•••` → Connections → добавьте эту интеграцию. Базы внутри получат доступ вместе со страницей. Если какие-то базы лежат вне неё, добавьте интеграцию и к ним.
3. В папке репозитория: `cp .env.example .env` и впишите ключ в `NOTION_TOKEN`.
4. `npm start` и откройте http://localhost:3947.

## Приложение в Applications

`sh scripts/make-app.sh` собирает `dist/Second Brain.app`; перетащите его в Applications. Нужны Command Line Tools (`xcode-select --install`) и интернет при первой сборке: скрипт скачивает официальный node с nodejs.org и проверяет контрольную сумму.

Приложению не нужны сервер и порт: интерфейс и код лежат внутри него, запросы к Notion идут через скрытый процесс node, который тоже лежит внутри (Node на Mac для запуска не нужен). Ключ читается из `~/Library/Application Support/Second Brain/.env` (при первой сборке туда копируется `.env` из репозитория). Если изменили код, соберите заново.

## Без сборки (в браузере)

`npm start`, затем:

- Safari: File → Add to Dock. Chrome: меню → Cast, save and share → Install page as app.
- Чтобы сервер стартовал сам при входе в систему: `sh scripts/autostart.sh`. Отключить: `sh scripts/autostart.sh remove`.

## Railway (по желанию)

Задайте переменные `NOTION_TOKEN` и `APP_PASSWORD`, команда запуска `npm start`. Без пароля сервер в сети не запустится. Логин при входе любой.

## Проверка

`npm test`

Ключ лежит только в `.env`, файл в `.gitignore`.
