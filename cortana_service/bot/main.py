from __future__ import annotations

import asyncio
import logging
import os
import tempfile
from datetime import date, datetime
from pathlib import Path

from aiogram import Bot, Dispatcher, F, Router
from aiogram.client.session.aiohttp import AiohttpSession
from aiogram.exceptions import TelegramBadRequest, TelegramNetworkError
from aiogram.filters import Command, CommandStart
from aiogram.types import BufferedInputFile, CallbackQuery, Message

logger = logging.getLogger(__name__)


def _load_env_file() -> None:
    """Load cortana_service/.env into process env (non-destructive)."""
    env_path = Path(__file__).resolve().parents[1] / ".env"
    if not env_path.is_file():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


# MUST load env before CortanaDialog()/SputnikApiClient reads SPUTNIK_API_URL
_load_env_file()

from cortana_service.bot.keyboards import (
    main_menu_keyboard,
    match_menu_action,
    proposal_keyboard,
)
from cortana_service.bot.routing import should_edit_pending
from cortana_service.bot.schedule_checklist import load_schedule, render_schedule, set_completion
from cortana_service.services.day_plan import requested_plan_day, wants_next_step
from cortana_service.services.human_voice import MSK, speak_as_friend
from cortana_service.services.brief import build_prompt_card
from cortana_service.services.brief_scheduler import brief_scheduler_loop
from cortana_service.services.cortana_dialog import CortanaDialog
from cortana_service.bot.transport import split_message
from cortana_service.services.tactical_log import journal_command, telegram_reply
from cortana_service.services.tts import synthesize_voice
from cortana_service.services.stt import SttError, transcribe_voice_file
from cortana_service.services.user_settings import (
    get_briefs_enabled,
    get_gcal_calendar_id,
    mask_calendar_id,
    parse_calendar_id,
    set_briefs_enabled,
    set_gcal_calendar_id,
)

router = Router()
dialog = CortanaDialog()
_schedule_owner_chat = os.environ.get("TELEGRAM_BRIEF_CHAT_ID", "").strip()


async def safe_answer(message: Message, text: str, **kwargs: object) -> None:
    """Send even if Telegram is slow. Never leave the chat silent."""
    parts = split_message(speak_as_friend(text, ""))
    last = len(parts) - 1
    for idx, part in enumerate(parts):
        payload = dict(kwargs) if idx == last else {}
        sent = False
        for attempt in range(3):
            try:
                await message.answer(part, **payload)
                sent = True
                break
            except TelegramNetworkError:
                logger.warning("telegram send timeout, retry %s", attempt + 1)
                await asyncio.sleep(1.2 * (attempt + 1))
            except Exception:
                logger.exception("telegram send failed")
                if "parse_mode" in payload:
                    payload.pop("parse_mode", None)
                    continue
                break
        if not sent:
            try:
                await message.answer("Сеть до Telegram моргнула. Напиши ещё раз — я на связи.")
            except Exception:
                logger.exception("telegram fallback send failed")


def _allowed(user_id: int) -> bool:
    raw = os.environ.get("TELEGRAM_ALLOWED_USER_IDS", "").strip()
    if not raw:
        return True
    allowed = {int(x.strip()) for x in raw.split(",") if x.strip().isdigit()}
    return user_id in allowed


def _menu() -> object:
    return main_menu_keyboard(get_briefs_enabled())


