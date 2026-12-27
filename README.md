# Дневник таксиста 🚕
Мобильное PWA-приложение для учёта смен, доходов, расходов и целей водителя. Данные профиля и смен хранятся в Supabase; авторизация обязательна.

## Запуск
```bash
npm install
npm run dev
```
Для клиентской части задайте в Vercel или локальном `.env`:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

## Supabase
1. Создайте проект Supabase.
2. Выполните `supabase/schema.sql` в SQL Editor.
3. Для интеграции VK отдельно выполните `supabase/vk-integration.sql`.
4. Включите нужные настройки подтверждения email и redirect URLs в Authentication.

## Интеграция VK (2.2 release)
Реализованы:
- одноразовый код привязки VK, действующий 10 минут;
- команды бота: `/привязать TAXI-XXXXXXXXXXXX`, `/статус`, `/сегодня`, `/неделя`, `/аналитика`, `/цель`, `/последняя`, `/помощь`;
- клавиатура быстрых команд;
- отдельные уведомления о завершении смены, получении достижений и начале/окончании паузы;
- отвязка VK в профиле приложения.

### Переменные окружения Vercel
Добавьте серверные переменные (не используйте префикс `VITE_` для секретов):
- `SUPABASE_URL` — URL проекта Supabase;
- `SUPABASE_SERVICE_ROLE_KEY` — service_role key Supabase, только на сервере;
- `VK_GROUP_ID` — ID сообщества, для этого проекта `244191942`;
- `VK_GROUP_TOKEN` — токен доступа сообщества с разрешением «Сообщения сообщества»;
- `VK_CALLBACK_SECRET` — придуманный секрет Callback API;
- `VK_CONFIRMATION_CODE` — строка подтверждения, которую покажет VK при настройке Callback API.

### Callback API сообщества
1. В настройках сообщества включите сообщения и Callback API.
2. Укажите адрес сервера: `https://ВАШ-ДОМЕН.vercel.app/api/vk/callback`.
3. Укажите тот же секрет, что в `VK_CALLBACK_SECRET`.
4. Включите событие `message_new`, выберите версию API 5.199.
5. Скопируйте строку подтверждения VK в `VK_CONFIRMATION_CODE` в Vercel и сохраните переменные.
6. После redeploy нажмите «Подтвердить» в настройках Callback API.

Токен сообщества и service_role key нельзя публиковать, помещать в клиентский код или коммитить в Git.

## Основные функции
- Авторизация и регистрация через Supabase Auth.
- Старт, пауза, продолжение и завершение смены.
- Учёт одометра, заказов, поступлений, комиссий, налогов и расходов.
- Погода и оценка смены при завершении.
- История, карточка смены, аналитика и цели на день/неделю/месяц.
- Светлая, тёмная и новогодняя темы; PWA для iPhone.


## Taxi Diary 2.1 Release — maintenance mode

Run the migration in supabase/migrations/20261215_maintenance_mode.sql in the Supabase SQL Editor (or execute the matching section at the end of supabase/schema.sql).

The VK community bot accepts maintenance commands only from developer VK ID 208376817:
- /тех включить — enables the maintenance screen for all app visitors.
- /тех выключить — disables maintenance mode and restores app access.

The app checks the maintenance status every 15 seconds. The status endpoint uses the server-side SUPABASE_SERVICE_ROLE_KEY; do not expose this key in any VITE_ variable.


## Taxi Diary 2.2 Release — achievements and VK
Run `supabase/migrations/20261227_achievements_vk_notifications.sql` in the Supabase SQL Editor. It adds the achievement ledger and VK notification preferences. The same SQL is included at the end of `supabase/schema.sql`.

The profile includes 28 achievements for completed shifts, consecutive work days, net earnings and distance. Existing progress is silently synchronized on login; new unlocks can be sent to VK when enabled.

VK bot commands:
- `/аналитика` — sends a PNG earnings calendar for the current month, rendered server-side with Canvas.
- `/цель` — shows daily, weekly and monthly goal progress.
- Both commands are also available from the persistent bot keyboard.

VK settings include independent switches for shift-completion alerts, achievement alerts, and pause start/end alerts. The calendar image upload uses the existing community token and VK photo upload API; no additional Vercel secrets are required.


## Taxi Diary 2.2.1 hotfix
Run `supabase/migrations/20261227_achievement_dates_calendar.sql` in Supabase SQL Editor. It adds the driver's IANA timezone to profiles so the VK calendar uses the same month and day boundaries as the app.

Achievement streaks are calculated from distinct completed-work dates using timezone-safe calendar-day arithmetic. Existing achievement rows are reconciled on the next authenticated app load; their `unlocked_at` values are corrected to the first completed shift that crossed the threshold. The VK calendar registers a bundled Noto Sans Cyrillic font and displays weekday headings, day numbers and daily net earnings.
