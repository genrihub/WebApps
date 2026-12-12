import html
import json
import math
import random
import re
from datetime import datetime, timedelta
from aiogram import Bot, F, Router, types
from aiogram.filters import Command, CommandObject
from aiogram.fsm.context import FSMContext
from aiogram.fsm.state import State, StatesGroup
from io import BytesIO
from PIL import Image, ImageDraw, ImageFont
from aiogram.types import InlineKeyboardMarkup, InlineKeyboardButton, WebAppInfo, LabeledPrice, PreCheckoutQuery, BufferedInputFile, InputMediaPhoto
from database import (
    cursor,
    conn,
    get_user,
    update_balance,
    get_user_rank,
    get_user_clan_id,
    give_item,
    log_event,
)

router = Router()

CLAN_CREATE_COST = 2000

ORG_TYPES = {
    "order": {
        "icon": "⚔️",
        "title": "Орден",
        "markers": ("орден", "order"),
        "roles": {3: "Великий Магистр", 2: "Магистр", 1: "Рыцарь"},
        "buildings": {
            "hq": "👑 Резиденция Магистра",
            "industry": "⚒ Кузница Ордена",
            "recruit": "⛺ Зал посвящения",
            "weapon": "⚔️ Оружейная Ордена",
            "fortress": "🏰 Цитадель Ордена",
            "workshop": "🔧 Мастерская Ордена",
        },
        "troop_name": "Паладины",
        "atk_mult": 1.0,
        "def_mult": 1.45,
        "econ_mult": 0.80,
        "xp_mult": 1.0,
    },
    "syndicate": {
        "icon": "🕶",
        "title": "Синдикат",
        "markers": ("синдикат", "syndicate"),
        "roles": {3: "Дон", 2: "Консильери", 1: "Боец"},
        "buildings": {
            "hq": "👑 Резиденция Дона",
            "industry": "🏭 Подпольный цех",
            "recruit": "🚬 Подпольный клуб",
            "weapon": "🔫 Подпольный арсенал",
            "fortress": "🏢 Бункер Синдиката",
            "workshop": "🔧 Скрытый гараж",
        },
        "troop_name": "Боевики",
        "atk_mult": 1.15,
        "def_mult": 1.15,
        "econ_mult": 1.15,
        "xp_mult": 1.0,
    },
    "guild": {
        "icon": "🛡",
        "title": "Гильдия",
        "markers": ("гильдия", "guild"),
        "roles": {3: "Грандмастер", 2: "Капитан", 1: "Наёмник"},
        "buildings": {
            "hq": "👑 Резиденция Грандмастера",
            "industry": "🏦 Торговая фактория",
            "recruit": "🎯 Гильдейский лагерь",
            "weapon": "🏹 Арсенал Гильдии",
            "fortress": "🗼 Сторожевая башня",
            "workshop": "🔧 Ремесленный двор",
        },
        "troop_name": "Следопыты",
        "atk_mult": 1.10,
        "def_mult": 0.95,
        "econ_mult": 1.10,
        "xp_mult": 1.35,
    },
    "corp": {
        "icon": "⚡",
        "title": "Корпорация",
        "markers": ("корпорация", "group", "corporation"),
        "roles": {3: "Ген. директор (CEO)", 2: "Управляющий", 1: "Сотрудник"},
        "buildings": {
            "hq": "👑 Штаб-квартира CEO",
            "industry": "🏢 Бизнес-центр",
            "recruit": "🏢 Центр найма (HR)",
            "weapon": "🛰 Боевой модуль ЧВК",
            "fortress": "🏢 Охранный центр",
            "workshop": "🔧 Техно-сервис",
        },
        "troop_name": "Оперативники ЧВК",
        "atk_mult": 0.85,
        "def_mult": 0.95,
        "econ_mult": 1.60,
        "xp_mult": 1.0,
    },
    "legion": {
        "icon": "🔥",
        "title": "Легион",
        "markers": ("легион", "legion"),
        "roles": {3: "Легат", 2: "Прокуратор", 1: "Легионер"},
        "buildings": {
            "hq": "👑 Ставка Легата",
            "industry": "⛏ Военный обоз",
            "recruit": "⚔️ Учебный плац",
            "weapon": "🛡 Оружейный склад",
            "fortress": "🏯 Форт Легиона",
            "workshop": "🔧 Полевая мастерская",
        },
        "troop_name": "Легионеры",
        "atk_mult": 1.50,
        "def_mult": 1.10,
        "econ_mult": 0.80,
        "xp_mult": 1.0,
    },
}

BUILDING_BASE_COSTS = {
    "industry": 400,
    "recruit": 450,
    "weapon": 500,
    "wall": 250,
    "fortress": 550,
    "workshop": 400,
}

BUILDING_ICONS = {
    "hq": "👑",
    "industry": "🏭",
    "recruit": "⛺",
    "weapon": "⚔️",
    "wall": "🧱",
    "fortress": "🏰",
    "workshop": "🔧",
}


class ClanCreateFSM(StatesGroup):
    waiting_name = State()
    waiting_tag = State()


class ClanNegoFSM(StatesGroup):
    waiting_amount = State()


class ClanEmblemFSM(StatesGroup):
    waiting_photo = State()


class ClanLendFSM(StatesGroup):
    waiting_amount = State()


class ClanAllySearchFSM(StatesGroup):
    waiting_query = State()