@router.message(CommandStart())
async def cmd_start(message: Message) -> None:
    if not _allowed(message.from_user.id):
        await message.answer("Доступ ограничен.")
        return
    _persist_chat_id(message.chat.id)
    cal = get_gcal_calendar_id()
    cal_hint = (
        f"Календарь Cortana: {mask_calendar_id(cal)}"
        if cal
        else "Календарь ещё не выбран — кнопка «📆 Календарь»."
    )
    briefs_on = get_briefs_enabled()
    await message.answer(
        "Привет! Я Кортана. Помогу разобраться с планом на день.\n\n"
        "Кнопки внизу:\n"
        "Журнал сферы: «Запиши в журнал сферы Финансы: моя идея» или «Покажи журнал сферы Финансы».\n\n"
        "• Бриф — задачи из Спутника на день\n"
        "• Расписание — твой чек-лист на сегодня\n"
        "• Сформировать расписание — сложить week/day задачи в GCal (с твоими ограничениями)\n"
        "• Промт — как я с тобой говорю\n"
        "• Портрет — твой психпортрет (загрузить / посмотреть)\n"
        "• Календарь — вставить ссылку/ID тестового календаря\n"
        "• Брифы пауза/вкл — авто-брифы утром и вечером\n\n"
        f"{cal_hint}\n"
        f"Авто-брифы: {'включены' if briefs_on else 'на паузе'} "
        "(ручной /brief всегда работает).\n\n"
        "Можешь просто написать, как себя чувствуешь, или "
        "`загрузи портрет: …текст…`.\n"
        "Календарь трогаю только после ✅.\n\n"
        f"chat_id для брифов: {message.chat.id}",
        reply_markup=_menu(),
    )


def _persist_chat_id(chat_id: int | str) -> None:
    """Save chat id for BRIEF_CRON and ops."""
    cid = str(chat_id)
    if not _schedule_owner_chat or cid != _schedule_owner_chat:
        return
    os.environ["TELEGRAM_BRIEF_CHAT_ID"] = cid
    data_dir = Path(__file__).resolve().parents[1] / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    (data_dir / "last_chat_id.txt").write_text(cid + "\n", encoding="utf-8")
    env_path = Path(__file__).resolve().parents[1] / ".env"
    if not env_path.is_file():
        return
    lines = env_path.read_text(encoding="utf-8").splitlines()
    out: list[str] = []
    seen = False
    for line in lines:
        if line.startswith("TELEGRAM_BRIEF_CHAT_ID=") or line.startswith("# TELEGRAM_BRIEF_CHAT_ID="):
            out.append(f"TELEGRAM_BRIEF_CHAT_ID={cid}")
            seen = True
        else:
            out.append(line)
    if not seen:
        out.append(f"TELEGRAM_BRIEF_CHAT_ID={cid}")
    env_path.write_text("\n".join(out) + "\n", encoding="utf-8")
    logger.info("Persisted TELEGRAM_BRIEF_CHAT_ID=%s", cid)


def _can_open_schedule(message: Message, user_id: int) -> bool:
    return (
        message.chat.type == "private" and str(message.chat.id) == _schedule_owner_chat
        and message.chat.id == user_id and _allowed(user_id)
    )


async def _send_menu_payload(message: Message, action: str) -> None:
    try:
        if action in ("brief", "schedule"):
            if not message.from_user or not _can_open_schedule(message, message.from_user.id):
                await message.answer("Этот календарь доступен в личном чате владельца.")
                return
            plan = await asyncio.to_thread(load_schedule, dialog.api)
            text, keyboard = render_schedule(plan, brief=action == "brief")
            await message.answer(text, reply_markup=keyboard)
        else:
            await safe_answer(message, build_prompt_card(), reply_markup=_menu())
    except Exception as exc:
        logger.warning("Schedule or menu request failed (%s)", type(exc).__name__)
        await safe_answer(message, "Не смогла открыть список. Попробуй ещё раз через минуту.", reply_markup=_menu())


