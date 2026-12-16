# PROJECT MEMORY — «Кроля RolePlay» (KrolyaLab)

> **Инструкция:** Если в новом диалоге сбросится контекст, просто прикрепи этот файл `PROJECT_MEMORY.md` первым сообщением — ИИ мгновенно восстановит всю архитектуру, адреса, файлы и правила проекта.

---

## 1. Инфраструктура и домены
* **GitHub Pages (фронтенд всех Mini Apps):**
  * Репозиторий: `genrihub/WebApps`
  * Базовый URL: `https://genrihub.github.io/WebApps`
  * Файлы в корне репозитория `WebApps`:
    * `index.html`, `rush.css`, `rush.js`, `rabbit.svg` — краш-игра **Rabbit Rush**
    * `clan.html`, `styles.css`, `app.js` — мини-приложение **Кланы (Орден Белого Кролика)**
    * `uno.html` — карточная игра **УНО**
    * `coinboss.html` — криптобиржа **CoinBoss**
* **Render Cloud (бэкенд бота + API + админка):**
  * URL: `https://krolya-rp.onrender.com`
  * База данных: SQLite (`group_bot.db`) с фоновой синхронизацией в облако **Turso** (`libsql://krolya-db-genrihub.aws-eu-central-1.turso.io`).

---

## 2. Реализованный функционал и договорённости

### A. Краш-игра «Rabbit Rush» (`index.html`, `rush.css`, `rush.js`)
* **Дизайн:** тёмный неон (`#111318`, `#1a1d24`, лайм `#ddfa78`, кэшаут `#4ade80`, краш `#f87171`), без фейковой шапки Телеграма сверху.
* **Персонаж и аватар:** кибер-кролик `rabbit.svg` на арене (`right: 14px; bottom: 24px;`) с анимацией бега и плавного падения; в левом верхнем углу подгружается `user.photo_url` из `Telegram.WebApp` (или `rabbit.svg`, если фото скрыто).
* **Валюта и ставки:** вместо слова «ДЕМО» стоит эмодзи `🪙`; кнопки множителей ставки `×0.5`, `×2`, `×3`, `×5`; синтезатор звуков на `Web Audio API`.
* **Математика шансов (из `web_admin.py`):**
  * `9%` — мгновенный краш на `1,00×` (`r < 0.09`).
  * `91%` — `0.91 / (1.0 - r)`, максимум `50,00×`.
  * Кривая роста: `1.0 + elapsed * 0.18 + (elapsed ** 1.65) * 0.06`.
* **Режимы работы `rush.js`:** если открыт из бота (в URL переданы `?api=...&uid=...&sig=...`), подключается к живому столу `GLOBAL_CRASH_ROOM` (`/api/crash/state`, `/api/crash/bet`, `/api/crash/cashout`, `/api/crash/cancel`, `/api/crash/next`) и реальному балансу монет в БД. Без параметров работает автономно.

### B. Система Кланов (`clans.py` + `clan.html`, `styles.css`, `app.js`)
* **5 экранов в Mini App:** `Штаб`, `База` (сетка `4×4`), `Штурм`, `Пропуск` (сбор наград строго как в макете — кнопки «Готово» и «Забрать всё»), `Состав` (индекс `KSC`).
* **Вход из бота (`clans.py` и `moderation.py`):**
  * В ЛС с ботом карточка клана имеет **ровно 1 инлайн-кнопку** `web_app` со ссылкой `https://genrihub.github.io/WebApps/clan.html`.
  * В групповом чате (где `web_app` запрещён Telegram) `/клан` отдаёт ссылку `https://t.me/<bot_username>?start=clan`, а `cmd_start_deeplink` в `moderation.py` ловит `args == "clan"` и выдаёт в ЛС карточку с кнопкой WebApp.

### C. Профиль игрока и «Кто ты» (`moderation.py` + `main.py`)
* Просмотр своего и чужого профиля (через `/profile` или реплаем фразой **`кто ты`**).
* Для чужого профиля скрываются инлайн-кнопки `[Основное | Инвентарь | Рабы]`.
* Во всех режимах (`all`, `manager`, `game`) выводится строка **`⏳ В экосистеме Krolya: ...`** (считается от минимального `first_joined_at` в `chat_members` или `joined_at` в `clan_members`).

---

## 3. Структура ключевых файлов бэкенда
* `main.py` — точка входа, мидлвар `track_chats_middleware` (Fast-Path, режимы чата `all`/`manager`/`game`, анти-DDoS), запуск воркеров.
* `web_admin.py` — `aiohttp` сервер: веб-админка `Krolya Lab: Personal` и REST API для Mini Apps (`/api/crash/...`, `/api/uno/...`, `/api/exchange/...`).
* `clans.py` — логика кланов, воркер зарплат по `KSC`, карточка `build_clan_main_view`.
* `moderation.py` — `/start` диплинки (`crash`, `clan`, `uno_`, `exchange`, `tr_`, `cfg_`), профили (`build_profile_view`, `cmd_profile`), модерация.
* `economy_games.py` — рулетка, кости, норка кролика, столы УНО, генератор ссылок WebApp.
* `slavery.py`, `marriages.py`, `items_use.py`, `karma.py`, `rp.py`, `exchange.py`, `trades.py`, `donate.py`, `ranks.py`, `warns.py`, `chat_guard.py`, `chat_settings_ui.py`, `weather.py`, `support_bot.py`, `config.py`, `database.py`.