try:
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS clan_relations (
            clan_a INTEGER,
            clan_b INTEGER,
            rel_type TEXT DEFAULT 'alliance',
            created_at TEXT,
            PRIMARY KEY (clan_a, clan_b)
        )
    """)
    conn.commit()
except Exception:
    pass


def get_clan_row(clan_id: int) -> dict | None:
    cursor.execute("SELECT * FROM clans WHERE id = ?", (clan_id,))
    row = cursor.fetchone()
    if not row:
        return None
    cols = [d[0] for d in cursor.description]
    return dict(zip(cols, row))


def get_clan_total_level(clan: dict) -> int:
    return int(clan.get("xp_lvl") or 1) + int(clan.get("star_levels") or 0)


def get_clan_max_members(clan: dict) -> int:
    # На 1 ур. — 5 мест, каждый уровень +1 место (до 30 за опыт + бесконечно за Stars)
    return 4 + get_clan_total_level(clan)


def get_clan_max_commanders(clan: dict) -> int:
    return min(10, 1 + (get_clan_total_level(clan) // 5))


def get_clan_map_size(clan: dict) -> int:
    # 3x3 на 1-9 ур., +1x1 каждые 10 уровней, максимум 8x8
    lvl = get_clan_total_level(clan)
    return min(8, 3 + (lvl // 10))


def get_star_level_price(star_levels: int) -> int:
    # 5 Stars * 2^n
    return 5 * (2 ** max(0, int(star_levels)))


def get_building_title(org_type: str, b_type: str) -> str:
    if b_type == "wall":
        return "🧱 Стена"
    org = ORG_TYPES.get(org_type or "guild", ORG_TYPES["guild"])
    return org["buildings"].get(b_type, "🏗 Постройка")


def get_role_title(org_type: str, role: int, is_commander: int = 0) -> str:
    org = ORG_TYPES.get(org_type or "guild", ORG_TYPES["guild"])
    base = org["roles"].get(int(role), "Участник")
    if int(role) == 1 and int(is_commander):
        return f"🎖 Командир ({base})"
    return base


def is_clan_at_war(clan_id: int) -> dict | None:
    cursor.execute(
        "SELECT * FROM clan_wars WHERE (attacker_id = ? OR defender_id = ?) AND status IN ('active', 'negotiating') LIMIT 1",
        (clan_id, clan_id)
    )
    row = cursor.fetchone()
    if not row:
        return None
    cols = [d[0] for d in cursor.description]
    return dict(zip(cols, row))


def add_clan_xp(clan_id: int, raw_xp: int) -> int:
    clan = get_clan_row(clan_id)
    if not clan or raw_xp <= 0:
        return 0
    org = ORG_TYPES.get(clan["org_type"] or "guild", ORG_TYPES["guild"])
    mult = org["xp_mult"]
    # Санкция вассала: -50% прироста опыта
    if clan.get("suzerain_id"):
        mult *= 0.50

    added = max(1, int(raw_xp * mult))
    xp = int(clan["xp"] or 0) + added
    xp_lvl = int(clan["xp_lvl"] or 1)

    while xp_lvl < 30 and xp >= xp_lvl * 500:
        xp -= xp_lvl * 500
        xp_lvl += 1

    if xp_lvl >= 30:
        xp = 0

    cursor.execute("UPDATE clans SET xp = ?, xp_lvl = ? WHERE id = ?", (xp, xp_lvl, clan_id))
    conn.commit()
    return added


def calc_member_ksc(member_row: dict) -> float:
    base = 100.0
    c_treasury = max(0, int(member_row.get("ksc_treasury") or 0))
    c_stars = max(0, int(member_row.get("ksc_stars") or 0))
    c_daily = max(0, int(member_row.get("ksc_daily") or 0))
    c_battles = max(0, int(member_row.get("ksc_battles") or 0))
    c_bonus = float(member_row.get("ksc_bonus") or 0.0)

    raw_score = base + math.sqrt(c_treasury * 10.0) + (25.0 * c_stars) + (12.0 * c_daily) + (30.0 * c_battles) + c_bonus

    role = int(member_row.get("role") or 1)
    role_mult = 1.50 if role == 3 else (1.25 if role == 2 else 1.00)

    tenure_mult = 1.00
    joined_str = member_row.get("joined_at")
    if isinstance(joined_str, str) and joined_str.strip():
        try:
            days_in = max(0, (datetime.now() - datetime.fromisoformat(joined_str)).days)
            tenure_mult = min(1.20, 1.00 + days_in * 0.01)
        except ValueError:
            pass

    return round(raw_score * role_mult * tenure_mult, 2)


def get_clan_total_influence(clan_id: int) -> int:
    clan = get_clan_row(clan_id)
    if not clan or clan.get("suzerain_id"):
        return 0
    total = int(clan.get("influence") or 0)
    cursor.execute("SELECT id, COALESCE(influence, 0) FROM clans WHERE suzerain_id = ?", (clan_id,))
    for _, v_inf in cursor.fetchall():
        total += int(v_inf)
    return total


def calc_cell_combat_stats(clan: dict, cells_map: dict[tuple[int, int], dict], x: int, y: int) -> dict:
    """Считает защиту, контратаку и население клетки с учётом Стен и Крепостей (Крепость = 50% защиты Стены + контратака)."""
    cell = cells_map.get((x, y))
    living = float(clan.get("living_standard") if clan.get("living_standard") is not None else 100.0)
    pop = int((living / 100.0) * (120 if cell else 40))

    if not cell or int(cell["hp"]) <= 0:
        base_def = 30
        base_counter = 0
    else:
        lvl = int(cell["lvl"])
        b_type = cell["b_type"]
        base_def = (220 if b_type == "hq" else 110) * lvl
        base_counter = (25 * lvl) if b_type in ("weapon", "fortress", "hq") else 0

    # Ауры 4 ортогональных соседей
    for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        nb = cells_map.get((x + dx, y + dy))
        if not nb or int(nb["hp"]) <= 0:
            continue
        n_lvl = int(nb["lvl"])
        if nb["b_type"] == "wall":
            base_def += 60 * n_lvl
        elif nb["b_type"] == "fortress":
            # Крепость даёт ровно 50% от защиты Стены (30 * lvl) + бонус контратаки
            base_def += 30 * n_lvl
            base_counter += 45 * n_lvl

    org = ORG_TYPES.get(clan["org_type"] or "guild", ORG_TYPES["guild"])
    final_def = int(base_def * org["def_mult"])
    return {"defense": final_def, "counter": base_counter, "population": pop}
def _validate_clan_name(org_type: str, raw_name: str) -> tuple[bool, str]:
    clean = " ".join(raw_name.strip().split())
    if len(clean) < 5 or len(clean) > 36:
        return False, "❌ Название должно быть от 5 до 36 символов."
    words = [w.lower().strip("«»\"'.,!?-") for w in clean.split() if len(w.strip("«»\"'.,!?-")) >= 2]
    if len(words) < 2:
        return False, "❌ В названии должно быть **минимум 2 слова** (например: `Орден Белого Кролика`)."
    markers = ORG_TYPES[org_type]["markers"]
    if not any(m in words for m in markers):
        m_list = " / ".join(m.capitalize() for m in markers)
        return False, f"❌ В названии обязательно должно присутствовать слово: **{m_list}**!"
    return True, clean


def _validate_clan_tag(raw_tag: str) -> tuple[bool, str]:
    tag = raw_tag.strip().upper()
    if not re.fullmatch(r"[A-Z0-9]{3,6}", tag):
        return False, "❌ Тег должен состоять строго из **3–6 латинских букв или цифр** (например: `KROL`, `VIBE`)."
    return True, tag


@router.message(Command("привязать_клан", "linkclan"))
async def cmd_link_clan_group(message: types.Message):
    if message.chat.type not in ("group", "supergroup"):
        return await message.reply("🔗 Эту команду нужно ввести в нужной Telegram-группе!")
    uid = message.from_user.id
    cid = get_user_clan_id(uid)
    if not cid:
        return await message.reply("❌ Вы не состоите в клане.")
    clan = get_clan_row(cid)
    if not clan or int(clan["leader_id"]) != uid:
        return await message.reply("🔒 Привязать группу к клану может только **Глава клана**!")

    try:
        member = await message.bot.get_chat_member(message.chat.id, uid)
        if member.status not in ("creator", "administrator"):
            return await message.reply("❌ Вы должны быть создателем или администратором этой группы, чтобы привязать её к клану.")
    except Exception:
        return await message.reply("❌ Не удалось проверить ваши права в группе.")

    avatar_id = None
    try:
        chat_info = await message.bot.get_chat(message.chat.id)
        if chat_info.photo:
            avatar_id = chat_info.photo.big_file_id
    except Exception:
        pass

    cursor.execute("UPDATE clans SET linked_chat_id = ?, avatar_file_id = ? WHERE id = ?", (message.chat.id, avatar_id, cid))
    conn.commit()
    await message.reply(
        f"✅ Группа <b>«{html.escape(message.chat.title or '')}»</b> символически привязана к клану <b>[{clan['tag']}] {html.escape(clan['name'])}</b>!\n"
        f"{'🖼 Аватарка группы установлена как герб клана.' if avatar_id else 'ℹ️ У группы пока нет аватарки, но привязка активна.'}",
        parse_mode="HTML"
    )

def build_clan_main_view(clan_id: int, viewer_id: int, bot_username: str | None = None) -> tuple[str, InlineKeyboardMarkup]:
    clan = get_clan_row(clan_id)
    org = ORG_TYPES.get(clan["org_type"] or "guild", ORG_TYPES["guild"])
    total_lvl = get_clan_total_level(clan)
    map_sz = get_clan_map_size(clan)
    max_mem = get_clan_max_members(clan)

    cursor.execute("SELECT COUNT(*) FROM clan_members WHERE clan_id = ?", (clan_id,))
    (mem_cnt,) = cursor.fetchone()

    cursor.execute("SELECT role, is_commander FROM clan_members WHERE clan_id = ? AND user_id = ?", (clan_id, viewer_id))
    m_row = cursor.fetchone()
    my_role, my_cmd = m_row if m_row else (1, 0)

    war = is_clan_at_war(clan_id)
    status_line = "🚨 <b>ВОЕННОЕ ПОЛОЖЕНИЕ</b>" if war else "🕊 <b>Мирное время</b>"

    vassal_line = ""
    if clan.get("suzerain_id"):
        suz = get_clan_row(int(clan["suzerain_id"]))
        suz_tag = f"[{suz['tag']}] {html.escape(suz['name'])}" if suz else f"ID {clan['suzerain_id']}"
        vassal_line = f"\n⛓ <b>Статус:</b> Вассал клана <b>{suz_tag}</b> (дань 15%, опыт -50%)"
    else:
        cursor.execute("SELECT COUNT(*) FROM clans WHERE suzerain_id = ?", (clan_id,))
        (v_cnt,) = cursor.fetchone()
        if v_cnt > 0:
            vassal_line = f"\n👑 <b>Вассалов под контролем:</b> {v_cnt}"

    xp_str = f"{clan['xp']}/{int(clan['xp_lvl']) * 500} XP" if int(clan["xp_lvl"]) < 30 else "MAX XP (30 ур.)"
    star_note = f" + {clan['star_levels']}⭐" if int(clan["star_levels"] or 0) > 0 else ""
    inf_val = get_clan_total_influence(clan_id)

    text = (
        f"{org['icon']} <b>[{clan['tag']}] {html.escape(clan['name'])}</b> ({org['title']})\n"
        f"{status_line}{vassal_line}\n\n"
        f"⭐ <b>Уровень:</b> {total_lvl} (ур. {clan['xp_lvl']}{star_note} | {xp_str})\n"
        f"🌍 <b>Влияние:</b> {inf_val} | ❤️ <b>Уровень жизни:</b> {float(clan['living_standard']):.0f}%\n"
        f"💰 <b>Казна клана:</b> {clan['treasury']} 🪙 (налог в казну: {clan['tax_rate']}%)\n"
        f"🪖 <b>Армия:</b> {clan['regular_army']} родных + {clan['foreign_army']} иностр.\n"
        f"👥 <b>Состав:</b> {mem_cnt}/{max_mem} | 🗺 <b>Карта:</b> {map_sz}×{map_sz}\n"
        f"🎖 <b>Ваша должность:</b> {get_role_title(clan['org_type'], my_role, my_cmd)}"
    )

    btn_text = f"🐇 Открыть штаб [{clan['tag']}]"
    if bot_username:
        tg_link = "/".join(["https:/", "t.me", f"{bot_username}?start=clan"])
        btn = InlineKeyboardButton(text=btn_text, url=tg_link)
    else:
        web_link = "/".join(["https:/", "genrihub.github.io", "WebApps", "clan.html"])
        btn = InlineKeyboardButton(text=btn_text, web_app=WebAppInfo(url=web_link))


    return text, InlineKeyboardMarkup(inline_keyboard=[[btn]])

@router.message(Command("клан", "clan"))
@router.message(F.text.lower().in_({"клан", "мой клан", "🏰 клан"}))
async def cmd_clan_menu(message: types.Message, state: FSMContext):
    from onboarding import require_gender
    if not await require_gender(message, "кланов"):
        return

    await state.clear()
    uid = message.from_user.id
    get_user(uid, message.from_user.username)
    cid = get_user_clan_id(uid)

    if not cid:
        kb = InlineKeyboardMarkup(inline_keyboard=[
            [InlineKeyboardButton(text=f"🏗 Создать клан ({CLAN_CREATE_COST} 🪙)", callback_data=f"cl_new:{uid}")],
            [InlineKeyboardButton(text="🏆 Топ кланов (подать заявку)", callback_data="cl_top:global:0")],
        ])

        return await message.reply(
            "🏛 <b>Земли Анархии — Кролевская Федерация</b>\n\n"
            "После падения центральной власти в государстве наступила эпоха <b>права сильного</b>. "
            "Независимые фракции захватывают сектора страны, берут под крыло мирных граждан, строят укрепрайоны и ведут войны за влияние и дань.\n\n"
            "• <b>Защита:</b> фракция поднимает цену вашего порабощения и запрещает бить своих.\n"
            "• <b>Территория:</b> стройте промышленность, стены, крепости, патрули и армию.\n"
            "• <b>Доход:</b> каждые 7 дней казна распределяет прибыль между участниками по индексу <b>KSC</b>.\n\n"
            "<i>Вступите в существующую фракцию по приглашению или основаниите свою (<code>/мир</code> — хроника государства):</i>",
            reply_markup=kb,
            parse_mode="HTML"
        )

    clan = get_clan_row(cid)
    bot_uname = None
    if message.chat.type != "private":
        me = await message.bot.get_me()
        bot_uname = me.username

    text, kb = build_clan_main_view(cid, uid, bot_username=bot_uname)
    if clan:
        try:
            media_obj, c_key = await _get_framed_clan_media(message.bot, clan)
            sent = await message.reply_photo(photo=media_obj, caption=text, reply_markup=kb, parse_mode="HTML")
            if isinstance(media_obj, BufferedInputFile) and sent.photo:
                EMBLEM_FRAME_CACHE[c_key] = sent.photo[-1].file_id
            return sent
        except Exception:
            pass
    await message.reply(text, reply_markup=kb, parse_mode="HTML")


@router.callback_query(F.data.startswith("cl_home:"))
async def cb_clan_home(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    uid = callback.from_user.id
    if get_user_clan_id(uid) != cid:
        return await callback.answer("❌ Вы не состоите в этом клане!", show_alert=True)
    clan = get_clan_row(cid)
    text, kb = build_clan_main_view(cid, uid)
    try:
        if callback.message.photo and clan:
            media_obj, c_key = await _get_framed_clan_media(callback.bot, clan)
            edited = await callback.message.edit_media(
                media=InputMediaPhoto(media=media_obj, caption=text[:1020], parse_mode="HTML"),
                reply_markup=kb
            )
            if isinstance(media_obj, BufferedInputFile) and edited and getattr(edited, "photo", None):
                EMBLEM_FRAME_CACHE[c_key] = edited.photo[-1].file_id
        else:
            await callback.message.edit_text(text, reply_markup=kb, parse_mode="HTML")
    except Exception:
        pass
    await callback.answer()


@router.callback_query(F.data.startswith("cl_new:"))
async def cb_clan_create_start(callback: types.CallbackQuery):
    owner_id = int(callback.data.split(":")[1])
    if callback.from_user.id != owner_id:
        return await callback.answer("🔒 Это чужое меню!", show_alert=True)
    if get_user_clan_id(owner_id):
        return await callback.answer("❌ Вы уже состоите в клане!", show_alert=True)

    rows = []
    for key, info in ORG_TYPES.items():
        rows.append([InlineKeyboardButton(text=f"{info['icon']} {info['title']}", callback_data=f"cl_type:{owner_id}:{key}")])

    await _edit_or_replace(callback,
        "🏛 <b>Шаг 1 из 3: Выберите тип организации</b>\n\n"
        "• <b>⚔️ Орден</b> — макс. защита базы и соклановцев, мин. экономика\n"
        "• <b>🔥 Легион</b> — макс. атака в войнах, мин. экономика\n"
        "• <b>⚡ Корпорация</b> — макс. доход казны + 2x бонус личного заработка, почти нет атаки\n"
        "• <b>🕶 Синдикат</b> — универсальный баланс во всём + 1x бонус личного заработка\n"
        "• <b>🛡 Гильдия</b> — ускоренный набор опыта клана (+35% XP) и средний баланс",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
        parse_mode="HTML"
    )
    await callback.answer()


@router.callback_query(F.data.startswith("cl_type:"))
async def cb_clan_pick_type(callback: types.CallbackQuery, state: FSMContext):
    _, owner_str, org_key = callback.data.split(":")
    uid = int(owner_str)
    if callback.from_user.id != uid:
        return await callback.answer("🔒 Это чужое меню!", show_alert=True)
    if org_key not in ORG_TYPES:
        return await callback.answer("❌ Неверный тип!", show_alert=True)

    bal, _ = get_user(uid)
    if bal < CLAN_CREATE_COST:
        return await callback.answer(f"❌ Нужно {CLAN_CREATE_COST} монет (у вас {bal})!", show_alert=True)

    await state.set_state(ClanCreateFSM.waiting_name)
    await state.update_data(org_type=org_key)
    org = ORG_TYPES[org_key]
    m_example = org["markers"][0].capitalize()
    await _edit_or_replace(callback,
        f"{org['icon']} Вы выбрали тип: <b>{org['title']}</b>.\n\n"
        f"✍️ <b>Шаг 2 из 3: Введите название клана</b>\n"
        f"Обязательно используйте слово <b>«{m_example}»</b> + ещё минимум одно слово.\n"
        f"<i>Пример: {m_example} Красного Знамени</i>",
        parse_mode="HTML"
    )
    await callback.answer()


@router.message(ClanCreateFSM.waiting_name, F.text)
async def fsm_clan_name(message: types.Message, state: FSMContext):
    data = await state.get_data()
    org_type = data.get("org_type", "guild")
    ok, res = _validate_clan_name(org_type, message.text or "")
    if not ok:
        return await message.reply(res, parse_mode="Markdown")

    cursor.execute("SELECT 1 FROM clans WHERE LOWER(name) = LOWER(?)", (res,))
    if cursor.fetchone():
        return await message.reply("❌ Клан с таким названием уже существует! Придумайте другое.")

    await state.update_data(clan_name=res)
    await state.set_state(ClanCreateFSM.waiting_tag)
    await message.reply(
        f"✅ Название принято: <b>{html.escape(res)}</b>\n\n"
        f"🏷 <b>Шаг 3 из 3: Введите короткий тег клана</b>\n"
        f"От 3 до 6 латинских букв или цифр (например: <code>KROL</code>):",
        parse_mode="HTML"
    )


@router.message(ClanCreateFSM.waiting_tag, F.text)
async def fsm_clan_tag(message: types.Message, state: FSMContext):
    uid = message.from_user.id
    if get_user_clan_id(uid):
        await state.clear()
        return await message.reply("❌ Вы уже состоите в клане!")

    ok, tag = _validate_clan_tag(message.text or "")
    if not ok:
        return await message.reply(tag, parse_mode="Markdown")

    cursor.execute("SELECT 1 FROM clans WHERE tag = ?", (tag,))
    if cursor.fetchone():
        return await message.reply("❌ Этот тег уже занят другим кланом! Выберите другой.")

    bal, _ = get_user(uid)
    if bal < CLAN_CREATE_COST:
        await state.clear()
        return await message.reply(f"❌ Недостаточно монет для создания клана (нужно {CLAN_CREATE_COST}).")

    data = await state.get_data()
    org_type = data.get("org_type", "guild")
    clan_name = data.get("clan_name")
    await state.clear()

    update_balance(uid, -CLAN_CREATE_COST)
    now_iso = datetime.now().isoformat()
    cursor.execute(
        """
        INSERT INTO clans (name, tag, org_type, leader_id, treasury, tax_rate, xp, xp_lvl, star_levels, influence, living_standard, regular_army, foreign_army, last_income_at, week_started_at, created_at)
        VALUES (?, ?, ?, ?, 0, 30, 0, 1, 0, 10, 100.0, 20, 0, ?, ?, ?)
        """,
        (clan_name, tag, org_type, uid, now_iso, now_iso, now_iso)
    )
    clan_id = cursor.lastrowid
    cursor.execute(
        "INSERT INTO clan_members (clan_id, user_id, role, is_commander, joined_at) VALUES (?, ?, 3, 1, ?)",
        (clan_id, uid, now_iso)
    )
    cursor.execute("UPDATE users SET clan_id = ? WHERE user_id = ?", (clan_id, uid))
    cursor.execute(
        "INSERT INTO clan_map_cells (clan_id, x, y, b_type, lvl, hp, max_hp) VALUES (?, 1, 1, 'hq', 1, 250, 250)",
        (clan_id,)
    )
    conn.commit()
    log_event("Кланы", f"Игрок {uid} создал клан [{tag}] {clan_name} ({org_type})", "INFO", uid)

    text, kb = build_clan_main_view(clan_id, uid)
    await message.reply(f"🎉 <b>Клан успешно основан!</b> Резиденция автоматически возведена в центре карты.\n\n{text}", reply_markup=kb, parse_mode="HTML")

@router.callback_query(F.data.startswith("cl_map:"))
async def cb_clan_map(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=1)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)

    sz = get_clan_map_size(clan)
    cursor.execute("SELECT x, y, b_type, lvl, hp, max_hp FROM clan_map_cells WHERE clan_id = ?", (cid,))
    cells = {(r[0], r[1]): {"b_type": r[2], "lvl": r[3], "hp": r[4], "max_hp": r[5]} for r in cursor.fetchall()}

    cursor.execute("SELECT user_id, assigned_x, assigned_y FROM clan_members WHERE clan_id = ? AND assigned_x IS NOT NULL", (cid,))
    commanders_pos = {(r[1], r[2]): r[0] for r in cursor.fetchall()}

    cursor.execute("SELECT x, y FROM clan_patrols WHERE clan_id = ? AND status = 'active'", (cid,))
    patrols_pos = {(r[0], r[1]) for r in cursor.fetchall()}

    grid = []
    for y in range(sz):
        row_btns = []
        for x in range(sz):
            c = cells.get((x, y))
            if (x, y) in patrols_pos:
                label = "🚓"
            elif c:
                ico = "💥" if int(c["hp"]) <= 0 else BUILDING_ICONS.get(c["b_type"], "🏗")
                guard = "🛡" if (x, y) in commanders_pos else ""
                label = f"{ico}{c['lvl']}{guard}"
            else:
                label = "🛡" if (x, y) in commanders_pos else "▫️"
            row_btns.append(InlineKeyboardButton(text=label, callback_data=f"cl_cell:{cid}:{x}:{y}"))
        grid.append(row_btns)

    grid.append([
        InlineKeyboardButton(text="💰 Собрать прибыль", callback_data=f"cl_collect:{cid}"),
        InlineKeyboardButton(text="🚓 Патрули (12ч)", callback_data=f"cl_patrol:{cid}"),
    ])
    grid.append([InlineKeyboardButton(text="⬅️ В меню клана", callback_data=f"cl_home:{cid}")])

    war_warn = "\n🚨 <i>Идёт война: перестройка зданий заблокирована!</i>" if is_clan_at_war(cid) else ""
    text = (
        f"🗺 <b>Территория клана [{clan['tag']}] ({sz}×{sz})</b>{war_warn}\n"
        f"👑 Штаб | 🏭 Пром. | ⛺ Набор | ⚔️ Оружие | 🧱 Стена | 🏰 Крепость | 🔧 Мастерская | 🚓 Патруль | 🛡 Комендант\n\n"
        f"<i>Нажмите на любую клетку для управления:</i>"
    )
    try:
        if callback.message.photo:
            await callback.message.delete()
            await callback.message.answer(text, reply_markup=InlineKeyboardMarkup(inline_keyboard=grid), parse_mode="HTML")
        else:
            await _edit_or_replace(callback,text, reply_markup=InlineKeyboardMarkup(inline_keyboard=grid), parse_mode="HTML")
    except Exception:
        pass
    await callback.answer()


@router.callback_query(F.data.startswith("cl_cell:"))
async def cb_clan_cell_detail(callback: types.CallbackQuery):
    _, cid_s, xs, ys = callback.data.split(":")
    cid, x, y = int(cid_s), int(xs), int(ys)
    uid = callback.from_user.id
    ok, clan = _verify_clan_actor(callback, cid, min_role=1)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)

    cursor.execute("SELECT role, is_commander, assigned_x, assigned_y FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, uid))
    my_role, my_cmd, my_ax, my_ay = cursor.fetchone()

    cursor.execute("SELECT x, y, b_type, lvl, hp, max_hp FROM clan_map_cells WHERE clan_id = ?", (cid,))
    cells_map = {(r[0], r[1]): {"b_type": r[2], "lvl": r[3], "hp": r[4], "max_hp": r[5]} for r in cursor.fetchall()}
    cell = cells_map.get((x, y))
    stats = calc_cell_combat_stats(clan, cells_map, x, y)
    at_war = bool(is_clan_at_war(cid))

    btns = []
    if not cell:
        desc = f"▫️ <b>Пустая клетка ({x + 1}, {y + 1})</b>\n🛡 Защита сектора: <b>{stats['defense']}</b> | 👥 Население: <b>{stats['population']}</b>"
        if int(my_role) >= 2 and not at_war:
            for b_key, b_cost in BUILDING_BASE_COSTS.items():
                b_name = get_building_title(clan["org_type"], b_key)
                btns.append([InlineKeyboardButton(text=f"🏗 Построить {b_name} ({b_cost} 🪙)", callback_data=f"cl_bld:{cid}:{x}:{y}:{b_key}")])
    else:
        b_title = get_building_title(clan["org_type"], cell["b_type"])
        upg_cost = (BUILDING_BASE_COSTS.get(cell["b_type"], 500)) * int(cell["lvl"])
        desc = (
            f"{b_title} <b>(Ур. {cell['lvl']})</b> — сектор ({x + 1}, {y + 1})\n"
            f"❤️ Прочность: <b>{cell['hp']}/{cell['max_hp']}</b>\n"
            f"🛡 Защита: <b>{stats['defense']}</b> | ⚡ Контратака: <b>{stats['counter']}</b> | 👥 Население: <b>{stats['population']}</b>"
        )
        if int(my_role) >= 2 and not at_war:
            btns.append([InlineKeyboardButton(text=f"⬆️ Улучшить до ур. {int(cell['lvl']) + 1} ({upg_cost} 🪙)", callback_data=f"cl_upg:{cid}:{x}:{y}")])
            if cell["b_type"] != "hq":
                btns.append([InlineKeyboardButton(text="🗑 Снести постройку", callback_data=f"cl_delb:{cid}:{x}:{y}")])

    if int(my_cmd) or int(my_role) >= 2:
        if my_ax == x and my_ay == y:
            btns.append([InlineKeyboardButton(text="🏃 Покинуть пост коменданта", callback_data=f"cl_guard:{cid}:-1:-1")])
        else:
            btns.append([InlineKeyboardButton(text="🛡 Встать комендантом на клетку", callback_data=f"cl_guard:{cid}:{x}:{y}")])

    btns.append([InlineKeyboardButton(text="⬅️ Назад к карте", callback_data=f"cl_map:{cid}")])
    await _edit_or_replace(callback,desc, reply_markup=InlineKeyboardMarkup(inline_keyboard=btns), parse_mode="HTML")
    await callback.answer()
@router.callback_query(F.data.startswith("cl_bld:"))
async def cb_clan_build(callback: types.CallbackQuery):
    _, cid_s, xs, ys, b_key = callback.data.split(":")
    cid, x, y = int(cid_s), int(xs), int(ys)
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню или недостаточно прав!", show_alert=True)
    if is_clan_at_war(cid):
        return await callback.answer("🚨 Во время войны строительство запрещено!", show_alert=True)

    cost = BUILDING_BASE_COSTS.get(b_key, 400)
    if int(clan["treasury"]) < cost:
        return await callback.answer(f"❌ В казне недостаточно монет (нужно {cost})!", show_alert=True)

    cursor.execute("SELECT 1 FROM clan_map_cells WHERE clan_id = ? AND x = ? AND y = ?", (cid, x, y))
    if cursor.fetchone():
        return await callback.answer("❌ Клетка уже занята!", show_alert=True)

    cursor.execute("UPDATE clans SET treasury = treasury - ? WHERE id = ?", (cost, cid))
    cursor.execute(
        "INSERT INTO clan_map_cells (clan_id, x, y, b_type, lvl, hp, max_hp) VALUES (?, ?, ?, ?, 1, 120, 120)",
        (cid, x, y, b_key)
    )
    conn.commit()
    add_clan_xp(cid, 60)
    await callback.answer("✅ Постройка возведена!")
    await cb_clan_map(callback.model_copy(update={"data": f"cl_map:{cid}"}))


@router.callback_query(F.data.startswith("cl_upg:"))
async def cb_clan_upgrade_building(callback: types.CallbackQuery):
    _, cid_s, xs, ys = callback.data.split(":")
    cid, x, y = int(cid_s), int(xs), int(ys)
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню или недостаточно прав!", show_alert=True)
    if is_clan_at_war(cid):
        return await callback.answer("🚨 Во время войны улучшение запрещено!", show_alert=True)

    cursor.execute("SELECT b_type, lvl, max_hp FROM clan_map_cells WHERE clan_id = ? AND x = ? AND y = ?", (cid, x, y))
    cell = cursor.fetchone()
    if not cell:
        return await callback.answer("❌ Постройка не найдена!", show_alert=True)

    b_type, lvl, max_hp = cell
    cost = BUILDING_BASE_COSTS.get(b_type, 500) * int(lvl)
    if int(clan["treasury"]) < cost:
        return await callback.answer(f"❌ В казне недостаточно монет (нужно {cost})!", show_alert=True)

    new_hp = int(max_hp) + 80
    cursor.execute("UPDATE clans SET treasury = treasury - ? WHERE id = ?", (cost, cid))
    cursor.execute("UPDATE clan_map_cells SET lvl = lvl + 1, max_hp = ?, hp = ? WHERE clan_id = ? AND x = ? AND y = ?", (new_hp, new_hp, cid, x, y))
    conn.commit()
    add_clan_xp(cid, 80 * int(lvl))
    await callback.answer("⬆️ Постройка улучшена!")
    await cb_clan_cell_detail(callback.model_copy(update={"data": f"cl_cell:{cid}:{x}:{y}"}))


@router.callback_query(F.data.startswith("cl_delb:"))
async def cb_clan_delete_building(callback: types.CallbackQuery):
    _, cid_s, xs, ys = callback.data.split(":")
    cid, x, y = int(cid_s), int(xs), int(ys)
    ok, _ = _verify_clan_actor(callback, cid, min_role=2)
    if not ok:
        return await callback.answer("🔒 Это чужое меню или нет прав!", show_alert=True)
    if is_clan_at_war(cid):
        return await callback.answer("🚨 Во время войны снос запрещён!", show_alert=True)
    cursor.execute("DELETE FROM clan_map_cells WHERE clan_id = ? AND x = ? AND y = ? AND b_type != 'hq'", (cid, x, y))
    conn.commit()
    await callback.answer("🗑 Постройка снесена")
    await cb_clan_map(callback.model_copy(update={"data": f"cl_map:{cid}"}))
@router.callback_query(F.data.startswith("cl_guard:"))
async def cb_clan_assign_guard(callback: types.CallbackQuery):
    _, cid_s, xs, ys = callback.data.split(":")
    cid, x, y = int(cid_s), int(xs), int(ys)
    uid = callback.from_user.id
    ok, _ = _verify_clan_actor(callback, cid, min_role=1)
    if not ok:
        return await callback.answer("🔒 Это чужое меню!", show_alert=True)
    if x < 0:
        cursor.execute("UPDATE clan_members SET assigned_x = NULL, assigned_y = NULL WHERE clan_id = ? AND user_id = ?", (cid, uid))
        conn.commit()
        await callback.answer("🏃 Вы покинули пост коменданта")
        return await cb_clan_map(callback.model_copy(update={"data": f"cl_map:{cid}"}))

    cursor.execute("UPDATE clan_members SET assigned_x = ?, assigned_y = ? WHERE clan_id = ? AND user_id = ?", (x, y, cid, uid))


    conn.commit()
    await callback.answer("🛡 Вы назначены комендантом этого сектора!")
    await cb_clan_cell_detail(callback.model_copy(update={"data": f"cl_cell:{cid}:{x}:{y}"}))


@router.callback_query(F.data.startswith("cl_patrol:"))
async def cb_clan_patrol_menu(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=1)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    cursor.execute("SELECT id, status, ready_at, expires_at FROM clan_patrols WHERE clan_id = ?", (cid,))
    rows = cursor.fetchall()
    lines = []
    for pid, st, r_at, e_at in rows:
        if st == "preparing":
            lines.append(f"• Патруль #{pid}: ⏳ Мобилизация (готов в {datetime.fromisoformat(r_at).strftime('%H:%M')})")
        else:
            lines.append(f"• Патруль #{pid}: 🚓 На дежурстве (до {datetime.fromisoformat(e_at).strftime('%H:%M')})")
    body = "\n".join(lines) if lines else "<i>Активных и готовящихся патрулей пока нет.</i>"
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="➕ Запустить подготовку патруля (300 🪙 + 10 бойцов, 12ч)", callback_data=f"cl_patrol_add:{cid}")],
        [InlineKeyboardButton(text="⬅️ Назад к карте", callback_data=f"cl_map:{cid}")],
    ])
    await _edit_or_replace(callback,
        f"🚓 <b>Регулярные ИИ-патрули клана [{clan['tag']}]</b>\n\n"
        f"• Подготовка патруля занимает <b>12 часов в мирное время</b>.\n"
        f"• После выхода патруль 12 часов ходит по карте и первым встречает удар врага.\n\n{body}",
        reply_markup=kb,
        parse_mode="HTML"
    )
    await callback.answer()


@router.callback_query(F.data.startswith("cl_patrol_add:"))
async def cb_clan_patrol_add(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню или недостаточно прав!", show_alert=True)
    if is_clan_at_war(cid):
        return await callback.answer("🚨 В военное время нельзя формировать патрули!", show_alert=True)
    if int(clan["treasury"]) < 300 or int(clan["regular_army"]) < 10:
        return await callback.answer("❌ Нужно 300 🪙 в казне и минимум 10 бойцов регулярной армии!", show_alert=True)

    now = datetime.now()
    ready_at = (now + timedelta(hours=12)).isoformat()
    expires_at = (now + timedelta(hours=24)).isoformat()
    cursor.execute("UPDATE clans SET treasury = treasury - 300, regular_army = regular_army - 10 WHERE id = ?", (cid,))
    cursor.execute(
        "INSERT INTO clan_patrols (clan_id, status, ready_at, expires_at, x, y, strength) VALUES (?, 'preparing', ?, ?, 0, 0, 10)",
        (cid, ready_at, expires_at)
    )
    conn.commit()
    await callback.answer("⏳ Мобилизация патруля запущена на 12 часов!", show_alert=True)
    await cb_clan_patrol_menu(callback.model_copy(update={"data": f"cl_patrol:{cid}"}))


@router.callback_query(F.data.startswith("cl_collect:"))
async def cb_clan_collect_income(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=1)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    now = datetime.now()
    last_dt = datetime.fromisoformat(clan["last_income_at"]) if clan.get("last_income_at") else (now - timedelta(hours=6))
    hours_passed = min(24.0, max(0.0, (now - last_dt).total_seconds() / 3600.0))
    if hours_passed < 1.0:
        return await callback.answer("⏳ Сбор прибыли доступен раз в час!", show_alert=True)

    cursor.execute("SELECT COALESCE(SUM(lvl), 0) FROM clan_map_cells WHERE clan_id = ? AND b_type = 'industry' AND hp > 0", (cid,))
    (ind_lvls,) = cursor.fetchone()
    if ind_lvls <= 0:
        return await callback.answer("❌ Постройте хотя бы одно здание Промышленности на карте!", show_alert=True)

    org = ORG_TYPES.get(clan["org_type"] or "guild", ORG_TYPES["guild"])
    living_mult = max(0.1, float(clan["living_standard"]) / 100.0)
    gross = int(ind_lvls * 65 * hours_passed * org["econ_mult"] * living_mult)

    tribute = 0
    if clan.get("suzerain_id"):
        tribute = int(gross * 0.15)
        cursor.execute("UPDATE clans SET treasury = treasury + ? WHERE id = ?", (tribute, int(clan["suzerain_id"])))

    net_gross = gross - tribute
    cursor.execute("UPDATE clans SET treasury = treasury + ?, last_income_at = ? WHERE id = ?", (net_gross, now.isoformat(), cid))
    conn.commit()
    xp_gained = add_clan_xp(cid, int(ind_lvls * 20 * hours_passed))
    trib_note = f" (дань сюзерену: -{tribute} 🪙)" if tribute > 0 else ""
    await callback.answer(f"💰 Собрано +{net_gross} 🪙 и +{xp_gained} XP{trib_note}!", show_alert=True)
    await cb_clan_map(callback.model_copy(update={"data": f"cl_map:{cid}"}))
@router.callback_query(F.data.startswith("cl_dep_menu:"))
async def cb_clan_deposit_menu(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, _ = _verify_clan_actor(callback, cid, min_role=1)
    if not ok:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [
            InlineKeyboardButton(text="➕ 100 🪙", callback_data=f"cl_dep:{cid}:100"),
            InlineKeyboardButton(text="➕ 500 🪙", callback_data=f"cl_dep:{cid}:500"),
            InlineKeyboardButton(text="➕ 2 000 🪙", callback_data=f"cl_dep:{cid}:2000"),
        ],
        [InlineKeyboardButton(text="⬅️ Назад", callback_data=f"cl_home:{cid}")],
    ])
    await _edit_or_replace(callback,
        "💰 <b>Пополнение казны клана</b>\n\n"
        "Взносы в казну повышают ваш индекс <b>KSC</b> (увеличивая вашу долю еженедельной ЗП) и закрывают задания БП клана.\n"
        "<i>В военное время бонус к KSC удваивается (×2)!</i>",
        reply_markup=kb,
        parse_mode="HTML"
    )
    await callback.answer()


@router.callback_query(F.data.startswith("cl_dep:"))
async def cb_clan_deposit_exec(callback: types.CallbackQuery):
    _, cid_s, amt_s = callback.data.split(":")
    cid, amt = int(cid_s), int(amt_s)
    uid = callback.from_user.id
    ok, _ = _verify_clan_actor(callback, cid, min_role=1)
    if not ok:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)

    bal, _ = get_user(uid)
    if bal < amt:
        return await callback.answer(f"❌ Недостаточно монет (у вас {bal})!", show_alert=True)

    update_balance(uid, -amt)
    ksc_add = amt * (2 if is_clan_at_war(cid) else 1)
    cursor.execute("UPDATE clans SET treasury = treasury + ? WHERE id = ?", (amt, cid))
    cursor.execute("UPDATE clan_members SET ksc_treasury = COALESCE(ksc_treasury, 0) + ? WHERE user_id = ?", (ksc_add, uid))
    conn.commit()
    record_clan_bp_event(uid, "treasury", amt)
    await callback.answer(f"✅ Внесено +{amt} 🪙 в казну клана!", show_alert=True)


@router.callback_query(F.data.startswith("cl_mem:"))
async def cb_clan_members(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=1)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    cursor.execute("SELECT * FROM clan_members WHERE clan_id = ?", (cid,))
    cols = [d[0] for d in cursor.description]
    members = [dict(zip(cols, r)) for r in cursor.fetchall()]

    ksc_map = {m["user_id"]: calc_member_ksc(m) for m in members}
    total_ksc = max(1.0, sum(ksc_map.values()))

    lines = []
    for m in sorted(members, key=lambda x: (-int(x["role"]), -ksc_map[x["user_id"]])):
        muid = m["user_id"]
        cursor.execute("SELECT username FROM users WHERE user_id = ?", (muid,))
        ur = cursor.fetchone()
        uname = f"@{html.escape(ur[0])}" if (ur and ur[0]) else f"ID {muid}"
        share = (ksc_map[muid] / total_ksc) * 100.0
        r_title = get_role_title(clan["org_type"], m["role"], m["is_commander"])
        lines.append(f"• {uname} — <b>{r_title}</b> | 📈 KSC: <code>{ksc_map[muid]}</code> ({share:.1f}%)")

    kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="⬅️ Назад", callback_data=f"cl_home:{cid}")]])
    await _edit_or_replace(callback,
        f"👥 <b>Состав клана [{clan['tag']}] и индекс KSC</b>\n\n" + "\n".join(lines),
        reply_markup=kb,
        parse_mode="HTML"
    )
    await callback.answer()


def _verify_clan_actor(callback: types.CallbackQuery, cid: int, min_role: int = 1) -> tuple[bool, dict | None]:
    uid = callback.from_user.id
    if get_user_clan_id(uid) != cid:
        return False, None
    clan = get_clan_row(cid)
    if not clan:
        return False, None
    cursor.execute("SELECT role FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, uid))
    r = cursor.fetchone()
    if not r or int(r[0]) < min_role:
        return False, clan
    return True, clan

async def _edit_or_replace(callback: types.CallbackQuery, text: str, reply_markup: InlineKeyboardMarkup | None = None, parse_mode: str = "HTML"):
    try:
        if callback.message and callback.message.photo:
            await callback.message.edit_caption(caption=text[:1020], reply_markup=reply_markup, parse_mode=parse_mode)
        elif callback.message:
            await callback.message.edit_text(text, reply_markup=reply_markup, parse_mode=parse_mode)
    except Exception:
        pass

VS_BANNER_CACHE: dict[tuple, str] = {}
EMBLEM_FRAME_CACHE: dict[tuple[str, int], str] = {}


def _get_clan_frame_tier(clan: dict) -> int:
    lvl = get_clan_total_level(clan)
    if lvl >= 31:
        return 4  # Бриллиантовая
    if lvl >= 21:
        return 3  # Золотая
    if lvl >= 11:
        return 2  # Серебряная
    return 1      # Обычная (бронзово-стальная)


def _draw_tiered_frame(canvas: Image.Image, x1: int, y1: int, x2: int, y2: int, tier: int):
    draw = ImageDraw.Draw(canvas)
    if tier == 4:
        # Бриллиантовая рамка (ледяной циан + кристальные грани)
        outer, mid, inner, glow = (95, 240, 255), (210, 252, 255), (45, 175, 225), (255, 255, 255)
    elif tier == 3:
        # Золотая рамка
        outer, mid, inner, glow = (218, 165, 32), (255, 223, 95), (160, 110, 15), (255, 245, 185)
    elif tier == 2:
        # Серебряная рамка
        outer, mid, inner, glow = (165, 175, 190), (235, 242, 250), (110, 120, 135), (255, 255, 255)
    else:
        # Обычная (1-10 ур.) — стальная/бронзовая
        outer, mid, inner, glow = (120, 105, 90), (165, 148, 130), (75, 65, 55), (195, 180, 160)

    draw.rectangle([x1 - 12, y1 - 12, x2 + 12, y2 + 12], fill=outer)
    draw.rectangle([x1 - 8, y1 - 8, x2 + 8, y2 + 8], fill=mid)
    draw.rectangle([x1 - 3, y1 - 3, x2 + 3, y2 + 3], fill=inner)

    # Угловые акценты (для золота и бриллианта — усиленные кристаллы)
    c_sz = 14 if tier >= 3 else 8
    for cx, cy in ((x1 - 10, y1 - 10), (x2 + 10, y1 - 10), (x1 - 10, y2 + 10), (x2 + 10, y2 + 10)):
        draw.polygon([(cx, cy - c_sz), (cx + c_sz, cy), (cx, cy + c_sz), (cx - c_sz, cy)], fill=glow, outline=inner)


def _prepare_emblem_img(raw: bytes | None, fallback_tag: str, size: int = 240) -> Image.Image:
    if raw:
        try:
            return Image.open(BytesIO(raw)).convert("RGB").resize((size, size))
        except Exception:
            pass
    im = Image.new("RGB", (size, size), (38, 46, 72))
    d = ImageDraw.Draw(im)
    try:
        fnt = ImageFont.truetype("arialbd.ttf", max(24, size // 5))
    except Exception:
        fnt = ImageFont.load_default()
    d.text((size // 2, size // 2), f"[{fallback_tag}]", fill=(240, 240, 245), anchor="mm", font=fnt)
    return im


def _render_framed_single_emblem(raw: bytes | None, tag: str, tier: int) -> bytes:
    size = 420
    pad = 28
    total = size + pad * 2
    canvas = Image.new("RGB", (total, total), (18, 20, 28))
    emb = _prepare_emblem_img(raw, tag, size=size)
    _draw_tiered_frame(canvas, pad, pad, pad + size - 1, pad + size - 1, tier)
    canvas.paste(emb, (pad, pad))
    out = BytesIO()
    canvas.save(out, format="JPEG", quality=90)
    return out.getvalue()


def _render_vs_banner_bytes(img1_bytes: bytes | None, tag1: str, tier1: int, img2_bytes: bytes | None, tag2: str, tier2: int) -> bytes:
    w, h = 800, 400
    canvas = Image.new("RGB", (w, h), (22, 24, 34))
    draw = ImageDraw.Draw(canvas)

    draw.polygon([(0, 0), (430, 0), (370, h), (0, h)], fill=(28, 42, 74))
    draw.polygon([(430, 0), (w, 0), (w, h), (370, h)], fill=(78, 26, 32))

    emb1 = _prepare_emblem_img(img1_bytes, tag1, size=240)
    emb2 = _prepare_emblem_img(img2_bytes, tag2, size=240)

    _draw_tiered_frame(canvas, 60, 80, 299, 319, tier1)
    canvas.paste(emb1, (60, 80))

    _draw_tiered_frame(canvas, 500, 80, 739, 319, tier2)
    canvas.paste(emb2, (500, 80))

    cx, cy, r = 400, 200, 58
    draw.ellipse([cx - r - 5, cy - r - 5, cx + r + 5, cy + r + 5], fill=(245, 200, 90))
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(20, 20, 26))
    try:
        vs_font = ImageFont.truetype("arialbd.ttf", 52)
    except Exception:
        vs_font = ImageFont.load_default()
    draw.text((cx, cy), "VS", fill=(255, 75, 75), anchor="mm", font=vs_font)

    out = BytesIO()
    canvas.save(out, format="JPEG", quality=88)
    return out.getvalue()


async def _get_framed_clan_media(bot: Bot, clan: dict) -> tuple[str | BufferedInputFile, tuple[str, int]]:
    tier = _get_clan_frame_tier(clan)
    base_key = clan.get("avatar_file_id") or f"tag:{clan['tag']}"
    cache_key = (base_key, tier)
    if cache_key in EMBLEM_FRAME_CACHE:
        return EMBLEM_FRAME_CACHE[cache_key], cache_key

    raw_bytes = None
    if clan.get("avatar_file_id"):
        try:
            buf = await bot.download(clan["avatar_file_id"])
            raw_bytes = buf.read() if buf else None
        except Exception:
            pass

    import asyncio
    if len(EMBLEM_FRAME_CACHE) > 300:
        EMBLEM_FRAME_CACHE.clear()
    jpg = await asyncio.to_thread(_render_framed_single_emblem, raw_bytes, clan["tag"], tier)
    return BufferedInputFile(jpg, filename="clan_framed.jpg"), cache_key


async def _get_vs_banner_media(bot: Bot, clan1: dict, clan2: dict) -> tuple[str | BufferedInputFile, tuple]:
    t1 = _get_clan_frame_tier(clan1)
    t2 = _get_clan_frame_tier(clan2)
    f1 = clan1.get("avatar_file_id") or f"tag:{clan1['tag']}"
    f2 = clan2.get("avatar_file_id") or f"tag:{clan2['tag']}"
    cache_key = (f1, t1, f2, t2)
    if cache_key in VS_BANNER_CACHE:
        return VS_BANNER_CACHE[cache_key], cache_key

    b1 = None
    if clan1.get("avatar_file_id"):
        try:
            buf1 = await bot.download(clan1["avatar_file_id"])
            b1 = buf1.read() if buf1 else None
        except Exception:
            pass

    b2 = None
    if clan2.get("avatar_file_id"):
        try:
            buf2 = await bot.download(clan2["avatar_file_id"])
            b2 = buf2.read() if buf2 else None
        except Exception:
            pass

    import asyncio
    if len(VS_BANNER_CACHE) > 300:
        VS_BANNER_CACHE.clear()
    jpg_bytes = await asyncio.to_thread(_render_vs_banner_bytes, b1, clan1["tag"], t1, b2, clan2["tag"], t2)
    return BufferedInputFile(jpg_bytes, filename="clan_vs.jpg"), cache_key


@router.callback_query(F.data.startswith("cl_cfg:"))
async def cb_clan_settings(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню или у вас недостаточно прав!", show_alert=True)

    expire_dt = (datetime.now() - timedelta(hours=48)).isoformat()
    cursor.execute("UPDATE clan_applications SET status = 'expired' WHERE clan_id = ? AND status = 'pending' AND created_at <= ?", (cid, expire_dt))
    conn.commit()
    cursor.execute("SELECT COUNT(*) FROM clan_applications WHERE clan_id = ? AND status = 'pending'", (cid,))
    (apps_cnt,) = cursor.fetchone()

    star_price = get_star_level_price(clan["star_levels"])
    tax_pct = int(clan["tax_rate"] or 30)
    rows = [
        [InlineKeyboardButton(text=f"📨 Заявки на вступление ({apps_cnt})", callback_data=f"cl_apps:{cid}")],
        [InlineKeyboardButton(text="👥 Управление участниками (роли / кик)", callback_data=f"cl_manage_mem:{cid}")],
        [
            InlineKeyboardButton(text="🔄 Герб из группы", callback_data=f"cl_refresh_ico:{cid}"),
            InlineKeyboardButton(text="🖼 Загрузить свой герб", callback_data=f"cl_upload_ico:{cid}"),
        ],
        [InlineKeyboardButton(text=f"📊 Налог в казну: {tax_pct}% (изменить)", callback_data=f"cl_tax:{cid}")],
        [InlineKeyboardButton(text="❓ Что такое система KSC?", callback_data=f"cl_ksc_help:{cid}")],
        [InlineKeyboardButton(text=f"⭐ Купить уровень клана ({star_price} ⭐)", callback_data=f"cl_star_buy:{cid}")],
        [InlineKeyboardButton(text="🪖 Нанять 10 рекрутов (250 🪙)", callback_data=f"cl_hire:{cid}")],
        [InlineKeyboardButton(text="⬅️ Назад", callback_data=f"cl_home:{cid}")],
    ]
    try:
        await _edit_or_replace(callback,
            f"⚙️ <b>Управление кланом [{clan['tag']}]</b>\n\n"
            f"📊 <b>Отчисления в казну: {tax_pct}%</b> (регулируется от 0% до 50%)\n"
            f"Остальные <b>{100 - tax_pct}%</b> дохода с Промышленности автоматически выдаются участникам раз в 7 дней по системе <b>KSC</b>.\n\n"
            f"🔗 Чтобы установить аватарку клана, введите в нужной группе команду <code>/привязать_клан</code>.",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=rows),
            parse_mode="HTML"
        )
    except Exception:
        pass
    await callback.answer()

@router.callback_query(F.data.startswith("cl_manage_mem:"))
async def cb_clan_manage_members(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    uid = callback.from_user.id
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Нет прав!", show_alert=True)

    is_leader = (int(clan["leader_id"]) == uid)
    cursor.execute("SELECT user_id, role, is_commander FROM clan_members WHERE clan_id = ? ORDER BY role DESC, joined_at ASC", (cid,))
    rows = cursor.fetchall()

    btns = []
    lines = []
    for m_uid, m_role, m_cmd in rows:
        m_uid, m_role = int(m_uid), int(m_role)
        cursor.execute("SELECT username FROM users WHERE user_id = ?", (m_uid,))
        ur = cursor.fetchone()
        uname = f"@{html.escape(ur[0])}" if (ur and ur[0]) else f"ID {m_uid}"
        r_title = get_role_title(clan["org_type"], m_role, m_cmd)
        lines.append(f"• {uname} — <b>{r_title}</b>")

        if m_uid == uid or m_role == 3:
            continue
        row_b = []
        if is_leader:
            if m_role == 1:
                row_b.append(InlineKeyboardButton(text=f"⬆️ Управ. {uname[:12]}", callback_data=f"cl_mact:{cid}:{m_uid}:prom"))
            elif m_role == 2:
                row_b.append(InlineKeyboardButton(text=f"⬇️ Снять {uname[:12]}", callback_data=f"cl_mact:{cid}:{m_uid}:dem"))
            row_b.append(InlineKeyboardButton(text="👑 Передать Главу", callback_data=f"cl_mact:{cid}:{m_uid}:lead"))
        if is_leader or m_role == 1:
            row_b.append(InlineKeyboardButton(text=f"👢 Кик {uname[:10]}", callback_data=f"cl_mact:{cid}:{m_uid}:kick"))
        if row_b:
            btns.append(row_b)

    btns.append([InlineKeyboardButton(text="⬅️ Назад в настройки", callback_data=f"cl_cfg:{cid}")])
    await _edit_or_replace(
        callback,
        f"👥 <b>Управление составом [{clan['tag']}]</b>\n\n" + "\n".join(lines),
        reply_markup=InlineKeyboardMarkup(inline_keyboard=btns),
        parse_mode="HTML"
    )
    await callback.answer()


@router.callback_query(F.data.startswith("cl_mact:"))
async def cb_clan_member_action(callback: types.CallbackQuery):
    _, cid_s, target_s, act = callback.data.split(":")
    cid, tid = int(cid_s), int(target_s)
    uid = callback.from_user.id
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan or tid == uid:
        return await callback.answer("🔒 Действие недоступно!", show_alert=True)

    is_leader = (int(clan["leader_id"]) == uid)
    cursor.execute("SELECT role FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, tid))
    tr = cursor.fetchone()
    if not tr:
        return await callback.answer("❌ Участник не найден!", show_alert=True)
    t_role = int(tr[0])

    if act == "prom" and is_leader and t_role == 1:
        cursor.execute("UPDATE clan_members SET role = 2 WHERE clan_id = ? AND user_id = ?", (cid, tid))
        conn.commit()
        await callback.answer("⬆️ Назначен Управляющим!", show_alert=True)
    elif act == "dem" and is_leader and t_role == 2:
        cursor.execute("UPDATE clan_members SET role = 1 WHERE clan_id = ? AND user_id = ?", (cid, tid))
        conn.commit()
        await callback.answer("⬇️ Понижен до рядового участника.", show_alert=True)
    elif act == "lead" and is_leader:
        cursor.execute("UPDATE clans SET leader_id = ? WHERE id = ?", (tid, cid))
        cursor.execute("UPDATE clan_members SET role = 2 WHERE clan_id = ? AND user_id = ?", (cid, uid))
        cursor.execute("UPDATE clan_members SET role = 3, is_commander = 1 WHERE clan_id = ? AND user_id = ?", (cid, tid))
        conn.commit()
        await callback.answer("👑 Полномочия Главы клана переданы!", show_alert=True)
        return await cb_clan_home(callback.model_copy(update={"data": f"cl_home:{cid}"}))
    elif act == "kick" and (is_leader or t_role == 1) and t_role < 3:
        cursor.execute("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, tid))
        cursor.execute("UPDATE users SET clan_id = NULL WHERE user_id = ?", (tid,))
        conn.commit()
        try:
            await callback.bot.send_message(tid, f"👢 Вы были исключены из клана <b>[{clan['tag']}] {html.escape(clan['name'])}</b>.", parse_mode="HTML")
        except Exception:
            pass
        await callback.answer("👢 Участник исключён из клана.", show_alert=True)

    await cb_clan_manage_members(callback.model_copy(update={"data": f"cl_manage_mem:{cid}"}))


@router.callback_query(F.data.startswith("cl_refresh_ico:"))
async def cb_clan_refresh_avatar(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Нет прав!", show_alert=True)

    linked_chat = clan.get("linked_chat_id")
    if not linked_chat:
        return await callback.answer("🔗 Сначала привяжите группу командой /привязать_клан внутри нужного чата!", show_alert=True)

    try:
        chat_info = await callback.bot.get_chat(int(linked_chat))
        if not chat_info.photo:
            return await callback.answer("❌ В привязанной группе сейчас не установлено фото (аватарка)!", show_alert=True)
        buf = await callback.bot.download(chat_info.photo.big_file_id)
        if not buf:
            return await callback.answer("❌ Не удалось скачать фото группы.", show_alert=True)
        photo_file = BufferedInputFile(buf.read(), filename="clan_emblem.jpg")
        sent = await callback.message.answer_photo(
            photo=photo_file,
            caption=f"🖼 <b>Герб клана [{clan['tag']}] обновлён из привязанной группы!</b>",
            parse_mode="HTML"
        )
        if sent.photo:
            cursor.execute("UPDATE clans SET avatar_file_id = ? WHERE id = ?", (sent.photo[-1].file_id, cid))
            conn.commit()
        await callback.answer("✅ Герб из группы установлен!")
    except Exception as e:
        await callback.answer(f"⚠️ Ошибка получения фото группы: {e}", show_alert=True)


@router.callback_query(F.data.startswith("cl_upload_ico:"))
async def cb_clan_upload_avatar_prompt(callback: types.CallbackQuery, state: FSMContext):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Менять герб клана могут только Глава и Управляющий!", show_alert=True)

    await state.set_state(ClanEmblemFSM.waiting_photo)
    await state.update_data(cid=cid)
    await callback.message.answer(
        f"🖼 <b>Загрузка нового герба для [{clan['tag']}]</b>\n\n"
        f"Отправьте в ответ **любую картинку / фото** (сжатое как фото, не документом).\n"
        f"<i>Для отмены введите <code>/клан</code>.</i>",
        parse_mode="HTML"
    )
    await callback.answer()


@router.message(ClanEmblemFSM.waiting_photo, F.photo)
async def fsm_clan_upload_avatar_save(message: types.Message, state: FSMContext):
    data = await state.get_data()
    cid = int(data.get("cid", 0))
    await state.clear()

    uid = message.from_user.id
    if get_user_clan_id(uid) != cid:
        return await message.reply("❌ Вы не состоите в этом клане.")

    cursor.execute("SELECT role, tag FROM clan_members cm JOIN clans c ON c.id = cm.clan_id WHERE cm.clan_id = ? AND cm.user_id = ?", (cid, uid))
    row = cursor.fetchone()
    if not row or int(row[0]) < 2:
        return await message.reply("🔒 Недостаточно прав для смены герба.")

    permanent_file_id = message.photo[-1].file_id
    cursor.execute("UPDATE clans SET avatar_file_id = ? WHERE id = ?", (permanent_file_id, cid))
    conn.commit()
    await message.reply(f"✅ <b>Новый герб клана [{row[1]}] успешно сохранён!</b> Проверьте его командой <code>/клан</code>.", parse_mode="HTML")


@router.callback_query(F.data.startswith("cl_tax:"))
async def cb_clan_toggle_tax(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=3)
    if not ok or not clan or int(clan["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Менять процент казны может только Глава!", show_alert=True)
    next_tax = (int(clan["tax_rate"] or 0) + 10) % 60
    cursor.execute("UPDATE clans SET tax_rate = ? WHERE id = ?", (next_tax, cid))
    conn.commit()
    await cb_clan_settings(callback.model_copy(update={"data": f"cl_cfg:{cid}"}))


@router.callback_query(F.data.startswith("cl_ksc_help:"))
async def cb_clan_ksc_help(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, _ = _verify_clan_actor(callback, cid, min_role=1)
    if not ok:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    kb = InlineKeyboardMarkup(inline_keyboard=[[InlineKeyboardButton(text="⬅️ Назад в настройки", callback_data=f"cl_cfg:{cid}")]])
    try:
        await _edit_or_replace(callback,
            "📈 <b>Система KSC (Krolya Static Contribution)</b>\n\n"
            "Это система автоматического и справедливого распределения кланового дохода между участниками:\n"
            "• Каждый участник получает базовый минимум, чтобы никто не остался без поддержки.\n"
            "• Чем больше вы помогаете клану (пополняете казну, забираете ежедневные бонусы, участвуете в развитии и боях), тем выше ваш индекс <b>KSC</b> и ваша доля зарплаты.\n"
            "• Учитываются ваша должность и стаж в клане. Выплата происходит автоматически каждые <b>7 дней</b>.",
            reply_markup=kb,
            parse_mode="HTML"
        )
    except Exception:
        pass
    await callback.answer()


@router.callback_query(F.data.startswith("cl_hire:"))
async def cb_clan_hire_army(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню или недостаточно прав!", show_alert=True)
    if int(clan["treasury"]) < 250:
        return await callback.answer("❌ В казне нужно минимум 250 🪙!", show_alert=True)
    cursor.execute("UPDATE clans SET treasury = treasury - 250, regular_army = regular_army + 10 WHERE id = ?", (cid,))
    conn.commit()
    await callback.answer("🪖 Нанято +10 бойцов регулярной армии!", show_alert=True)
    await cb_clan_settings(callback.model_copy(update={"data": f"cl_cfg:{cid}"}))

USED_CLAN_INVOICES: set[str] = set()


@router.callback_query(F.data.startswith("cl_star_buy:"))
async def cb_clan_buy_star_level(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню или недостаточно прав!", show_alert=True)
    cur_star_lvl = int(clan["star_levels"] or 0)
    stars_price = get_star_level_price(cur_star_lvl)
    nonce = f"{int(datetime.now().timestamp())}{random.randint(100, 999)}"
    await callback.message.answer_invoice(
        title=f"Уровень клана [{clan['tag']}]",
        description=f"Повышение уровня клана за Telegram Stars (уровень {cur_star_lvl + 1} за Stars)",
        payload=f"clanstar:{cid}:{cur_star_lvl}:{stars_price}:{nonce}",
        currency="XTR",
        prices=[LabeledPrice(label=f"Уровень клана ({stars_price} ⭐)", amount=stars_price)],
    )
    await callback.answer()

def _ensure_bp_row(user_id: int, clan_id: int) -> dict:
    now = datetime.now()
    week_key = f"{now.isocalendar().year}-W{now.isocalendar().week}"
    day_key = now.strftime("%Y-%m-%d")

    def _roll_weekly_bp_extras() -> int:
        rare_code = random.choice([100, 200]) if random.random() < 0.10 else 0
        energy_lvl = random.randint(3, 15) if random.random() < 0.40 else 0
        return rare_code + energy_lvl

    cursor.execute("SELECT * FROM clan_bp_progress WHERE user_id = ?", (user_id,))
    row = cursor.fetchone()
    if not row:
        extras_code = _roll_weekly_bp_extras()
        cursor.execute(
            "INSERT INTO clan_bp_progress (user_id, clan_id, week_key, day_key, has_vip_quest) VALUES (?, ?, ?, ?, ?)",
            (user_id, clan_id, week_key, day_key, extras_code)
        )
        conn.commit()
    else:
        cols = [d[0] for d in cursor.description]
        data = dict(zip(cols, row))
        if data["week_key"] != week_key:
            extras_code = _roll_weekly_bp_extras()
            cursor.execute(
                """
                UPDATE clan_bp_progress SET clan_id = ?, week_key = ?, day_key = ?, bp_points = 0, claimed_lvl = 0,
                has_vip_quest = ?, vip_quest_claimed = 0, daily_done = '', weekly_done = '',
                d_treasury = 0, d_daily = 0, d_work = 0, w_treasury = 0, w_daily = 0, w_actions = 0
                WHERE user_id = ?
                """,
                (clan_id, week_key, day_key, extras_code, user_id)
            )
            conn.commit()
        elif data["day_key"] != day_key:
            cursor.execute(
                "UPDATE clan_bp_progress SET day_key = ?, daily_done = '', d_treasury = 0, d_daily = 0, d_work = 0 WHERE user_id = ?",
                (day_key, user_id)
            )
            conn.commit()

    cursor.execute("SELECT * FROM clan_bp_progress WHERE user_id = ?", (user_id,))
    row = cursor.fetchone()
    cols = [d[0] for d in cursor.description]
    return dict(zip(cols, row))


def record_clan_bp_event(user_id: int, event_type: str, amount: int = 1):
    cid = get_user_clan_id(user_id)
    if not cid:
        return
    bp = _ensure_bp_row(user_id, cid)
    pts_add = 0

    if event_type == "daily":
        cursor.execute("UPDATE clan_members SET ksc_daily = COALESCE(ksc_daily, 0) + 1 WHERE user_id = ?", (user_id,))
        bp["d_daily"] += 1
        bp["w_daily"] += 1
        if "daily" not in bp["daily_done"] and bp["d_daily"] >= 1:
            bp["daily_done"] += ",daily"
            pts_add += 35
        if "wdaily" not in bp["weekly_done"] and bp["w_daily"] >= 5:
            bp["weekly_done"] += ",wdaily"
            pts_add += 120

    elif event_type == "treasury":
        bp["d_treasury"] += amount
        bp["w_treasury"] += amount
        if "treas" not in bp["daily_done"] and bp["d_treasury"] >= 200:
            bp["daily_done"] += ",treas"
            pts_add += 40
        if "wtreas" not in bp["weekly_done"] and bp["w_treasury"] >= 2000:
            bp["weekly_done"] += ",wtreas"
            pts_add += 150

    elif event_type == "work_or_enslave":
        bp["d_work"] += amount
        bp["w_actions"] += amount
        if "work" not in bp["daily_done"] and bp["d_work"] >= 1:
            bp["daily_done"] += ",work"
            pts_add += 35
        if "wact" not in bp["weekly_done"] and bp["w_actions"] >= 5:
            bp["weekly_done"] += ",wact"
            pts_add += 130

    cursor.execute(
        """
        UPDATE clan_bp_progress SET
            bp_points = bp_points + ?, daily_done = ?, weekly_done = ?,
            d_treasury = ?, d_daily = ?, d_work = ?, w_treasury = ?, w_daily = ?, w_actions = ?
        WHERE user_id = ?
        """,
        (pts_add, bp["daily_done"], bp["weekly_done"], bp["d_treasury"], bp["d_daily"], bp["d_work"], bp["w_treasury"], bp["w_daily"], bp["w_actions"], user_id)
    )
    conn.commit()
@router.callback_query(F.data.startswith("cl_bp:"))
async def cb_clan_bp_view(callback: types.CallbackQuery):
    parts = callback.data.split(":")
    cid = int(parts[1])
    tab = parts[2] if len(parts) > 2 else "std"
    uid = callback.from_user.id
    ok, _ = _verify_clan_actor(callback, cid, min_role=1)
    if not ok:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)

    bp = _ensure_bp_row(uid, cid)
    is_vip = get_user_rank(uid) in ("vip", "owner")
    pts = int(bp["bp_points"] or 0)
    cur_lvl = min(15, pts // 100)
    claimed = int(bp["claimed_lvl"] or 0)
    avail_std = max(0, cur_lvl - claimed)

    vip_claimed = int(bp["vip_quest_claimed"] or 0)
    avail_vip = max(0, cur_lvl - vip_claimed)

    bar_filled = min(10, (pts % 100) // 10)
    bar = "▰" * bar_filled + "▱" * (10 - bar_filled)

    tab_row = [
        InlineKeyboardButton(
            text=("✅ 🎖 Обычный БП" if tab == "std" else "🎖 Обычный БП"),
            callback_data=f"cl_bp:{cid}:std"
        ),
        InlineKeyboardButton(
            text=("✅ 💎 VIP БП" if tab == "vip" else "💎 VIP БП"),
            callback_data=f"cl_bp:{cid}:vip"
        ),
    ]
    btns = [tab_row]

    raw_extra = int(bp["has_vip_quest"] or 0)
    energy_bonus_lvl = raw_extra % 100

    if tab == "vip":
        vip_lock = "💎 <b>Статус:</b> Активен (доступны все награды VIP-ветки)" if is_vip else "🔒 <b>Статус:</b> Требуется личная подписка <b>💎 VIP</b> (<code>/donate</code>)"
        body_block = (
            f"{vip_lock}\n\n"
            f"🎁 <b>Эксклюзивная ветка наград VIP за каждый уровень БП:</b>\n"
            f"• <b>+150 XP</b> в развитие клана за уровень\n"
            f"• <b>+15 очков KSC</b> в ваш недельный вклад\n"
            f"• <b>+100 монет</b> на личный баланс\n"
            f"• На <b>5, 10 и 15 уровне</b>: редкие клановые предметы (<i>Ремкомплект, Шифровальный дрон, Вексель вклада</i>)"
        )
        if is_vip and avail_vip > 0:
            btns.append([InlineKeyboardButton(text=f"💎 Забрать VIP-награды ({avail_vip} ур.)", callback_data=f"cl_bp_vipclaim:{cid}")])
        elif not is_vip:
            btns.append([InlineKeyboardButton(text="💎 Подключить VIP-подписку", callback_data="don_menu:vip")])
    else:
        energy_note = ""
        if energy_bonus_lvl > 0:
            e_done = "✅ получено" if claimed >= energy_bonus_lvl else f"на {energy_bonus_lvl} ур."
            energy_note = f"\n⚡ <b>Бонус недели в треке:</b> <code>Энергетик турбо-смена</code> ({e_done})"
        body_block = (
            f"👤 <b>Статус:</b> Базовый трек (доступен всем участникам){energy_note}\n\n"
            f"🎁 <b>Награды обычного БП за каждый уровень:</b>\n"
            f"• <b>+120 XP</b> в развитие клана + <b>+10 KSC</b> + <b>+60 монет</b>\n\n"
            f"📅 <b>Ежедневные задания:</b>\n"
            f"• Собрать /daily: {min(1, bp['d_daily'])}/1 (+35 очков)\n"
            f"• Внести в казну 200 🪙: {min(200, bp['d_treasury'])}/200 (+40 очков)\n"
            f"• Отработать / поработить: {min(1, bp['d_work'])}/1 (+35 очков)\n\n"
            f"📆 <b>Недельные задания:</b>\n"
            f"• 5 раз забрать /daily: {min(5, bp['w_daily'])}/5 (+120 очков)\n"
            f"• Внести в казну 2 000 🪙: {min(2000, bp['w_treasury'])}/2000 (+150 очков)\n"
            f"• 5 смен или захватов: {min(5, bp['w_actions'])}/5 (+130 очков)"
        )
        if avail_std > 0:
            btns.append([InlineKeyboardButton(text=f"🎁 Забрать награды ({avail_std} ур.)", callback_data=f"cl_bp_claim:{cid}")])

    btns.append([InlineKeyboardButton(text="⬅️ Назад в клан", callback_data=f"cl_home:{cid}")])

    text = (
        f"🎖 <b>Боевой Пропуск клана (7-дневный сезон)</b>\n"
        f"📊 <b>Уровень БП:</b> {cur_lvl} / 15 ({pts} очков)\n"
        f"{bar} ({pts % 100}/100 до след. уровня)\n\n"
        f"{body_block}"
    )
    try:
        await _edit_or_replace(callback, text, reply_markup=InlineKeyboardMarkup(inline_keyboard=btns), parse_mode="HTML")
    except Exception:
        pass
    await callback.answer()
@router.callback_query(F.data.startswith("cl_bp_claim:"))
async def cb_clan_bp_claim(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    uid = callback.from_user.id
    ok, _ = _verify_clan_actor(callback, cid, min_role=1)
    if not ok:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    bp = _ensure_bp_row(uid, cid)
    cur_lvl = min(15, int(bp["bp_points"] or 0) // 100)
    claimed = int(bp["claimed_lvl"] or 0)
    levels_to_claim = cur_lvl - claimed
    if levels_to_claim <= 0:
        return await callback.answer("ℹ️ Пока нет новых наград!", show_alert=True)

    raw_extra = int(bp["has_vip_quest"] or 0)
    energy_bonus_lvl = raw_extra % 100
    got_energy = (energy_bonus_lvl > 0 and claimed < energy_bonus_lvl <= cur_lvl)
    if got_energy:
        give_item(uid, "энергетик турбо-смена", 1)

    xp_reward = levels_to_claim * 120
    ksc_reward = levels_to_claim * 10
    coins_reward = levels_to_claim * 60

    add_clan_xp(cid, xp_reward)
    update_balance(uid, coins_reward)
    cursor.execute("UPDATE clan_members SET ksc_bonus = COALESCE(ksc_bonus, 0) + ? WHERE user_id = ?", (ksc_reward, uid))
    cursor.execute("UPDATE clan_bp_progress SET claimed_lvl = ? WHERE user_id = ?", (cur_lvl, uid))
    conn.commit()

    bonus_txt = f" + бонус {energy_bonus_lvl} ур.: ⚡ Энергетик турбо-смена!" if got_energy else "!"
    await callback.answer(f"🎁 Получено: +{xp_reward} XP клану, +{ksc_reward} KSC и +{coins_reward} 🪙{bonus_txt}", show_alert=True)
    await cb_clan_bp_view(callback.model_copy(update={"data": f"cl_bp:{cid}:std"}))


@router.callback_query(F.data.startswith("cl_bp_vipclaim:"))
async def cb_clan_bp_vip_claim(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    uid = callback.from_user.id
    ok, _ = _verify_clan_actor(callback, cid, min_role=1)
    if not ok:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    if get_user_rank(uid) not in ("vip", "owner"):
        return await callback.answer("🔒 Эта ветка доступна только владельцам VIP-подписки!", show_alert=True)

    bp = _ensure_bp_row(uid, cid)
    cur_lvl = min(15, int(bp["bp_points"] or 0) // 100)
    vip_claimed = int(bp["vip_quest_claimed"] or 0)
    levels_to_claim = cur_lvl - vip_claimed
    if levels_to_claim <= 0:
        return await callback.answer("ℹ️ Пока нет новых VIP-наград!", show_alert=True)

    xp_reward = levels_to_claim * 150
    ksc_reward = levels_to_claim * 15
    coins_reward = levels_to_claim * 100

    add_clan_xp(cid, xp_reward)
    update_balance(uid, coins_reward)
    cursor.execute("UPDATE clan_members SET ksc_bonus = COALESCE(ksc_bonus, 0) + ? WHERE user_id = ?", (ksc_reward, uid))
    cursor.execute("UPDATE clan_bp_progress SET vip_quest_claimed = ? WHERE user_id = ?", (cur_lvl, uid))

    milestones = []
    if vip_claimed < 5 <= cur_lvl:
        give_item(uid, "ремкомплект инженера", 1)
        milestones.append("🔧 Ремкомплект инженера")
    if vip_claimed < 10 <= cur_lvl:
        give_item(uid, "шифровальный дрон", 1)
        milestones.append("🛸 Шифровальный дрон")
    if vip_claimed < 15 <= cur_lvl:
        give_item(uid, "вексель вклада", 1)
        milestones.append("📈 Вексель вклада")

    conn.commit()
    extra_str = (" + " + ", ".join(milestones)) if milestones else ""
    await callback.answer(f"💎 VIP БП: +{xp_reward} XP клану, +{ksc_reward} KSC и +{coins_reward} 🪙{extra_str}!", show_alert=True)
    await cb_clan_bp_view(callback.model_copy(update={"data": f"cl_bp:{cid}:vip"}))




@router.callback_query(F.data.startswith("cl_top:"))
async def cb_clan_top(callback: types.CallbackQuery):
    _, scope, _ = callback.data.split(":")
    chat_id = callback.message.chat.id if callback.message and callback.message.chat else 0

    if scope == "chat" and chat_id < 0:
        cursor.execute("""
            SELECT DISTINCT c.id, c.name, c.tag, c.org_type, c.xp_lvl, c.star_levels
            FROM clans c
            JOIN clan_members cm ON cm.clan_id = c.id
            JOIN chat_members chm ON chm.user_id = cm.user_id
            WHERE chm.chat_id = ? AND c.suzerain_id IS NULL
        """, (chat_id,))
        rows = cursor.fetchall()
        title = "🏠 <b>Локальный топ кланов чата</b>"
    else:
        scope = "global"
        cursor.execute("SELECT id, name, tag, org_type, xp_lvl, star_levels FROM clans WHERE suzerain_id IS NULL")
        rows = cursor.fetchall()
        title = "🌍 <b>Глобальный топ кланов</b>"

    ranked = []
    for c_id, c_name, c_tag, c_org, x_lvl, s_lvl in rows:
        inf = get_clan_total_influence(c_id)
        ranked.append((inf, int(x_lvl) + int(s_lvl), c_id, c_name, c_tag, c_org))
    ranked.sort(key=lambda x: (-x[0], -x[1]))

    medals = ("🥇", "🥈", "🥉")
    lines = []
    for idx, (inf, lvl, _, c_name, c_tag, c_org) in enumerate(ranked[:10]):
        pref = medals[idx] if idx < 3 else f"<b>{idx + 1}.</b>"
        ico = ORG_TYPES.get(c_org, ORG_TYPES["guild"])["icon"]
        lines.append(f"{pref} {ico} <b>[{c_tag}] {html.escape(c_name)}</b> — 🌍 Влияние: <b>{inf}</b> (ур. {lvl})")

    uid = callback.from_user.id
    viewer_clan = get_user_clan_id(uid)
    body = "\n".join(lines) if lines else "<i>В рейтинге пока нет независимых кланов.</i>"
    if not viewer_clan and ranked:
        body += "\n\n<i>👇 Нажмите на клан ниже, чтобы подать заявку на вступление (рассмотрение до 48 ч.):</i>"
    elif viewer_clan and ranked:
        body += "\n\n<i>ℹ️ Вы уже состоите в клане (для подачи заявки в другой нужно сначала покинуть текущий).</i>"

    btns = []
    if not viewer_clan and ranked:
        app_row = []
        for _, _, c_id, _, c_tag, _ in ranked[:10]:
            app_row.append(InlineKeyboardButton(text=f"📩 Подать заявку в [{c_tag}]", callback_data=f"cl_apply:{c_id}"))
            if len(app_row) == 2:
                btns.append(app_row)
                app_row = []
        if app_row:
            btns.append(app_row)

    if chat_id < 0:
        btns.append([
            InlineKeyboardButton(text=("✅ 🏠 В чате" if scope == "chat" else "🏠 В чате"), callback_data="cl_top:chat:0"),
            InlineKeyboardButton(text=("✅ 🌍 Глобальный" if scope == "global" else "🌍 Глобальный"), callback_data="cl_top:global:0"),
        ])
    target_chat_arg = chat_id if chat_id < 0 else 0
    target_scope = scope if chat_id < 0 else "global"
    btns.append([
        InlineKeyboardButton(text="⛓ Топ рабовладельцев", callback_data=f"slavtop:{target_scope}:{target_chat_arg}"),
        InlineKeyboardButton(text="⬅️ Закрыть", callback_data="cl_top_close"),
    ])
    try:
        if callback.message.photo:
            await callback.message.delete()
            await callback.message.answer(f"{title}\n\n{body}", reply_markup=InlineKeyboardMarkup(inline_keyboard=btns), parse_mode="HTML")
        else:
            await _edit_or_replace(callback,f"{title}\n\n{body}", reply_markup=InlineKeyboardMarkup(inline_keyboard=btns), parse_mode="HTML")
    except Exception:
        pass
    await callback.answer()


@router.callback_query(F.data == "cl_top_close")
async def cb_clan_top_close(callback: types.CallbackQuery):
    try:
        await callback.message.delete()
    except Exception:
        pass
    await callback.answer()

@router.callback_query(F.data.startswith("cl_apply:"))
async def cb_clan_apply_send(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    uid = callback.from_user.id

    from database import get_user_gender
    if get_user_gender(uid) not in ("male", "female"):
        return await callback.answer("⚠️ Сначала выберите и подтвердите свой пол в ЛС бота (/start)!", show_alert=True)

    if get_user_clan_id(uid):
        return await callback.answer("❌ Вы уже состоите в клане!", show_alert=True)

    clan = get_clan_row(cid)
    if not clan:
        return await callback.answer("❌ Клан не найден!", show_alert=True)

    cursor.execute("SELECT COUNT(*) FROM clan_members WHERE clan_id = ?", (cid,))
    (cur_cnt,) = cursor.fetchone()
    if cur_cnt >= get_clan_max_members(clan):
        return await callback.answer("❌ В этом клане сейчас нет свободных мест!", show_alert=True)

    expire_dt = (datetime.now() - timedelta(hours=48)).isoformat()
    cursor.execute("UPDATE clan_applications SET status = 'expired' WHERE status = 'pending' AND created_at <= ?", (expire_dt,))
    conn.commit()

    cursor.execute("SELECT 1 FROM clan_applications WHERE clan_id = ? AND user_id = ? AND status = 'pending'", (cid, uid))
    if cursor.fetchone():
        return await callback.answer("⏳ Вы уже подали заявку в этот клан! Ожидайте решения.", show_alert=True)

    cursor.execute("SELECT COUNT(*) FROM clan_applications WHERE user_id = ? AND status = 'pending'", (uid,))
    (my_pending,) = cursor.fetchone()
    if my_pending >= 3:
        return await callback.answer("⚠️ Нельзя держать больше 3 активных заявок одновременно!", show_alert=True)

    get_user(uid, callback.from_user.username)
    cursor.execute(
        "INSERT INTO clan_applications (clan_id, user_id, status, created_at) VALUES (?, ?, 'pending', ?)",
        (cid, uid, datetime.now().isoformat())
    )
    conn.commit()

    try:
        uname = f"@{callback.from_user.username}" if callback.from_user.username else html.escape(callback.from_user.full_name)
        await callback.bot.send_message(
            int(clan["leader_id"]),
            f"📨 <b>Новая заявка на вступление в клан [{clan['tag']}]!</b>\n"
            f"Игрок: <b>{uname}</b> (ID <code>{uid}</code>)\n"
            f"Рассмотрите её в меню <code>/клан</code> → <b>⚙️ Управление</b> (автоотклонение через 48 ч.).",
            parse_mode="HTML"
        )
    except Exception:
        pass

    await callback.answer(f"✅ Заявка в [{clan['tag']}] отправлена! Срок рассмотрения — 48 ч.", show_alert=True)


@router.callback_query(F.data.startswith("cl_apps:"))
async def cb_clan_applications_list(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Просматривать заявки могут только Глава и Управляющие!", show_alert=True)

    expire_dt = (datetime.now() - timedelta(hours=48)).isoformat()
    cursor.execute("UPDATE clan_applications SET status = 'expired' WHERE clan_id = ? AND status = 'pending' AND created_at <= ?", (cid, expire_dt))
    conn.commit()

    cursor.execute("SELECT id, user_id, created_at FROM clan_applications WHERE clan_id = ? AND status = 'pending' ORDER BY id ASC LIMIT 10", (cid,))
    apps = cursor.fetchall()

    lines = []
    btns = []
    now = datetime.now()
    for app_id, a_uid, c_at in apps:
        cursor.execute("SELECT username, balance, gender FROM users WHERE user_id = ?", (a_uid,))
        urow = cursor.fetchone()
        uname = f"@{html.escape(urow[0])}" if (urow and urow[0]) else f"ID {a_uid}"
        bal = int(urow[1]) if urow else 0
        g_ico = "👨" if (urow and urow[2] == "male") else ("👩" if (urow and urow[2] == "female") else "👤")
        rem_h = max(1, int(((datetime.fromisoformat(c_at) + timedelta(hours=48)) - now).total_seconds() // 3600))
        lines.append(f"• {g_ico} {uname} | 💰 {bal} 🪙 | ⏳ осталось ~{rem_h} ч.")
        btns.append([
            InlineKeyboardButton(text=f"✅ Принять {uname[:14]}", callback_data=f"cl_app_act:{cid}:{app_id}:acc"),
            InlineKeyboardButton(text="❌ Отклонить", callback_data=f"cl_app_act:{cid}:{app_id}:dec"),
        ])

    btns.append([InlineKeyboardButton(text="⬅️ Назад в настройки", callback_data=f"cl_cfg:{cid}")])
    body = "\n".join(lines) if lines else "<i>Активных заявок на вступление сейчас нет.</i>"
    try:
        await _edit_or_replace(callback,
            f"📨 <b>Заявки на вступление в [{clan['tag']}]</b>\n"
            f"<i>Нерассмотренные заявки автоматически отклоняются через 48 часов.</i>\n\n{body}",
            reply_markup=InlineKeyboardMarkup(inline_keyboard=btns),
            parse_mode="HTML"
        )
    except Exception:
        pass
    await callback.answer()


@router.callback_query(F.data.startswith("cl_app_act:"))
async def cb_clan_application_decision(callback: types.CallbackQuery):
    _, cid_s, app_s, decision = callback.data.split(":")
    cid, app_id = int(cid_s), int(app_s)
    ok, clan = _verify_clan_actor(callback, cid, min_role=2)
    if not ok or not clan:
        return await callback.answer("🔒 Нет прав для рассмотрения заявок!", show_alert=True)

    cursor.execute("SELECT user_id, status, created_at FROM clan_applications WHERE id = ? AND clan_id = ?", (app_id, cid))
    row = cursor.fetchone()
    if not row or row[1] != "pending":
        return await callback.answer("ℹ️ Эта заявка уже была рассмотрена или истекла!", show_alert=True)

    a_uid, _, c_at = int(row[0]), row[1], row[2]
    if datetime.now() - datetime.fromisoformat(c_at) >= timedelta(hours=48):
        cursor.execute("UPDATE clan_applications SET status = 'expired' WHERE id = ?", (app_id,))
        conn.commit()
        await callback.answer("⌛ Срок заявки (48 ч.) истёк — она автоматически отклонена.", show_alert=True)
        return await cb_clan_applications_list(callback.model_copy(update={"data": f"cl_apps:{cid}"}))

    if decision == "dec":
        cursor.execute("UPDATE clan_applications SET status = 'declined' WHERE id = ?", (app_id,))
        conn.commit()
        try:
            await callback.bot.send_message(a_uid, f"❌ Ваша заявка на вступление в клан <b>[{clan['tag']}] {html.escape(clan['name'])}</b> была отклонена.", parse_mode="HTML")
        except Exception:
            pass
        await callback.answer("❌ Заявка отклонена.")
        return await cb_clan_applications_list(callback.model_copy(update={"data": f"cl_apps:{cid}"}))

    if get_user_clan_id(a_uid):
        cursor.execute("UPDATE clan_applications SET status = 'declined' WHERE id = ?", (app_id,))
        conn.commit()
        await callback.answer("❌ Игрок уже вступил в другой клан!", show_alert=True)
        return await cb_clan_applications_list(callback.model_copy(update={"data": f"cl_apps:{cid}"}))

    cursor.execute("SELECT COUNT(*) FROM clan_members WHERE clan_id = ?", (cid,))
    (cur_cnt,) = cursor.fetchone()
    if cur_cnt >= get_clan_max_members(clan):
        return await callback.answer("❌ В клане закончились свободные места!", show_alert=True)

    now_iso = datetime.now().isoformat()
    cursor.execute("INSERT INTO clan_members (clan_id, user_id, role, is_commander, joined_at) VALUES (?, ?, 1, 0, ?)", (cid, a_uid, now_iso))
    cursor.execute("UPDATE users SET clan_id = ? WHERE user_id = ?", (cid, a_uid))
    cursor.execute("UPDATE clan_applications SET status = 'accepted' WHERE id = ?", (app_id,))
    cursor.execute("UPDATE clan_applications SET status = 'declined' WHERE user_id = ? AND status = 'pending'", (a_uid,))
    conn.commit()

    try:
        await callback.bot.send_message(
            a_uid,
            f"🎉 Ваша заявка одобрена! Вы приняты в клан <b>[{clan['tag']}] {html.escape(clan['name'])}</b>.",
            parse_mode="HTML"
        )
    except Exception:
        pass

    await callback.answer("✅ Игрок принят в клан!", show_alert=True)
    await cb_clan_applications_list(callback.model_copy(update={"data": f"cl_apps:{cid}"}))


@router.callback_query(F.data.startswith("cl_leave:"))
async def cb_clan_leave(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    uid = callback.from_user.id
    ok, clan = _verify_clan_actor(callback, cid, min_role=1)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)
    if int(clan["leader_id"]) == uid:
        return await callback.answer("❌ Глава не может просто выйти из клана!", show_alert=True)
    cursor.execute("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, uid))
    cursor.execute("UPDATE users SET clan_id = NULL WHERE user_id = ?", (uid,))
    conn.commit()
    await _edit_or_replace(callback,"🚪 Вы покинули клан.")
    await callback.answer()
@router.message(Command("пригласить", "invite"))
async def cmd_clan_invite(message: types.Message):
    if message.chat.type == "private" or not message.reply_to_message:
        return await message.reply("📨 Ответьте этой командой на сообщение игрока в группе, чтобы пригласить его в клан!")

    uid = message.from_user.id
    cid = get_user_clan_id(uid)
    if not cid:
        return await message.reply("❌ Вы не состоите в клане.")

    cursor.execute("SELECT role FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, uid))
    r = cursor.fetchone()
    if not r or int(r[0]) < 2:
        return await message.reply("🔒 Приглашать в клан могут только Глава и Управляющий!")

    target = message.reply_to_message.from_user
    if target.is_bot or target.id == uid:
        return await message.reply("❌ Нельзя пригласить бота или самого себя.")
    if get_user_clan_id(target.id):
        return await message.reply("❌ Этот игрок уже состоит в клане!")

    clan = get_clan_row(cid)
    cursor.execute("SELECT COUNT(*) FROM clan_members WHERE clan_id = ?", (cid,))
    (cur_cnt,) = cursor.fetchone()
    if cur_cnt >= get_clan_max_members(clan):
        return await message.reply("❌ В клане достигнут лимит мест! Повысьте уровень клана.")

    kb = InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="✅ Вступить в клан", callback_data=f"cl_inv_acc:{cid}:{target.id}"),
        InlineKeyboardButton(text="❌ Отклонить", callback_data=f"cl_inv_dec:{target.id}"),
    ]])
    await message.reply(
        f"📨 <b>{html.escape(target.full_name)}</b>, вас приглашают в клан <b>[{clan['tag']}] {html.escape(clan['name'])}</b>!",
        reply_markup=kb,
        parse_mode="HTML"
    )


@router.callback_query(F.data.startswith("cl_inv_acc:"))
async def cb_clan_invite_accept(callback: types.CallbackQuery):
    _, cid_s, tid_s = callback.data.split(":")
    cid, tid = int(cid_s), int(tid_s)
    if callback.from_user.id != tid:
        return await callback.answer("🔒 Это приглашение не для вас!", show_alert=True)
    if get_user_clan_id(tid):
        return await callback.answer("❌ Вы уже состоите в клане!", show_alert=True)

    clan = get_clan_row(cid)
    if not clan:
        return await callback.answer("❌ Клан не найден!", show_alert=True)

    cursor.execute("SELECT COUNT(*) FROM clan_members WHERE clan_id = ?", (cid,))
    (cur_cnt,) = cursor.fetchone()
    if cur_cnt >= get_clan_max_members(clan):
        return await callback.answer("❌ Места в клане уже закончились!", show_alert=True)

    get_user(tid, callback.from_user.username)
    now_iso = datetime.now().isoformat()
    cursor.execute("INSERT INTO clan_members (clan_id, user_id, role, is_commander, joined_at) VALUES (?, ?, 1, 0, ?)", (cid, tid, now_iso))
    cursor.execute("UPDATE users SET clan_id = ? WHERE user_id = ?", (cid, tid))
    conn.commit()
    await _edit_or_replace(callback,f"🎉 <b>{html.escape(callback.from_user.full_name)}</b> вступил(а) в клан <b>[{clan['tag']}] {html.escape(clan['name'])}</b>!", parse_mode="HTML")
    await callback.answer("✅ Вы вступили в клан!")


@router.callback_query(F.data.startswith("cl_inv_dec:"))
async def cb_clan_invite_decline(callback: types.CallbackQuery):
    tid = int(callback.data.split(":")[1])
    if callback.from_user.id != tid:
        return await callback.answer("🔒 Это приглашение не для вас!", show_alert=True)
    await _edit_or_replace(callback,"❌ Приглашение в клан отклонено.")
    await callback.answer()


@router.message(Command("командир", "commander"))
async def cmd_toggle_commander(message: types.Message):
    if not message.reply_to_message:
        return await message.reply("🎖 Ответьте этой командой на сообщение соклановца, чтобы назначить или снять Командира сектора!")
    uid = message.from_user.id
    cid = get_user_clan_id(uid)
    clan = get_clan_row(cid) if cid else None
    if not clan or int(clan["leader_id"]) != uid:
        return await message.reply("🔒 Назначать Командиров может только **Глава клана**!")

    target = message.reply_to_message.from_user
    if get_user_clan_id(target.id) != cid or target.id == uid:
        return await message.reply("❌ Игрок должен состоять в вашем клане.")

    cursor.execute("SELECT is_commander FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, target.id))
    row = cursor.fetchone()
    cur_cmd = int(row[0]) if row else 0
    if cur_cmd == 1:
        cursor.execute("UPDATE clan_members SET is_commander = 0, assigned_x = NULL, assigned_y = NULL WHERE user_id = ?", (target.id,))
        conn.commit()
        return await message.reply(f"🔻 С <b>{html.escape(target.full_name)}</b> сняты полномочия Командира.", parse_mode="HTML")

    cursor.execute("SELECT COUNT(*) FROM clan_members WHERE clan_id = ? AND is_commander = 1 AND role = 1", (cid,))
    (cmd_cnt,) = cursor.fetchone()
    max_cmd = get_clan_max_commanders(clan)
    if cmd_cnt >= max_cmd:
        return await message.reply(f"❌ Достигнут лимит Командиров для текущего уровня клана ({cmd_cnt}/{max_cmd})!")

    cursor.execute("UPDATE clan_members SET is_commander = 1 WHERE user_id = ?", (target.id,))
    conn.commit()
    await message.reply(f"🎖 <b>{html.escape(target.full_name)}</b> назначен Командиром! Теперь он может занимать клетки на карте клана.", parse_mode="HTML")


@router.pre_checkout_query(F.invoice_payload.startswith("clanstar:"))
async def pre_checkout_clan_star(query: PreCheckoutQuery):
    payload = query.invoice_payload or ""
    parts = payload.split(":")
    if len(parts) != 5:
        return await query.answer(ok=False, error_message="Некорректные данные заказа.")

    _, cid_s, target_slvl_s, stars_s, nonce = parts
    if nonce in USED_CLAN_INVOICES:
        return await query.answer(ok=False, error_message="Этот счёт уже был оплачен! Выставьте новый счёт.")

    cursor.execute("SELECT 1 FROM donate_logs WHERE item_desc LIKE ?", (f"%[inv:{nonce}]%",))
    if cursor.fetchone():
        USED_CLAN_INVOICES.add(nonce)
        return await query.answer(ok=False, error_message="Этот счёт уже был оплачен! Выставьте новый счёт.")

    clan = get_clan_row(int(cid_s))
    if not clan:
        return await query.answer(ok=False, error_message="Клан не найден.")

    cur_star_lvl = int(clan["star_levels"] or 0)
    expected_price = get_star_level_price(cur_star_lvl)
    if cur_star_lvl != int(target_slvl_s) or int(stars_s) != expected_price:
        return await query.answer(ok=False, error_message="Цена уровня уже изменилась! Выставьте актуальный счёт.")

    await query.answer(ok=True)


@router.message(F.successful_payment, F.successful_payment.invoice_payload.startswith("clanstar:"))
async def successful_clan_star_payment(message: types.Message):
    sp = message.successful_payment
    charge_id = sp.telegram_payment_charge_id or ""
    if charge_id:
        cursor.execute("SELECT 1 FROM donate_logs WHERE charge_id = ?", (charge_id,))
        if cursor.fetchone():
            return

    parts = (sp.invoice_payload or "").split(":")
    if len(parts) != 5:
        return
    _, cid_s, target_slvl_s, _, nonce = parts
    if nonce in USED_CLAN_INVOICES:
        return
    USED_CLAN_INVOICES.add(nonce)

    cid = int(cid_s)
    payer_id = message.from_user.id
    stars_paid = sp.total_amount

    from database import log_donate
    cursor.execute(
        "UPDATE clans SET star_levels = COALESCE(star_levels, 0) + 1 WHERE id = ? AND COALESCE(star_levels, 0) = ?",
        (cid, int(target_slvl_s))
    )
    if get_user_clan_id(payer_id) == cid:
        cursor.execute("UPDATE clan_members SET ksc_stars = COALESCE(ksc_stars, 0) + ? WHERE user_id = ?", (stars_paid, payer_id))
    conn.commit()
    log_donate(payer_id, message.from_user.username, stars_paid, 0, f"Уровень клана ID {cid} [inv:{nonce}]", charge_id)
    await message.answer(
        f"⭐🎉 <b>Уровень клана повышен за {stars_paid} Stars!</b>\n"
        f"Открыто +1 место в составе и усилены характеристики клана.",
        parse_mode="HTML"
    )
def can_declare_war(attacker: dict, target: dict) -> tuple[bool, str]:
    if attacker["id"] == target["id"]:
        return False, "Нельзя объявить войну самому себе."
    if attacker.get("suzerain_id"):
        return False, "⛓ Вассал не может объявлять войны третьим кланам (только восстание против сюзерена)."
    if target.get("suzerain_id"):
        return False, "⛓ Этот клан уже является чьим-то вассалом."
    if is_clan_at_war(attacker["id"]) or is_clan_at_war(target["id"]):
        return False, "🚨 Один из кланов уже находится в состоянии войны."
    c_a, c_b = min(int(attacker["id"]), int(target["id"])), max(int(attacker["id"]), int(target["id"]))
    cursor.execute("SELECT 1 FROM clan_relations WHERE clan_a = ? AND clan_b = ? AND rel_type = 'alliance'", (c_a, c_b))
    if cursor.fetchone():
        return False, "🤝 Вы состоите в союзе с этим кланом! Сначала разорвите союз в дипломатии."
    cd_str = attacker.get("war_cooldown_until")
    if isinstance(cd_str, str) and cd_str.strip():
        try:
            if datetime.now() < datetime.fromisoformat(cd_str):
                return False, "⏳ Кулдаун 12 часов между объявлениями войн ещё не прошёл."
        except ValueError:
            pass
    lvl_diff = abs(get_clan_total_level(attacker) - get_clan_total_level(target))
    if lvl_diff > 5:
        return False, f"⚖️ Слишком большая разница уровней ({lvl_diff} ур., допустимо до 5)."
    return True, ""


@router.callback_query(F.data.startswith("cl_war:"))
async def cb_clan_war_hub(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    uid = callback.from_user.id
    ok, clan = _verify_clan_actor(callback, cid, min_role=1)
    if not ok or not clan:
        return await callback.answer("🔒 Это чужое меню клана!", show_alert=True)

    war = is_clan_at_war(cid)
    btns = []

    if war:
        is_att = int(war["attacker_id"]) == cid
        enemy_id = int(war["defender_id"]) if is_att else int(war["attacker_id"])
        enemy = get_clan_row(enemy_id)
        my_turn = int(war["turn_clan_id"]) == cid
        turn_lbl = "🟢 <b>ВАШ ХОД!</b>" if my_turn else "⏳ Ход противника"

        if war["status"] == "negotiating":
            raw_bal = int(war["nego_reparations"] or 0)
            proposer_id = int(war.get("mobilized_clan_id") or war["attacker_id"])
            my_offer = raw_bal if (is_att and raw_bal > 0) else (-raw_bal if (not is_att and raw_bal < 0) else 0)
            my_demand = -raw_bal if (is_att and raw_bal < 0) else (raw_bal if (not is_att and raw_bal > 0) else 0)

            if raw_bal == 0:
                summary = "🕊 <b>Белый мир</b> (прекращение войны без репараций)"
            elif my_offer > 0:
                summary = f"💸 Мы выплачиваем врагу: <b>{my_offer} 🪙</b>"
            else:
                summary = f"💰 Враг выплачивает нам: <b>{my_demand} 🪙</b>"

            wait_note = (
                "⏳ <i>Вы отправили условия — ожидаем ответа Главы противника (или измените сумму):</i>"
                if proposer_id == cid else
                "📩 <i>Противник предложил условия — подпишите договор или введите свою сумму:</i>"
            )

            text = (
                f"🏳 <b>МИРНЫЕ ПЕРЕГОВОРЫ</b> (против [{enemy['tag']}])\n"
                f"{summary}\n\n"
                f"📤 <b>Предлагаем:</b> {my_offer} 🪙  |  📥 <b>Требуем:</b> {my_demand} 🪙\n"
                f"{wait_note}"
            )
            if int(clan["leader_id"]) == uid:
                btns.append([
                    InlineKeyboardButton(text="📤 Предложить сумму...", callback_data=f"cl_nego_ask:{war['id']}:{cid}:offer"),
                    InlineKeyboardButton(text="📥 Потребовать сумму...", callback_data=f"cl_nego_ask:{war['id']}:{cid}:demand"),
                ])
                btns.append([
                    InlineKeyboardButton(text="🕊 Белый мир (0 / 0)", callback_data=f"cl_nego_adj:{war['id']}:{cid}:zero"),
                ])
                if proposer_id != cid:
                    btns.append([
                        InlineKeyboardButton(text="✅ Подписать мир на этих условиях", callback_data=f"cl_nego_ok:{war['id']}"),
                    ])
                btns.append([
                    InlineKeyboardButton(text="❌ Прервать переговоры (в бой)", callback_data=f"cl_nego_no:{war['id']}"),
                ])
        else:
            text = (
                f"🚨 <b>ВОЙНА ПРОТИВ [{enemy['tag']}] {html.escape(enemy['name'])}</b>\n"
                f"• Ход №{war['turn_number']} | {turn_lbl}\n"
                f"• ❤️ Наш уровень жизни: <b>{float(clan['living_standard']):.0f}%</b> (дезертирство при &lt; 35%)\n"
                f"• 🪖 Наша армия: <b>{clan['regular_army']}</b> родных + <b>{clan['foreign_army']}</b> иностр.\n"
                f"• 🏆 Счёт боя: Мы <b>{war['attacker_points'] if is_att else war['defender_points']}</b> : <b>{war['defender_points'] if is_att else war['attacker_points']}</b> Враг"
            )
            if my_turn:
                btns.append([InlineKeyboardButton(text="🎯 Атаковать клетку врага", callback_data=f"cl_w_atkmap:{war['id']}:{cid}")])
                btns.append([
                    InlineKeyboardButton(text="🔧 Ремонт в Мастерской", callback_data=f"cl_w_rep:{war['id']}:{cid}"),
                    InlineKeyboardButton(text="📢 Срочная мобилизация", callback_data=f"cl_w_mob:{war['id']}:{cid}"),
                ])
                btns.append([
                    InlineKeyboardButton(text="📣 Пропаганда (3 вида)", callback_data=f"cl_w_prop:{war['id']}:{cid}"),
                    InlineKeyboardButton(text="💵 Наёмники ЧВК (400 🪙)", callback_data=f"cl_w_merc:{war['id']}:{cid}"),
                ])
            btns.append([
                InlineKeyboardButton(text="👁 Разведка врага (200 🪙)", callback_data=f"cl_w_scout:{war['id']}:{cid}"),
                InlineKeyboardButton(text="🏳 Мирные переговоры", callback_data=f"cl_w_surr:{war['id']}:{cid}"),
            ])

    else:
        text = (
            f"⚔️ <b>Война и Дипломатия клана [{clan['tag']}]</b>\n\n"
            f"• В мирное время вы можете объявить войну равному клану, заключить союз, запросить ленд-лиз (комиссия 5%) или передать войска."
        )
        if int(clan["leader_id"]) == uid:
            if clan.get("suzerain_id"):
                btns.append([InlineKeyboardButton(text="🔥 Поднять восстание против сюзерена (50% потерь)", callback_data=f"cl_rebel:{cid}")])
                btns.append([InlineKeyboardButton(text="🤝 Сделка о свободе (2 500 🪙 + комса)", callback_data=f"cl_free_deal:{cid}")])
            else:
                btns.append([InlineKeyboardButton(text="⚔️ Объявить войну клану", callback_data=f"cl_w_list:{cid}")])
            btns.append([
                InlineKeyboardButton(text="🤝 Союзы кланов", callback_data=f"cl_ally_menu:{cid}"),
                InlineKeyboardButton(text="📦 Ленд-лиз (помощь)", callback_data=f"cl_lend_menu:{cid}"),
            ])

        btns.append([InlineKeyboardButton(text="⬅️ В меню клана", callback_data=f"cl_home:{cid}")])
    markup = InlineKeyboardMarkup(inline_keyboard=btns)
    try:
        if war and callback.message and callback.message.photo:
            is_att = int(war["attacker_id"]) == cid
            enemy_id = int(war["defender_id"]) if is_att else int(war["attacker_id"])
            enemy_clan = get_clan_row(enemy_id) or {"tag": "ENEMY"}
            vs_media, c_key = await _get_vs_banner_media(callback.bot, clan, enemy_clan)
            edited = await callback.message.edit_media(
                media=InputMediaPhoto(media=vs_media, caption=text[:1020], parse_mode="HTML"),
                reply_markup=markup
            )
            if isinstance(vs_media, BufferedInputFile) and edited and getattr(edited, "photo", None):
                VS_BANNER_CACHE[c_key] = edited.photo[-1].file_id
        else:
            await _edit_or_replace(callback, text, reply_markup=markup)
    except Exception:
        await _edit_or_replace(callback, text, reply_markup=markup)
    await callback.answer()



@router.callback_query(F.data.startswith("cl_w_list:"))
async def cb_clan_war_targets(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, attacker = _verify_clan_actor(callback, cid, min_role=3)
    if not ok or not attacker:
        return await callback.answer("🔒 Это чужое меню или недостаточно прав!", show_alert=True)
    cursor.execute("SELECT id, name, tag, xp_lvl, star_levels FROM clans WHERE id != ? AND suzerain_id IS NULL LIMIT 15", (cid,))
    rows = cursor.fetchall()
    btns = []
    for tid, tname, ttag, xlvl, slvl in rows:
        target = get_clan_row(tid)
        ok_w, _ = can_declare_war(attacker, target)
        if ok_w:
            btns.append([InlineKeyboardButton(text=f"⚔️ [{ttag}] {tname} (ур. {int(xlvl) + int(slvl)})", callback_data=f"cl_w_decl:{cid}:{tid}")])
    btns.append([InlineKeyboardButton(text="⬅️ Назад", callback_data=f"cl_war:{cid}")])
    await _edit_or_replace(callback,
        "🎯 <b>Выберите клан для объявления войны:</b>\n<i>(Доступны свободные кланы близкого уровня)</i>",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=btns),
        parse_mode="HTML"
    )
    await callback.answer()


@router.callback_query(F.data.startswith("cl_w_decl:"))
async def cb_clan_declare_war_exec(callback: types.CallbackQuery):
    _, cid_s, tid_s = callback.data.split(":")
    cid, tid = int(cid_s), int(tid_s)
    attacker = get_clan_row(cid)
    target = get_clan_row(tid)
    if not attacker or int(attacker["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Только Глава может объявить войну!", show_alert=True)

    ok, err = can_declare_war(attacker, target)
    if not ok:
        return await callback.answer(err, show_alert=True)

    now = datetime.now()
    deadline = (now + timedelta(minutes=30)).isoformat()
    def_power = max(100, int(target["regular_army"]) * 10 + 300)
    cursor.execute(
        """
        INSERT INTO clan_wars (attacker_id, defender_id, is_rebellion, status, turn_clan_id, turn_deadline, turn_number, defender_initial_power, started_at)
        VALUES (?, ?, 0, 'active', ?, ?, 1, ?, ?)
        """,
        (cid, tid, cid, deadline, def_power, now.isoformat())
    )
    conn.commit()
    try:
        await callback.bot.send_message(
            int(target["leader_id"]),
            f"🚨 <b>ТРЕВОГА!</b> Клан <b>[{attacker['tag']}] {html.escape(attacker['name'])}</b> объявил войну вашему клану!\n"
            f"Введено военное положение. Откройте меню <code>/клан</code>!",
            parse_mode="HTML"
        )
    except Exception:
        pass
    await callback.answer("⚔️ Война объявлена! Первый ход за вами (лимит 30 мин).", show_alert=True)
    await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))
def _advance_war_turn(war: dict, next_clan_id: int):
    deadline = (datetime.now() + timedelta(minutes=30)).isoformat()
    cursor.execute(
        "UPDATE clan_wars SET turn_clan_id = ?, turn_deadline = ?, turn_number = turn_number + 1 WHERE id = ?",
        (next_clan_id, deadline, war["id"])
    )
    for cid in (int(war["attacker_id"]), int(war["defender_id"])):
        c = get_clan_row(cid)
        if c and float(c["living_standard"]) < 35.0:
            desert_f = min(int(c["foreign_army"]), max(1, int(c["foreign_army"]) // 4))
            desert_r = min(int(c["regular_army"]), max(1, int(c["regular_army"]) // 6))
            cursor.execute(
                "UPDATE clans SET foreign_army = MAX(0, foreign_army - ?), regular_army = MAX(0, regular_army - ?) WHERE id = ?",
                (desert_f, desert_r, cid)
            )
    conn.commit()


def _apply_vassalization_cascade(winner_id: int, loser_id: int):
    cursor.execute("SELECT COALESCE(influence, 0) FROM clans WHERE id = ?", (loser_id,))
    (loser_inf,) = cursor.fetchone()
    cursor.execute("UPDATE clans SET influence = COALESCE(influence, 0) + ? WHERE id = ?", (int(loser_inf), winner_id))
    cursor.execute("UPDATE clans SET suzerain_id = ?, influence = 0 WHERE id = ? OR suzerain_id = ?", (winner_id, loser_id, loser_id))
    conn.commit()


def _finish_war_cleanup(war_id: int, attacker_id: int, defender_id: int, status: str = "finished"):
    cd_until = (datetime.now() + timedelta(hours=12)).isoformat()
    cursor.execute("UPDATE clan_wars SET status = ? WHERE id = ?", (status, war_id))
    cursor.execute("UPDATE clans SET war_cooldown_until = ? WHERE id IN (?, ?)", (cd_until, attacker_id, defender_id))
    cursor.execute("UPDATE clan_map_cells SET hp = max_hp WHERE clan_id IN (?, ?)", (attacker_id, defender_id))
    conn.commit()


@router.callback_query(F.data.startswith("cl_w_atkmap:"))
async def cb_war_attack_map(callback: types.CallbackQuery):
    _, wid_s, cid_s = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    row = cursor.fetchone()
    cols = [d[0] for d in cursor.description]
    war = dict(zip(cols, row))
    if int(war["turn_clan_id"]) != cid:
        return await callback.answer("⏳ Сейчас не ваш ход!", show_alert=True)

    is_att = int(war["attacker_id"]) == cid
    enemy_id = int(war["defender_id"]) if is_att else int(war["attacker_id"])
    scouted = int(war["scouted_attacker"]) if is_att else int(war["scouted_defender"])

    enemy = get_clan_row(enemy_id)
    sz = get_clan_map_size(enemy)
    cursor.execute("SELECT x, y, b_type, lvl, hp FROM clan_map_cells WHERE clan_id = ?", (enemy_id,))
    cells = {(r[0], r[1]): {"b_type": r[2], "lvl": r[3], "hp": r[4]} for r in cursor.fetchall()}

    patrols = set()
    if scouted:
        cursor.execute("SELECT x, y FROM clan_patrols WHERE clan_id = ? AND status = 'active'", (enemy_id,))
        patrols = {(r[0], r[1]) for r in cursor.fetchall()}

    grid = []
    for y in range(sz):
        row_btns = []
        for x in range(sz):
            c = cells.get((x, y))
            if scouted and (x, y) in patrols:
                lbl = "🚓"
            elif c:
                lbl = "💥" if int(c["hp"]) <= 0 else f"{BUILDING_ICONS.get(c['b_type'], '🏗')}{c['lvl']}"
            else:
                lbl = "▫️"
            row_btns.append(InlineKeyboardButton(text=lbl, callback_data=f"cl_w_hit:{wid}:{cid}:{x}:{y}"))
        grid.append(row_btns)
    grid.append([InlineKeyboardButton(text="⬅️ Назад к войне", callback_data=f"cl_war:{cid}")])

    fog_note = "👁 Разведка активна: патрули видны!" if scouted else "🌫 Туман войны: патрули скрыты (проведите Разведку)"
    await _edit_or_replace(callback,
        f"🎯 <b>Выберите клетку базы [{enemy['tag']}] для удара:</b>\n{fog_note}",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=grid),
        parse_mode="HTML"
    )
    await callback.answer()
@router.callback_query(F.data.startswith("cl_w_hit:"))
async def cb_war_execute_hit(callback: types.CallbackQuery):
    _, wid_s, cid_s, xs, ys = callback.data.split(":")
    wid, cid, x, y = int(wid_s), int(cid_s), int(xs), int(ys)
    uid = callback.from_user.id

    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    row = cursor.fetchone()
    cols = [d[0] for d in cursor.description]
    war = dict(zip(cols, row))
    if war["status"] != "active" or int(war["turn_clan_id"]) != cid:
        return await callback.answer("⏳ Ход уже завершён!", show_alert=True)

    is_att = int(war["attacker_id"]) == cid
    enemy_id = int(war["defender_id"]) if is_att else int(war["attacker_id"])
    att_clan = get_clan_row(cid)
    def_clan = get_clan_row(enemy_id)

    cursor.execute("SELECT COALESCE(SUM(lvl), 0) FROM clan_map_cells WHERE clan_id = ? AND b_type = 'weapon' AND hp > 0", (cid,))
    (w_lvl,) = cursor.fetchone()
    org_att = ORG_TYPES.get(att_clan["org_type"] or "guild", ORG_TYPES["guild"])

    army_total = int(att_clan["regular_army"]) + int(att_clan["foreign_army"])
    prop_type = war["attacker_propaganda"] if is_att else war["defender_propaganda"]
    prop_bonus = 1.25 if prop_type == "fury" else 1.0
    atk_power = int((army_total * 6 + w_lvl * 55 + 80) * org_att["atk_mult"] * prop_bonus)

    cursor.execute("SELECT x, y, b_type, lvl, hp, max_hp FROM clan_map_cells WHERE clan_id = ?", (enemy_id,))
    cells_map = {(r[0], r[1]): {"b_type": r[2], "lvl": r[3], "hp": r[4], "max_hp": r[5]} for r in cursor.fetchall()}

    # Проверка окружения: крайние и угловые клетки карты всегда открыты снаружи; окружена может быть только внутренняя клетка (4 соседа)
    sz_enemy = get_clan_map_size(def_clan)
    neighbors = [(x + dx, y + dy) for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)) if 0 <= x + dx < sz_enemy and 0 <= y + dy < sz_enemy]
    if len(neighbors) == 4 and all((nb in cells_map and int(cells_map[nb]["hp"]) > 0) for nb in neighbors):
        return await callback.answer("🧱 Сектор полностью окружён! Сначала разрушьте хотя бы одну соседнюю стену или постройку.", show_alert=True)

    c_stats = calc_cell_combat_stats(def_clan, cells_map, x, y)

    mob_bonus = c_stats["population"] * 2 if int(war.get("mobilized_clan_id") or 0) == enemy_id else 0
    cursor.execute("SELECT strength FROM clan_patrols WHERE clan_id = ? AND status = 'active' AND x = ? AND y = ?", (enemy_id, x, y))
    p_row = cursor.fetchone()
    patrol_def = int(p_row[0]) * 15 if p_row else 0

    total_def = int(c_stats["defense"] * 1.15) + mob_bonus + patrol_def
    damage = max(25, atk_power - (total_def // 3))

    loss_mult = 0.85 if prop_type == "patriot" else 1.0
    att_loss = max(1, int(((total_def + c_stats["counter"]) // 45) * loss_mult))
    def_loss = max(1, atk_power // 40)
    cursor.execute("UPDATE clans SET regular_army = MAX(0, regular_army - ?), living_standard = MAX(10.0, living_standard - 4.0) WHERE id = ?", (att_loss, cid))
    cursor.execute("UPDATE clans SET regular_army = MAX(0, regular_army - ?), living_standard = MAX(10.0, living_standard - 6.0) WHERE id = ?", (def_loss, enemy_id))
    cursor.execute("UPDATE clan_members SET ksc_battles = COALESCE(ksc_battles, 0) + 1 WHERE user_id = ?", (uid,))

    if int(war["is_rebellion"]) == 1 and is_att:
        new_dmg = int(war["defender_damage_taken"]) + damage
        cursor.execute("UPDATE clan_wars SET defender_damage_taken = ? WHERE id = ?", (new_dmg, wid))
        if new_dmg >= int(war["defender_initial_power"]) * 0.5:
            cursor.execute("UPDATE clans SET suzerain_id = NULL WHERE id = ?", (cid,))
            _finish_war_cleanup(wid, cid, enemy_id, "rebellion_won")
            await _edit_or_replace(callback,"🔥🎉 <b>ВОССТАНИЕ УДАЛОСЬ!</b> Вы нанесли сюзерену 50% потерь и вернули независимость клану!", parse_mode="HTML")
            return await callback.answer("🕊 Свобода добыта!")

    target_cell = cells_map.get((x, y))
    if target_cell and int(target_cell["hp"]) > 0:
        new_hp = max(0, int(target_cell["hp"]) - damage)
        cursor.execute("UPDATE clan_map_cells SET hp = ? WHERE clan_id = ? AND x = ? AND y = ?", (new_hp, enemy_id, x, y))
        if new_hp == 0 and target_cell["b_type"] == "hq":
            _apply_vassalization_cascade(cid, enemy_id)
            _finish_war_cleanup(wid, cid, enemy_id, "vassalized")
            add_clan_xp(cid, 600)
            await _edit_or_replace(callback,
                f"👑💥 <b>РЕЗИДЕНЦИЯ ВРАГА РАЗРУШЕНА!</b>\n"
                f"Клан <b>[{def_clan['tag']}]</b> и все его вассалы перешли под вашу власть!",
                parse_mode="HTML"
            )
            return await callback.answer("👑 Полная победа!")

    pts_col = "attacker_points" if is_att else "defender_points"
    cursor.execute(f"UPDATE clan_wars SET {pts_col} = {pts_col} + ? WHERE id = ?", (damage, wid))
    _advance_war_turn(war, enemy_id)

    await _edit_or_replace(callback,
        f"💥 <b>Удар по сектору ({x + 1}, {y + 1}) завершён!</b>\n"
        f"• Нанесено урона: <b>{damage}</b> | Боевые очки: <b>+{damage}</b>\n"
        f"• Наши потери: <b>-{att_loss}</b> бойцов | Потери врага: <b>-{def_loss}</b>\n"
        f"⏳ Ход перешёл противнику (лимит 30 мин).",
        parse_mode="HTML"
    )
    await callback.answer("⚔️ Удар нанесён!")
@router.callback_query(F.data.startswith("cl_w_rep:"))
async def cb_war_repair(callback: types.CallbackQuery):
    _, wid_s, cid_s = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    cursor.execute("SELECT COALESCE(SUM(lvl), 0) FROM clan_map_cells WHERE clan_id = ? AND b_type = 'workshop' AND hp > 0", (cid,))
    (ws_lvl,) = cursor.fetchone()
    if ws_lvl <= 0 or int(clan["treasury"]) < 200:
        return await callback.answer("❌ Нужна целая Мастерская и 200 🪙 в казне!", show_alert=True)

    cursor.execute("UPDATE clans SET treasury = treasury - 200 WHERE id = ?", (cid,))
    cursor.execute("UPDATE clan_map_cells SET hp = MIN(max_hp, hp + ?) WHERE clan_id = ? AND hp > 0", (50 * ws_lvl, cid))
    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    war = dict(zip([d for d in cursor.description], cursor.fetchone()))
    enemy_id = int(war["defender_id"]) if int(war["attacker_id"]) == cid else int(war["attacker_id"])
    _advance_war_turn(war, enemy_id)
    await callback.answer("🔧 Здания отремонтированы в Мастерской! Ход передан.", show_alert=True)


@router.callback_query(F.data.startswith("cl_w_mob:"))
async def cb_war_mobilize(callback: types.CallbackQuery):
    _, wid_s, cid_s = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    if float(clan["living_standard"]) < 35.0:
        return await callback.answer("🚨 Уровень жизни ниже критического (<35%) — население отказывается мобилизоваться!", show_alert=True)
    if int(clan["treasury"]) < 250:
        return await callback.answer("❌ В казне нет денег (нужно 250 🪙) для срочной мобилизации!", show_alert=True)

    cursor.execute("UPDATE clans SET treasury = treasury - 250 WHERE id = ?", (cid,))
    cursor.execute("UPDATE clan_wars SET mobilized_clan_id = ? WHERE id = ?", (cid, wid))
    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    war = dict(zip([d for d in cursor.description], cursor.fetchone()))
    enemy_id = int(war["defender_id"]) if int(war["attacker_id"]) == cid else int(war["attacker_id"])
    _advance_war_turn(war, enemy_id)
    await callback.answer("📢 Срочная мобилизация населения объявлена на 1 ход!", show_alert=True)


@router.callback_query(F.data.startswith("cl_w_prop:"))
async def cb_war_propaganda_menu(callback: types.CallbackQuery):
    _, wid_s, cid_s = callback.data.split(":")
    kb = InlineKeyboardMarkup(inline_keyboard=[
        [InlineKeyboardButton(text="🛡 Патриотический подъём (+14% Ур. жизни, 200 🪙)", callback_data=f"cl_w_pexec:{wid_s}:{cid_s}:patriot")],
        [InlineKeyboardButton(text="🔥 «Священная ярость» (+25% атака, риск бунта!, 300 🪙)", callback_data=f"cl_w_pexec:{wid_s}:{cid_s}:fury")],
        [InlineKeyboardButton(text="📻 Подрывное вещание (-12% Ур. жизни врага + перебежчики, 300 🪙)", callback_data=f"cl_w_pexec:{wid_s}:{cid_s}:subversion")],
        [InlineKeyboardButton(text="⬅️ Назад", callback_data=f"cl_war:{cid_s}")],
    ])
    await _edit_or_replace(callback,
        "📣 <b>Информационно-психологические операции (1 ход):</b>\n\n"
        "• <b>🛡 Патриотический подъём</b> — укрепляет тыл (+14% Ур. жизни) и снижает потери армии.\n"
        "• <b>🔥 «Священная ярость»</b> — фанатичный натиск (+25% к атаке), но при затяжной войне (≥7 хода) вызывает истощение и бунт!\n"
        "• <b>📻 Подрывное вещание</b> — листовки и радио на фронт: роняют мораль врага (-12% Ур. жизни) и переманивают его солдат.",
        reply_markup=kb,
        parse_mode="HTML"
    )
    await callback.answer()

@router.callback_query(F.data.startswith("cl_w_pexec:"))
async def cb_war_propaganda_exec(callback: types.CallbackQuery):
    _, wid_s, cid_s, p_mode = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    cost = 200 if p_mode == "patriot" else 300
    if int(clan["treasury"]) < cost:
        return await callback.answer(f"❌ Нужно {cost} 🪙 в казне!", show_alert=True)

    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    war = dict(zip([d[0] for d in cursor.description], cursor.fetchone()))
    is_att = int(war["attacker_id"]) == cid
    enemy_id = int(war["defender_id"]) if is_att else int(war["attacker_id"])

    cursor.execute("UPDATE clans SET treasury = treasury - ? WHERE id = ?", (cost, cid))
    alert_msg = "📣 Информационная кампания запущена! Ход передан."

    if p_mode == "patriot":
        cursor.execute("UPDATE clans SET living_standard = MIN(100.0, living_standard + 14.0) WHERE id = ?", (cid,))
        alert_msg = "🛡 Патриотический подъём! Уровень жизни +14%, стойкость армии повышена."
    elif p_mode == "subversion":
        enemy = get_clan_row(enemy_id)
        defectors = min(int(enemy["regular_army"]), max(1, int(enemy["regular_army"]) // 10)) if enemy else 0
        cursor.execute("UPDATE clans SET living_standard = MAX(10.0, living_standard - 12.0), regular_army = MAX(0, regular_army - ?) WHERE id = ?", (defectors, enemy_id))
        if defectors > 0:
            cursor.execute("UPDATE clans SET foreign_army = foreign_army + ? WHERE id = ?", (defectors, cid))
        alert_msg = f"📻 Подрывное вещание сработало! Мораль врага -12%, перебежчиков в ваш легион: +{defectors}."
    elif p_mode == "fury":
        if int(war["turn_number"]) >= 7:
            cursor.execute("UPDATE clans SET living_standard = MAX(10.0, living_standard - 25.0) WHERE id = ?", (cid,))
            cursor.execute("UPDATE clans SET foreign_army = foreign_army + 15 WHERE id = ?", (enemy_id,))
            conn.commit()
            _advance_war_turn(war, enemy_id)
            await callback.answer("🔥 БУНТ В ТЫЛУ! Общество истощено затяжной войной — 15 бойцов перешли к врагу!", show_alert=True)
            return await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))
        alert_msg = "🔥 Кампания «Священная ярость» запущена! Атака клана увеличена на +25%."

    col_p = "attacker_propaganda" if is_att else "defender_propaganda"
    cursor.execute(f"UPDATE clan_wars SET {col_p} = ? WHERE id = ?", (p_mode, wid))
    _advance_war_turn(war, enemy_id)
    await callback.answer(alert_msg, show_alert=True)
    await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))


@router.callback_query(F.data.startswith("cl_w_merc:"))
async def cb_war_hire_mercenaries(callback: types.CallbackQuery):
    _, wid_s, cid_s = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    if int(clan["treasury"]) < 400:
        return await callback.answer("❌ Нужно 400 🪙 в казне клана для найма ЧВК!", show_alert=True)
    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    war = dict(zip([d[0] for d in cursor.description], cursor.fetchone()))
    if int(war["turn_clan_id"]) != cid:
        return await callback.answer("⏳ Сейчас не ваш ход!", show_alert=True)
    enemy_id = int(war["defender_id"]) if int(war["attacker_id"]) == cid else int(war["attacker_id"])
    cursor.execute("UPDATE clans SET treasury = treasury - 400, foreign_army = foreign_army + 15 WHERE id = ?", (cid,))
    _advance_war_turn(war, enemy_id)
    await callback.answer("💵 Нанято +15 оперативников ЧВК! Ход передан.", show_alert=True)
    await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))


@router.callback_query(F.data.startswith("cl_w_scout:"))
async def cb_war_scout(callback: types.CallbackQuery):
    _, wid_s, cid_s = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    if int(clan["treasury"]) < 200:
        return await callback.answer("❌ Нужно 200 🪙 в казне!", show_alert=True)
    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    war = dict(zip([d[0] for d in cursor.description], cursor.fetchone()))
    col = "scouted_attacker" if int(war["attacker_id"]) == cid else "scouted_defender"
    cursor.execute("UPDATE clans SET treasury = treasury - 200 WHERE id = ?", (cid,))
    cursor.execute(f"UPDATE clan_wars SET {col} = 1 WHERE id = ?", (wid,))
    conn.commit()
    await callback.answer("👁 Разведка проведена! Позиции патрулей врага раскрыты.", show_alert=True)
    await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))


@router.callback_query(F.data.startswith("cl_nego_ask:"))
async def cb_war_nego_ask_amount(callback: types.CallbackQuery, state: FSMContext):
    _, wid_s, cid_s, side = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    if not clan or int(clan["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Менять условия может только Глава!", show_alert=True)
    await state.set_state(ClanNegoFSM.waiting_amount)
    await state.update_data(wid=wid, cid=cid, side=side)
    lbl = "📤 <b>Предлагаем (выплатим из нашей казны)</b>" if side == "offer" else "📥 <b>Требуем (получим от врага)</b>"
    await callback.message.answer(
        f"✍️ Введите сумму монет для колонки {lbl} (целое число от <code>0</code> до <code>1000000</code>):",
        parse_mode="HTML"
    )
    await callback.answer()


@router.message(ClanNegoFSM.waiting_amount, F.text)
async def fsm_war_nego_amount(message: types.Message, state: FSMContext):
    raw = (message.text or "").strip().replace(" ", "")
    if not raw.isdigit() or int(raw) > 1_000_000:
        return await message.reply("❌ Введите целое число от <code>0</code> до <code>1000000</code>:", parse_mode="HTML")

    amount = int(raw)
    data = await state.get_data()
    wid, cid, side = int(data["wid"]), int(data["cid"]), data["side"]
    await state.clear()

    cursor.execute("SELECT attacker_id, defender_id, status FROM clan_wars WHERE id = ?", (wid,))
    row = cursor.fetchone()
    if not row or row[2] != "negotiating":
        return await message.reply("❌ Переговоры уже завершены.")

    att_id = int(row[0])
    is_att = (cid == att_id)
    if amount == 0:
        new_raw = 0
    elif side == "offer":
        new_raw = amount if is_att else -amount
    else:
        new_raw = -amount if is_att else amount

    cursor.execute(
        "UPDATE clan_wars SET nego_reparations = ?, mobilized_clan_id = ? WHERE id = ?",
        (new_raw, cid, wid)
    )
    conn.commit()
    await message.reply(
        f"✅ Условия переговоров обновлены ({'Предлагаем' if side == 'offer' else 'Требуем'}: <b>{amount} 🪙</b>).\n"
        f"Откройте <code>/клан</code> → <b>⚔️ Война и Дипломатия</b>.",
        parse_mode="HTML"
    )

@router.callback_query(F.data.startswith("cl_w_surr:"))
async def cb_war_surrender(callback: types.CallbackQuery):
    _, wid_s, cid_s = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    if not clan or int(clan["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Начать мирные переговоры может только Глава!", show_alert=True)
    nego_end = (datetime.now() + timedelta(hours=2)).isoformat()
    cursor.execute(
        "UPDATE clan_wars SET status = 'negotiating', mobilized_clan_id = ?, nego_reparations = 0, nego_deadline = ? WHERE id = ?",
        (cid, nego_end, wid)
    )
    conn.commit()
    await callback.answer("🏳 Переговоры открыты! Настройте колонки «Предлагаем» и «Требуем».", show_alert=True)
    await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))


@router.callback_query(F.data.startswith("cl_nego_adj:"))
async def cb_war_nego_adjust(callback: types.CallbackQuery):
    _, wid_s, cid_s, _ = callback.data.split(":")
    wid, cid = int(wid_s), int(cid_s)
    clan = get_clan_row(cid)
    if not clan or int(clan["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Менять условия переговоров может только Глава!", show_alert=True)
    cursor.execute("UPDATE clan_wars SET nego_reparations = 0, mobilized_clan_id = ? WHERE id = ?", (cid, wid))
    conn.commit()
    await callback.answer("🕊 Условия сброшены в Белый мир (0 / 0)!")
    await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))


@router.callback_query(F.data.startswith("cl_nego_ok:"))
async def cb_war_nego_accept(callback: types.CallbackQuery):
    wid = int(callback.data.split(":")[1])
    cid = get_user_clan_id(callback.from_user.id)
    if not cid:
        return await callback.answer("🔒 Нет доступа!", show_alert=True)

    cursor.execute("SELECT * FROM clan_wars WHERE id = ?", (wid,))
    row = cursor.fetchone()
    if not row:
        return await callback.answer("❌ Война уже завершена!", show_alert=True)
    war = dict(zip([d[0] for d in cursor.description], row))
    if war["status"] != "negotiating":
        return await callback.answer("❌ Переговоры уже закрыты!", show_alert=True)

    proposer_id = int(war.get("mobilized_clan_id") or war["attacker_id"])
    if cid == proposer_id:
        return await callback.answer("⏳ Ждём ответа Главы противника!", show_alert=True)

    signer_clan = get_clan_row(cid)
    if not signer_clan or int(signer_clan["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Подписать мирный договор может только Глава!", show_alert=True)

    att_id, def_id = int(war["attacker_id"]), int(war["defender_id"])
    raw_bal = int(war["nego_reparations"] or 0)

    if raw_bal != 0:
        payer_id = att_id if raw_bal > 0 else def_id
        receiver_id = def_id if raw_bal > 0 else att_id
        rep = abs(raw_bal)
        payer = get_clan_row(payer_id)
        receiver = get_clan_row(receiver_id)

        from_treasury = min(int(payer["treasury"]), rep)
        rem_from_leader = rep - from_treasury
        if rem_from_leader > 0:
            leader_bal, _ = get_user(int(payer["leader_id"]))
            if leader_bal < rem_from_leader:
                return await callback.answer(
                    f"❌ У платящей стороны [{payer['tag']}] не хватает монет для выплаты {rep} 🪙!",
                    show_alert=True
                )
            update_balance(int(payer["leader_id"]), -rem_from_leader)

        if from_treasury > 0:
            cursor.execute("UPDATE clans SET treasury = treasury - ? WHERE id = ?", (from_treasury, payer_id))
        cursor.execute("UPDATE clans SET treasury = treasury + ? WHERE id = ?", (rep, receiver_id))
        res_line = f"Сторона <b>[{payer['tag']}]</b> выплатила <b>[{receiver['tag']}]</b> репарации: <b>{rep} 🪙</b>."
    else:
        res_line = "Стороны заключили <b>Белый мир</b> (прекращение огня без репараций)."

    _finish_war_cleanup(wid, att_id, def_id, "negotiated_peace")
    try:
        await _edit_or_replace(callback,
            f"🕊 <b>Мирный договор подписан! Война завершена.</b>\n{res_line}",
            parse_mode="HTML"
        )
    except Exception:
        pass
    await callback.answer("✅ Мир заключён!")


@router.callback_query(F.data.startswith("cl_nego_no:"))
async def cb_war_nego_decline(callback: types.CallbackQuery):
    wid = int(callback.data.split(":")[1])
    cid = get_user_clan_id(callback.from_user.id)
    deadline = (datetime.now() + timedelta(minutes=30)).isoformat()
    cursor.execute("UPDATE clan_wars SET status = 'active', mobilized_clan_id = NULL, turn_deadline = ? WHERE id = ?", (deadline, wid))
    conn.commit()
    await callback.answer("❌ Переговоры прерваны — война продолжается!", show_alert=True)
    if cid:
        await cb_clan_war_hub(callback.model_copy(update={"data": f"cl_war:{cid}"}))


@router.callback_query(F.data.startswith("cl_rebel:"))
async def cb_clan_rebellion(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    clan = get_clan_row(cid)
    if not clan or int(clan["leader_id"]) != callback.from_user.id or not clan.get("suzerain_id"):
        return await callback.answer("❌ Восстание недоступно!", show_alert=True)
    suz_id = int(clan["suzerain_id"])
    suz = get_clan_row(suz_id)
    now = datetime.now()
    deadline = (now + timedelta(minutes=30)).isoformat()
    def_power = max(100, int(suz["regular_army"]) * 10 + 300)
    cursor.execute(
        """
        INSERT INTO clan_wars (attacker_id, defender_id, is_rebellion, status, turn_clan_id, turn_deadline, turn_number, defender_initial_power, started_at)
        VALUES (?, ?, 1, 'active', ?, ?, 1, ?, ?)
        """,
        (cid, suz_id, cid, deadline, def_power, now.isoformat())
    )
    conn.commit()
    await callback.answer("🔥 Восстание за независимость началось! Нанесите 50% потерь сюзерену.", show_alert=True)


@router.callback_query(F.data.startswith("cl_free_deal:"))
async def cb_clan_freedom_deal(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    clan = get_clan_row(cid)
    if not clan or not clan.get("suzerain_id"):
        return await callback.answer("❌ Вы не вассал!", show_alert=True)
    suz_id = int(clan["suzerain_id"])
    if int(clan["treasury"]) < 2500:
        return await callback.answer("❌ Для выкупа независимости нужно 2 500 🪙 в казне клана!", show_alert=True)
    fee = int(2500 * 0.05)
    cursor.execute("UPDATE clans SET treasury = treasury - 2500, suzerain_id = NULL WHERE id = ?", (cid,))
    cursor.execute("UPDATE clans SET treasury = treasury + ? WHERE id = ?", (2500 - fee, suz_id))
    conn.commit()
    await callback.answer("🕊 Свобода выкуплена! Клан снова независим.", show_alert=True)
async def clans_background_worker(bot: Bot, stop_event):
    """Фоновый цикл кланов: 30-мин таймеры ходов войны, патрули, восстановление уровня жизни и 7-дневная выдача ЗП по KSC."""
    import asyncio
    while not stop_event.is_set():
        try:
            now = datetime.now()
            now_iso = now.isoformat()

            expire_apps_iso = (now - timedelta(hours=48)).isoformat()
            cursor.execute("UPDATE clan_applications SET status = 'expired' WHERE status = 'pending' AND created_at <= ?", (expire_apps_iso,))

            cursor.execute("SELECT * FROM clan_wars WHERE status = 'active' AND turn_deadline <= ?", (now_iso,))
            cols = [d[0] for d in cursor.description]
            for r in cursor.fetchall():
                war = dict(zip(cols, r))
                lazy_cid = int(war["turn_clan_id"])
                next_cid = int(war["defender_id"]) if int(war["attacker_id"]) == lazy_cid else int(war["attacker_id"])
                cursor.execute("UPDATE clans SET living_standard = MAX(10.0, living_standard - 5.0) WHERE id = ?", (lazy_cid,))
                _advance_war_turn(war, next_cid)

            cursor.execute("UPDATE clan_patrols SET status = 'active' WHERE status = 'preparing' AND ready_at <= ?", (now_iso,))
            cursor.execute("DELETE FROM clan_patrols WHERE expires_at <= ?", (now_iso,))
            cursor.execute("SELECT id, clan_id FROM clan_patrols WHERE status = 'active'")
            for pid, p_cid in cursor.fetchall():
                c = get_clan_row(p_cid)
                if c:
                    sz = get_clan_map_size(c)
                    cursor.execute("UPDATE clan_patrols SET x = ?, y = ? WHERE id = ?", (random.randrange(sz), random.randrange(sz), pid))

            cursor.execute("SELECT * FROM clans")
            c_cols = [d[0] for d in cursor.description]
            all_clans = [dict(zip(c_cols, r)) for r in cursor.fetchall()]

            cursor.execute("""
                UPDATE clans SET living_standard = MIN(100.0, living_standard + 1.0)
                WHERE living_standard < 100.0
                AND id NOT IN (
                    SELECT attacker_id FROM clan_wars WHERE status IN ('active', 'negotiating')
                    UNION
                    SELECT defender_id FROM clan_wars WHERE status IN ('active', 'negotiating')
                )
            """)

            for clan in all_clans:
                cid = int(clan["id"])

                # Проверка: если аккаунт Главы удалён в Telegram — передаём власть лидеру по KSC
                if random.random() < 0.05:
                    try:
                        await bot.get_chat(int(clan["leader_id"]))
                    except Exception as e_chat:
                        err_low = str(e_chat).lower()
                        if "deactivated" in err_low or "chat not found" in err_low:
                            cursor.execute("SELECT * FROM clan_members WHERE clan_id = ? AND user_id != ?", (cid, int(clan["leader_id"])))
                            m_cols = [d[0] for d in cursor.description]
                            candidates = [dict(zip(m_cols, mr)) for mr in cursor.fetchall()]
                            if candidates:
                                heir = max(candidates, key=lambda x: calc_member_ksc(x))
                                new_leader_id = int(heir["user_id"])
                                cursor.execute("DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?", (cid, int(clan["leader_id"])))
                                cursor.execute("UPDATE clans SET leader_id = ? WHERE id = ?", (new_leader_id, cid))
                                cursor.execute("UPDATE clan_members SET role = 3, is_commander = 1 WHERE clan_id = ? AND user_id = ?", (cid, new_leader_id))
                                conn.commit()
                                try:
                                    await bot.send_message(
                                        new_leader_id,
                                        f"👑 <b>Чрезвычайный совет клана [{clan['tag']}]!</b>\n"
                                        f"Аккаунт прежнего Главы был удалён из Telegram. Как участник с наивысшим вкладом <b>KSC</b>, вы провозглашены новым Главой!",
                                        parse_mode="HTML"
                                    )
                                except Exception:
                                    pass

                wk_start = datetime.fromisoformat(clan["week_started_at"]) if clan.get("week_started_at") else now
                if (now - wk_start) >= timedelta(days=7):
                    cursor.execute("SELECT * FROM clan_members WHERE clan_id = ?", (cid,))
                    m_cols = [d[0] for d in cursor.description]
                    members = [dict(zip(m_cols, mr)) for mr in cursor.fetchall()]

                    tax_rate = int(clan["tax_rate"] or 30) / 100.0
                    salary_pool = int(int(clan["treasury"]) * (1.0 - tax_rate))
                    if members and salary_pool > 0:
                        cursor.execute("UPDATE clans SET treasury = treasury - ? WHERE id = ?", (salary_pool, cid))
                        ksc_scores = {m["user_id"]: calc_member_ksc(m) for m in members}
                        total_ksc = max(1.0, sum(ksc_scores.values()))
                        base_part = (salary_pool * 0.20) / len(members)
                        var_pool = salary_pool * 0.80
                        type_mult = 1.30 if clan["org_type"] == "corp" else (1.15 if clan["org_type"] == "syndicate" else 1.0)

                        for m in members:
                            muid = int(m["user_id"])
                            share = ksc_scores[muid] / total_ksc
                            gross_pay = int((base_part + var_pool * share) * type_mult)
                            tax_pct = 5
                            tax_amt = int(gross_pay * (tax_pct / 100.0))
                            net_pay = max(0, gross_pay - tax_amt)
                            update_balance(muid, net_pay)
                            try:
                                await bot.send_message(
                                    muid,
                                    f"💵 <b>Еженедельная зарплата клана [{clan['tag']}]!</b>\n"
                                    f"• Ваш индекс <b>KSC</b> за неделю: <code>{ksc_scores[muid]}</code> (доля <b>{share * 100:.1f}%</b>)\n"
                                    f"• Начислено: <b>{gross_pay} 🪙</b> | Налог: <b>{tax_amt} 🪙 ({tax_pct}%)</b>\n"
                                    f"• <b>Итого на баланс: +{net_pay} 🪙</b>\n"
                                    f"🔄 <i>Показатели KSC обнулены — началась новая неделя!</i>",
                                    parse_mode="HTML"
                                )
                            except Exception:
                                pass

                    cursor.execute(
                        "UPDATE clan_members SET ksc_treasury = 0, ksc_stars = 0, ksc_daily = 0, ksc_battles = 0, ksc_bonus = 0 WHERE clan_id = ?",
                        (cid,)
                    )
                    cursor.execute("UPDATE clans SET week_started_at = ? WHERE id = ?", (now_iso, cid))

            conn.commit()
        except Exception as e:
            log_event("Сбой", f"Ошибка фонового воркера кланов: {e}", "ERROR")

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=60.0)
        except asyncio.TimeoutError:
            pass

@router.callback_query(F.data.startswith("cl_ally_menu:"))
async def cb_clan_alliances_menu(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=3)
    if not ok or not clan:
        return await callback.answer("🔒 Только Глава управляет дипломатией!", show_alert=True)

    cursor.execute("SELECT clan_a, clan_b FROM clan_relations WHERE (clan_a = ? OR clan_b = ?) AND rel_type = 'alliance'", (cid, cid))
    allies = {int(b if int(a) == cid else a) for a, b in cursor.fetchall()}

    cursor.execute("SELECT id, name, tag FROM clans WHERE id != ? LIMIT 15", (cid,))
    other_clans = cursor.fetchall()

    btns = [
        [InlineKeyboardButton(text="🔍 Найти клан по тегу или названию", callback_data=f"cl_ally_find:{cid}")],
    ]
    ally_names = []
    for oid, oname, otag in other_clans:
        oid = int(oid)
        if oid in allies:
            ally_names.append(f"• 🤝 <b>[{otag}] {html.escape(oname)}</b>")
            btns.append([InlineKeyboardButton(text=f"💔 Разорвать союз с [{otag}]", callback_data=f"cl_ally_brk:{cid}:{oid}")])
        else:
            btns.append([InlineKeyboardButton(text=f"🤝 Предложить союз [{otag}]", callback_data=f"cl_ally_req:{cid}:{oid}")])

    btns.append([InlineKeyboardButton(text="⬅️ Назад в дипломатию", callback_data=f"cl_war:{cid}")])
    ally_block = "\n".join(ally_names) if ally_names else "<i>Активных союзов пока нет.</i>"
    await _edit_or_replace(
        callback,
        f"🤝 <b>Дипломатические союзы [{clan['tag']}]</b>\n\n<b>Текущие союзники:</b>\n{ally_block}",
        reply_markup=InlineKeyboardMarkup(inline_keyboard=btns),
        parse_mode="HTML"
    )
    await callback.answer()


@router.callback_query(F.data.startswith("cl_ally_find:"))
async def cb_clan_alliance_search_prompt(callback: types.CallbackQuery, state: FSMContext):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=3)
    if not ok or not clan:
        return await callback.answer("🔒 Только Глава управляет дипломатией!", show_alert=True)

    await state.set_state(ClanAllySearchFSM.waiting_query)
    await state.update_data(cid=cid)
    await callback.message.answer(
        "🔍 <b>Поиск клана для заключения союза</b>\n\n"
        "Введите <b>тег</b> (например: <code>KROL</code>) или <b>часть названия</b> клана:\n"
        "<i>Для отмены введите <code>/клан</code>.</i>",
        parse_mode="HTML"
    )
    await callback.answer()


@router.message(ClanAllySearchFSM.waiting_query, F.text)
async def fsm_clan_alliance_search_result(message: types.Message, state: FSMContext):
    query_raw = (message.text or "").strip()
    if len(query_raw) < 2:
        return await message.reply("❌ Введите минимум 2 символа для поиска:")

    data = await state.get_data()
    cid = int(data.get("cid", 0))
    await state.clear()

    clan = get_clan_row(cid)
    if not clan or int(clan["leader_id"]) != message.from_user.id:
        return await message.reply("🔒 Ошибка доступа.")

    cursor.execute("SELECT clan_a, clan_b FROM clan_relations WHERE (clan_a = ? OR clan_b = ?) AND rel_type = 'alliance'", (cid, cid))
    allies = {int(b if int(a) == cid else a) for a, b in cursor.fetchall()}

    like_pat = f"%{query_raw}%"
    cursor.execute(
        "SELECT id, name, tag, xp_lvl, star_levels FROM clans WHERE id != ? AND (LOWER(tag) LIKE LOWER(?) OR LOWER(name) LIKE LOWER(?)) LIMIT 10",
        (cid, like_pat, like_pat)
    )
    found = cursor.fetchall()
    if not found:
        return await message.reply(f"🔎 По запросу <b>«{html.escape(query_raw)}»</b> кланы не найдены.", parse_mode="HTML")

    btns = []
    lines = []
    for fid, fname, ftag, xlvl, slvl in found:
        fid = int(fid)
        lvl = int(xlvl) + int(slvl)
        if fid in allies:
            lines.append(f"• 🤝 <b>[{ftag}] {html.escape(fname)}</b> (ур. {lvl}) — <i>уже союзник</i>")
        else:
            lines.append(f"• 🏰 <b>[{ftag}] {html.escape(fname)}</b> (ур. {lvl})")
            btns.append([InlineKeyboardButton(text=f"🤝 Предложить союз [{ftag}]", callback_data=f"cl_ally_req:{cid}:{fid}")])

    await message.reply(
        f"🔎 <b>Результаты поиска по запросу «{html.escape(query_raw)}»:</b>\n\n" + "\n".join(lines),
        reply_markup=InlineKeyboardMarkup(inline_keyboard=btns) if btns else None,
        parse_mode="HTML"
    )


@router.callback_query(F.data.startswith("cl_ally_req:"))
async def cb_clan_alliance_request(callback: types.CallbackQuery):
    _, cid_s, tid_s = callback.data.split(":")
    cid, tid = int(cid_s), int(tid_s)
    clan = get_clan_row(cid)
    target = get_clan_row(tid)
    if not clan or not target or int(clan["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Недоступно!", show_alert=True)

    kb = InlineKeyboardMarkup(inline_keyboard=[[
        InlineKeyboardButton(text="✅ Принять союз", callback_data=f"cl_ally_acc:{cid}:{tid}"),
        InlineKeyboardButton(text="❌ Отклонить", callback_data=f"cl_ally_dec:{cid}"),
    ]])
    try:
        await callback.bot.send_message(
            int(target["leader_id"]),
            f"🤝 <b>Дипломатическая нота!</b>\nКлан <b>[{clan['tag']}] {html.escape(clan['name'])}</b> предлагает вашему клану заключить <b>Союз</b>!",
            reply_markup=kb,
            parse_mode="HTML"
        )
        await callback.answer(f"📨 Предложение союза отправлено Главе [{target['tag']}]!", show_alert=True)
    except Exception:
        await callback.answer("⚠️ Не удалось отправить сообщение Главе этого клана.", show_alert=True)


@router.callback_query(F.data.startswith("cl_ally_acc:"))
async def cb_clan_alliance_accept(callback: types.CallbackQuery):
    _, cid_s, tid_s = callback.data.split(":")
    c_a, c_b = min(int(cid_s), int(tid_s)), max(int(cid_s), int(tid_s))
    cursor.execute(
        "INSERT OR REPLACE INTO clan_relations (clan_a, clan_b, rel_type, created_at) VALUES (?, ?, 'alliance', ?)",
        (c_a, c_b, datetime.now().isoformat())
    )
    conn.commit()
    await callback.message.edit_text("🤝 <b>Союз между кланами официально заключён!</b>", parse_mode="HTML")
    await callback.answer("✅ Союз заключён!")


@router.callback_query(F.data.startswith("cl_ally_dec:"))
async def cb_clan_alliance_decline(callback: types.CallbackQuery):
    await callback.message.edit_text("❌ Предложение о союзе отклонено.")
    await callback.answer()


@router.callback_query(F.data.startswith("cl_ally_brk:"))
async def cb_clan_alliance_break(callback: types.CallbackQuery):
    _, cid_s, tid_s = callback.data.split(":")
    c_a, c_b = min(int(cid_s), int(tid_s)), max(int(cid_s), int(tid_s))
    cursor.execute("DELETE FROM clan_relations WHERE clan_a = ? AND clan_b = ?", (c_a, c_b))
    conn.commit()
    await callback.answer("💔 Союз разорван!", show_alert=True)
    await cb_clan_alliances_menu(callback.model_copy(update={"data": f"cl_ally_menu:{cid_s}"}))


@router.callback_query(F.data.startswith("cl_lend_menu:"))
async def cb_clan_lendlease_menu(callback: types.CallbackQuery):
    cid = int(callback.data.split(":")[1])
    ok, clan = _verify_clan_actor(callback, cid, min_role=3)
    if not ok or not clan:
        return await callback.answer("🔒 Только Глава управляет ленд-лизом!", show_alert=True)

    cursor.execute("SELECT clan_a, clan_b FROM clan_relations WHERE (clan_a = ? OR clan_b = ?) AND rel_type = 'alliance'", (cid, cid))
    ally_ids = [int(b if int(a) == cid else a) for a, b in cursor.fetchall()]

    btns = []
    for tid in ally_ids:
        t_clan = get_clan_row(tid)
        if not t_clan:
            continue
        ttag = t_clan["tag"]
        btns.append([
            InlineKeyboardButton(text=f"💰 Монеты → [{ttag}]", callback_data=f"cl_lend_ask:{cid}:{tid}:coins"),
            InlineKeyboardButton(text=f"🪖 Бойцы → [{ttag}]", callback_data=f"cl_lend_ask:{cid}:{tid}:troops"),
        ])

    btns.append([InlineKeyboardButton(text="⬅️ Назад в дипломатию", callback_data=f"cl_war:{cid}")])
    if not ally_ids:
        body = (
            f"📦 <b>Ленд-лиз клана [{clan['tag']}]</b>\n\n"
            f"⚠️ <i>Поставлять монеты и войска по ленд-лизу можно <b>только кланам-союзникам</b>!</i>\n"
            f"Сначала заключите союз в разделе <b>«🤝 Союзы кланов»</b>."
        )
    else:
        body = (
            f"📦 <b>Ленд-лиз союзникам клана [{clan['tag']}]</b>\n"
            f"• 💰 В казне: <b>{clan['treasury']} 🪙</b> | 🪖 Родная армия: <b>{clan['regular_army']}</b>\n\n"
            f"Выберите союзника и тип помощи (можно указать любое количество):\n"
            f"• <b>Денежный транш:</b> комиссия государства 5%.\n"
            f"• <b>Экспедиционный корпус:</b> бойцы переходят в иностранный легион союзника."
        )
    await _edit_or_replace(callback, body, reply_markup=InlineKeyboardMarkup(inline_keyboard=btns), parse_mode="HTML")
    await callback.answer()


@router.callback_query(F.data.startswith("cl_lend_ask:"))
async def cb_clan_lendlease_ask(callback: types.CallbackQuery, state: FSMContext):
    _, cid_s, tid_s, kind = callback.data.split(":")
    cid, tid = int(cid_s), int(tid_s)
    clan = get_clan_row(cid)
    target = get_clan_row(tid)
    if not clan or not target or int(clan["leader_id"]) != callback.from_user.id:
        return await callback.answer("🔒 Только Глава может отправлять ленд-лиз!", show_alert=True)

    c_a, c_b = min(cid, tid), max(cid, tid)
    cursor.execute("SELECT 1 FROM clan_relations WHERE clan_a = ? AND clan_b = ? AND rel_type = 'alliance'", (c_a, c_b))
    if not cursor.fetchone():
        return await callback.answer("🤝 Ленд-лиз доступен только для кланов-союзников!", show_alert=True)

    await state.set_state(ClanLendFSM.waiting_amount)
    await state.update_data(cid=cid, tid=tid, kind=kind)
    if kind == "coins":
        prompt = f"💰 Введите сумму монет из казны (доступно <b>{clan['treasury']} 🪙</b>, комиссия 5%) для отправки союзнику <b>[{target['tag']}]</b>:"
    else:
        prompt = f"🪖 Введите количество бойцов регулярной армии (доступно <b>{clan['regular_army']}</b>) для отправки союзнику <b>[{target['tag']}]</b>:"
    await callback.message.answer(prompt, parse_mode="HTML")
    await callback.answer()


@router.message(ClanLendFSM.waiting_amount, F.text)
async def fsm_clan_lendlease_exec(message: types.Message, state: FSMContext):
    raw = (message.text or "").strip().replace(" ", "")
    if not raw.isdigit() or int(raw) <= 0:
        return await message.reply("❌ Введите положительное целое число (или введите <code>/клан</code> для отмены):", parse_mode="HTML")

    amount = int(raw)
    data = await state.get_data()
    cid, tid, kind = int(data["cid"]), int(data["tid"]), data["kind"]
    await state.clear()

    clan = get_clan_row(cid)
    target = get_clan_row(tid)
    if not clan or not target or int(clan["leader_id"]) != message.from_user.id:
        return await message.reply("🔒 Ошибка прав доступа.")

    c_a, c_b = min(cid, tid), max(cid, tid)
    cursor.execute("SELECT 1 FROM clan_relations WHERE clan_a = ? AND clan_b = ? AND rel_type = 'alliance'", (c_a, c_b))
    if not cursor.fetchone():
        return await message.reply("❌ Клан больше не является вашим союзником.")

    if kind == "coins":
        if amount < 20:
            return await message.reply("❌ Минимальный транш по ленд-лизу — <b>20 🪙</b>.", parse_mode="HTML")
        if int(clan["treasury"]) < amount:
            return await message.reply(f"❌ В казне недостаточно монет (доступно <b>{clan['treasury']} 🪙</b>).", parse_mode="HTML")
        net_coins = max(1, int(amount * 0.95))
        cursor.execute("UPDATE clans SET treasury = treasury - ? WHERE id = ?", (amount, cid))
        cursor.execute("UPDATE clans SET treasury = treasury + ? WHERE id = ?", (net_coins, tid))
        conn.commit()
        msg_ok = f"💰 Союзнику <b>[{target['tag']}]</b> отправлено <b>{amount} 🪙</b> (зачислено <b>{net_coins} 🪙</b> с учётом 5% комиссии государства)!"
        dm_txt = f"📦 <b>Ленд-лиз от союзника!</b> Клан <b>[{clan['tag']}]</b> перевёл в вашу казну <b>+{net_coins} 🪙</b>!"
    else:
        if int(clan["regular_army"]) < amount:
            return await message.reply(f"❌ Недостаточно бойцов регулярной армии (доступно <b>{clan['regular_army']}</b>).", parse_mode="HTML")
        cursor.execute("UPDATE clans SET regular_army = regular_army - ? WHERE id = ?", (amount, cid))
        cursor.execute("UPDATE clans SET foreign_army = foreign_army + ? WHERE id = ?", (amount, tid))
        conn.commit()
        msg_ok = f"🪖 Союзнику <b>[{target['tag']}]</b> отправлено <b>+{amount} бойцов</b> в иностранный легион!"
        dm_txt = f"📦 <b>Ленд-лиз от союзника!</b> Клан <b>[{clan['tag']}]</b> прислал вам <b>+{amount} бойцов</b>!"

    try:
        await message.bot.send_message(int(target["leader_id"]), dm_txt, parse_mode="HTML")
    except Exception:
        pass
    await message.reply(msg_ok, parse_mode="HTML")