@router.callback_query(F.data.startswith("day-check:"))
async def on_schedule_check(callback: CallbackQuery) -> None:
    message = callback.message
    if not isinstance(message, Message) or not _can_open_schedule(message, callback.from_user.id):
        await callback.answer("Этот список доступен только владельцу.", show_alert=True)
        return
    try:
        _, stamp, kind, raw_page, action, key = (callback.data or "").split(":")
        day, page = date.fromisoformat(stamp), int(raw_page)
        if kind not in ("0", "1") or action not in ("page", "done", "undo", "task", "untask"):
            raise ValueError("Открой свежий список через /schedule.")
        if day != datetime.now(MSK).date():
            raise ValueError("Этот список уже за прошлый день. Открой /schedule.")
        if action != "page":
            await asyncio.to_thread(set_completion, dialog.api, key, day, action in ("done", "task"), task=action in ("task", "untask"))
        plan = await asyncio.to_thread(load_schedule, dialog.api)
    except ValueError as exc:
        await callback.answer(str(exc) if str(exc).startswith(("Этот", "Открой", "Этого", "Не смогла", "«Спутник»")) else "Открой свежий список через /schedule.", show_alert=True)
        return
    except Exception as exc:
        logger.warning("Calendar status update failed (%s)", type(exc).__name__)
        await callback.answer("Не получилось сохранить отметку. Попробуй ещё раз.", show_alert=True)
        return
    await callback.answer("Готово, отметила в «Спутнике»." if action in ("done", "task") else "Сняла отметку." if action in ("undo", "untask") else None)
    if plan.unavailable or plan.day != day:
        return
    text, markup = render_schedule(plan, page, brief=kind == "1")
    try:
        await message.edit_text(text, reply_markup=markup)
    except TelegramBadRequest as exc:
        if "message is not modified" not in str(exc).lower():
            logger.warning("Calendar card could not be refreshed")


async def _handle_form_schedule_button(message: Message) -> None:
    """C-117: ask for constraints, then build HITL from Sputnik week/day tasks."""
    text = dialog.begin_form_schedule(message.chat.id)
    await safe_answer(message, text, reply_markup=_menu())


async def _handle_calendar_button(message: Message) -> None:
    dialog.sessions.clear_schedule_constraints(message.chat.id)
    dialog.sessions.clear_schedule_review(message.chat.id)
    dialog.sessions.begin_calendar_link(message.chat.id)
    current = get_gcal_calendar_id()
    cur = f"Сейчас: `{mask_calendar_id(current)}`.\n" if current else ""
    await safe_answer(
        message,
        f"{cur}"
        "Пришли ссылку на Google Calendar или сам calendar id "
        "(например `xxx@group.calendar.google.com`).\n"
        "Дальше create/list пойдут в этот календарь — не в основной без выбора.",
        reply_markup=_menu(),
        parse_mode="Markdown",
    )


async def _handle_calendar_paste(message: Message, text: str) -> bool:
    """If awaiting calendar link — parse, save, confirm. Returns True if handled."""
    if not dialog.sessions.is_awaiting_calendar_link(message.chat.id):
        return False
    dialog.sessions.clear_calendar_link(message.chat.id)
    cid = parse_calendar_id(text)
    if not cid:
        await safe_answer(
            message,
            "Не разобрала id. Пришли ссылку вида calendar.google.com/…?src=… "
            "или сам id (`…@group.calendar.google.com`). "
            "Нажми «📆 Календарь» ещё раз.",
            reply_markup=_menu(),
        )
        return True
    set_gcal_calendar_id(cid)
    await safe_answer(
        message,
        f"Готово — календарь Cortana: `{mask_calendar_id(cid)}`.\n"
        "Следующие операции GCal и расписание пойдут туда (после твоей ✅).",
        reply_markup=_menu(),
        parse_mode="Markdown",
    )
    return True


async def _handle_briefs_toggle(message: Message) -> None:
    currently = get_briefs_enabled()
    set_briefs_enabled(not currently)
    now_on = get_briefs_enabled()
    if now_on:
        text = (
            "▶️ Авто-брифы снова включены (утро/вечер по расписанию).\n"
            "Ручной /brief и кнопка «📋 Бриф» работали и на паузе — они всегда доступны."
        )
    else:
        text = (
            "⏸ Авто-брифы на паузе — утренние/вечерние сообщения не уйдут.\n"
            "Ручной /brief и кнопка «📋 Бриф» по-прежнему работают, когда захочешь."
        )
    await safe_answer(message, text, reply_markup=_menu())


