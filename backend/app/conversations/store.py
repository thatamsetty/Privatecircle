from sqlalchemy import func, or_, select
from sqlalchemy.dialects.postgresql import insert as postgresql_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from ..clock import iso_utc, utc_now
from .models import ChatClearState, Message
from .schemas import encrypted_message


def participants(user_id, peer_id):
    return or_(
        (Message.sender_id == user_id) & (Message.receiver_id == peer_id),
        (Message.sender_id == peer_id) & (Message.receiver_id == user_id),
    )


def visible_messages(db, user_id, peer_id):
    clear = db.get(ChatClearState, (user_id, peer_id))
    return select(Message).where(participants(user_id, peer_id), Message.id > (clear.through_message_id if clear else 0))


def record_message(db, sender_id, data):
    insert = postgresql_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    client_id = str(data.client_id) if data.client_id else None
    statement = insert(Message).values(
        sender_id=sender_id, receiver_id=data.to_user_id, client_id=client_id,
        ciphertext=data.ciphertext, iv=data.iv,
    ).on_conflict_do_nothing(index_elements=[Message.sender_id, Message.client_id]).returning(Message)
    message = db.execute(statement).scalar_one_or_none()
    fresh = message is not None
    if not fresh:
        message = db.scalar(select(Message).where(Message.sender_id == sender_id, Message.client_id == client_id))
        if (message.receiver_id, message.ciphertext, message.iv) != (data.to_user_id, data.ciphertext, data.iv):
            raise ValueError("Client message ID already identifies a different message")
    db.commit()
    clear = db.get(ChatClearState, (sender_id, data.to_user_id))
    hidden = bool(clear and message.id <= clear.through_message_id)
    return encrypted_message(message), fresh, hidden


def set_clear_state(db, user_id, peer_id):
    insert = postgresql_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    now = utc_now()
    cutoff = select(func.coalesce(func.max(Message.id), 0)).where(participants(user_id, peer_id)).scalar_subquery()
    statement = insert(ChatClearState).values(
        user_id=user_id, peer_id=peer_id, cleared_at=now, through_message_id=cutoff,
    )
    row = db.execute(statement.on_conflict_do_update(
        index_elements=[ChatClearState.user_id, ChatClearState.peer_id],
        set_={"cleared_at": now, "through_message_id": cutoff},
    ).returning(ChatClearState.through_message_id)).scalar_one()
    db.commit()
    return {"cleared_at": iso_utc(now), "through_message_id": row}
