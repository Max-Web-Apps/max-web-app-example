# max-web-app-example

TypeScript-демо для [mwa.js](https://github.com/Max-Web-Apps/mwa.js). Оно показывает клиентские методы SDK и менеджеры Bridge. Карточка «Результат» внизу каждой категории показывает последнее действие, его данные, статус или ошибку. Кнопка «Очистить» сбрасывает только карточку; подробные ответы остаются в сворачиваемом журнале. Откройте [демо с имитацией MAX](https://max-web-apps.github.io/max-web-app-example/?mock=1) или добавьте [HTTPS-адрес демо](https://max-web-apps.github.io/max-web-app-example/) в настройки бота MAX.

Для запуска из исходников установите Node.js 24 и выполните `npm ci`, затем `npm run dev`. Откройте адрес, напечатанный Vite, и добавьте `?mock=1`. Демо подключает `@mwa.js/sdk` и `@mwa.js/bridge` из публичного npm. В режиме имитации можно менять платформу, версию клиента, доступность функций и результат следующей операции.

Команда `npm run check` запускает сборку, проверку типов, линтер и тесты mock. Для браузерных сценариев выполните `npx playwright install chromium` и `npm run test:browser` после сборки.

[Документация SDK](https://max-web-apps.github.io/mwa.js/) · [Серверная авторизация](https://max-web-apps.github.io/mwa.js/platform/authorization.html)

Распространяется по лицензии MIT. Часть проекта подготовлена с помощью [OpenAI Codex](https://openai.com/codex/).