def _should_edit_pending(chat_id: int | str, text: str) -> bool:
    pending = dialog.sessions.get_pending_by_chat(chat_id)
    return should_edit_pending(pending, text)


async def _speak_reply(message: Message, reply: str, speak: bool) -> None:
    if speak and os.getenv("CORTANA_TTS_ENABLED", "").lower() in {"1", "true", "yes"}:
        try:
            voice = await synthesize_voice(reply)
            await message.answer_voice(BufferedInputFile(voice, filename="cortana.ogg"))
        except Exception as exc:
            logger.warning("Cortana voice reply failed (%s)", type(exc).__name__)


async def _dispatch_dialog_text(message: Message, text: str, *, speak: bool = False) -> None:
    """Shared text+voice path: correction vs normal handle_text (C-112)."""
    journal = journal_command(text)
    if journal:
        if not message.from_user or not _can_open_schedule(message, message.from_user.id):
            await message.answer("Журнал доступен в личном чате владельца.")
            return
        try:
            reply = await asyncio.to_thread(telegram_reply, dialog.api, journal,
                                            f"tg-{message.chat.id}-{message.message_id}", now=message.date)
        except ValueError as error:
            reply = str(error)
        except Exception:
            logger.warning("Tactical log request failed", exc_info=False)
            reply = "Связь со Спутником прервалась. Перечитай журнал, чтобы проверить запись."
        await safe_answer(message, reply, reply_markup=_menu())
        await _speak_reply(message, reply, speak)
        return
    today = datetime.now(MSK).date()
    if requested_plan_day(text, today) == today:
        await _send_menu_payload(message, "schedule")
        return
    user_id = f"tg-{message.from_user.id}"
    chat_id = message.chat.id
    try:
        await message.bot.send_chat_action(message.chat.id, "typing")
    except Exception:
        pass

    try:
        read_only = wants_next_step(text) or requested_plan_day(text, datetime.now(MSK).date()) is not None
        if not read_only and _should_edit_pending(chat_id, text):
            result = await asyncio.to_thread(dialog.handle_text_edit, chat_id, user_id, text)
        else:
            result = await asyncio.to_thread(dialog.handle_text, chat_id, user_id, text)
    except Exception:
        logger.exception("handle_text failed")
        await safe_answer(
            message,
            "Я рядом, но на этом ходе споткнулась. Напиши ещё раз той же фразой — разберём.",
            reply_markup=_menu(),
        )
        return

    menu = _menu()
    reply = speak_as_friend(result.get("text") or "", text)
    if result.get("type") == "proposal":
        await safe_answer(
            message,
            reply,
            parse_mode="Markdown",
            reply_markup=proposal_keyboard(result["proposal_id"]),
        )
        await safe_answer(message, "Меню на месте ↓", reply_markup=menu)
    else:
        await safe_answer(message, reply, reply_markup=menu)

    await _speak_reply(message, reply, speak)


@router.message(Command("brief"))
async def cmd_brief(message: Message) -> None:
    if not _allowed(message.from_user.id):
        return
    await _send_menu_payload(message, "brief")


@router.message(Command("schedule"))
async def cmd_schedule(message: Message) -> None:
    if not _allowed(message.from_user.id):
        return
    await _send_menu_payload(message, "schedule")


@router.message(Command("prompt"))
async def cmd_prompt(message: Message) -> None:
    if not _allowed(message.from_user.id):
        return
    await _send_menu_payload(message, "prompt")


@router.message(Command("portrait"))
@router.message(Command("портрет"))
async def cmd_portrait(message: Message) -> None:
    if not _allowed(message.from_user.id):
        return
    await _handle_portrait_button(message)


async def _handle_portrait_button(message: Message) -> None:
    from cortana_service.services.psych_portrait import format_portrait_card

    dialog.sessions.clear_schedule_constraints(message.chat.id)
    dialog.sessions.clear_schedule_review(message.chat.id)
    dialog.sessions.begin_psych_portrait(message.chat.id)
    card = format_portrait_card()
    await safe_answer(
        message,
        f"{card}\n\n"
        "Чтобы обновить — пришли следующим сообщением весь текст портрета "
        "(или одной строкой: `загрузи портрет: …`).\n"
        "Отмена: напиши «отмена».",
        reply_markup=_menu(),
    )


async def _handle_portrait_text(message: Message, text: str) -> bool:
    """Portrait upload session or inline load. Returns True if consumed."""
    from cortana_service.services.psych_portrait import (
        extract_portrait_payload,
        format_portrait_card,
        save_portrait,
        wants_begin_portrait_upload,
        wants_show_portrait,
    )

    chat_id = message.chat.id
    low = (text or "").strip().lower()

    if dialog.sessions.is_awaiting_psych_portrait(chat_id):
        if low in ("отмена", "cancel", "/cancel"):
            dialog.sessions.clear_psych_portrait(chat_id)
            await safe_answer(message, "Ок, портрет не трогала.", reply_markup=_menu())
            return True
        # Ignore menu buttons while awaiting (re-show help)
        if match_menu_action(text) is not None:
            return False
        body = extract_portrait_payload(text)
        if body is None:
            body = (text or "").strip()
        if len(body) < 8:
            await safe_answer(
                message,
                "Слишком коротко — пришли развёрнутый портрет или «отмена».",
                reply_markup=_menu(),
            )
            return True
        save_portrait(body)
        dialog.sessions.clear_psych_portrait(chat_id)
        await safe_answer(
            message,
            "Сохранила. Буду учитывать это, когда говорим про ощущения, цели и день.\n\n"
            + format_portrait_card(),
            reply_markup=_menu(),
        )
        return True

    inline = extract_portrait_payload(text)
    if inline is not None:
        if len(inline) < 8:
            dialog.sessions.begin_psych_portrait(chat_id)
            await safe_answer(
                message,
                "Жду текст портрета следующим сообщением (или допиши после двоеточия).",
                reply_markup=_menu(),
            )
            return True
        save_portrait(inline)
        await safe_answer(
            message,
            "Портрет обновлён. Держу в уме.\n\n" + format_portrait_card(),
            reply_markup=_menu(),
        )
        return True

    if wants_begin_portrait_upload(text):
        dialog.sessions.begin_psych_portrait(chat_id)
        await safe_answer(
            message,
            "Пришли текст психпортрета следующим сообщением. Отмена — «отмена».",
            reply_markup=_menu(),
        )
        return True

    if wants_show_portrait(text):
        await safe_answer(message, format_portrait_card(), reply_markup=_menu())
        return True

    return False


@router.message(F.text)
async def on_text(message: Message) -> None:
    if not _allowed(message.from_user.id):
        return
    _persist_chat_id(message.chat.id)
    text = message.text or ""

    if journal_command(text):
        await _dispatch_dialog_text(message, text)
        return

    if await _handle_calendar_paste(message, text):
        return

    if await _handle_portrait_text(message, text):
        return

    action = match_menu_action(text)
    if action == "form_schedule":
        await _handle_form_schedule_button(message)
        return
    if action == "calendar":
        await _handle_calendar_button(message)
        return
    if action == "briefs_toggle":
        await _handle_briefs_toggle(message)
        return
    if action == "portrait":
        await _handle_portrait_button(message)
        return
    if action in ("brief", "schedule", "prompt"):
        dialog.sessions.clear_schedule_constraints(message.chat.id)
        dialog.sessions.clear_schedule_review(message.chat.id)
        dialog.sessions.clear_psych_portrait(message.chat.id)
        await _send_menu_payload(message, action)
        return

    await _dispatch_dialog_text(message, text)


@router.callback_query(F.data.startswith("approve:"))
async def on_approve(callback: CallbackQuery) -> None:
    if not callback.from_user or not _allowed(callback.from_user.id):
        await callback.answer("Нет доступа")
        return
    proposal_id = (callback.data or "").split(":", 1)[1]
    text = await asyncio.to_thread(
        dialog.handle_approval, callback.message.chat.id, proposal_id, True
    )
    await callback.answer("Применяю…")
    await callback.message.edit_reply_markup(reply_markup=None)
    await callback.message.answer(text, reply_markup=_menu())


@router.callback_query(F.data.startswith("reject:"))
async def on_reject(callback: CallbackQuery) -> None:
    if not callback.from_user or not _allowed(callback.from_user.id):
        await callback.answer("Нет доступа")
        return
    proposal_id = (callback.data or "").split(":", 1)[1]
    text = await asyncio.to_thread(
        dialog.handle_approval, callback.message.chat.id, proposal_id, False
    )
    await callback.answer("Отменено")
    await callback.message.edit_reply_markup(reply_markup=None)
    await callback.message.answer(text, reply_markup=_menu())


@router.callback_query(F.data.startswith("correct:"))
async def on_correct(callback: CallbackQuery) -> None:
    if not callback.from_user or not _allowed(callback.from_user.id):
        await callback.answer("Нет доступа")
        return
    proposal_id = (callback.data or "").split(":", 1)[1]
    text = dialog.begin_correction(callback.message.chat.id, proposal_id)
    await callback.answer("Жду правку")
    await callback.message.answer(text, reply_markup=_menu())


@router.message(F.voice)
async def on_voice(message: Message, bot: Bot) -> None:
    if not _allowed(message.from_user.id):
        return
    try:
        await message.answer("Слушаю…")
        file = await bot.get_file(message.voice.file_id)
        if not file.file_path:
            raise SttError("Telegram did not return a file path.")
        with tempfile.TemporaryDirectory(prefix="cortana-voice-") as folder:
            local_path = Path(folder) / "voice.ogg"
            await bot.download_file(file.file_path, destination=local_path, timeout=30)
            text = await asyncio.to_thread(transcribe_voice_file, local_path)
    except Exception as exc:
        logger.warning("Voice processing failed (%s)", type(exc).__name__)
        await message.answer("Не смогла разобрать голосовое. Можешь повторить или написать мне?", reply_markup=_menu())
        return

    await _dispatch_dialog_text(message, text, speak=True)


async def run_bot() -> None:
    token = os.environ.get("TELEGRAM_BOT_TOKEN")
    if not token:
        raise RuntimeError("TELEGRAM_BOT_TOKEN не задан")

    session = AiohttpSession(
        timeout=30, limit=1, proxy=os.environ.get("TELEGRAM_PROXY_URL") or None
    )
    from cortana_service.bot.transport import SerialTelegramRequests
    session.middleware.register(SerialTelegramRequests())
    bot = Bot(token=token, session=session)
    dp = Dispatcher()
    dp.include_router(router)
    logger.info("Cortana Telegram bot starting…")

    brief_chat = os.environ.get("TELEGRAM_BRIEF_CHAT_ID", "").strip()
    if brief_chat.isdecimal() and int(brief_chat) > 0:
        asyncio.create_task(brief_scheduler_loop(bot, brief_chat))
    else:
        logger.info("TELEGRAM_BRIEF_CHAT_ID not set — scheduled briefs off")

    # Share the working keep-alive connection with replies. Short polls prevent
    # outgoing messages waiting behind a long-held getUpdates request.
    await dp.start_polling(bot, polling_timeout=5)


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    _load_env_file()
    asyncio.run(run_bot())


if __name__ == "__main__":
    main()
