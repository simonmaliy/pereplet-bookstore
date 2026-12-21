"""Хеширование паролей (библиотека bcrypt) и выдача токенов сессии."""
import secrets
from hashlib import sha256

import bcrypt


def hash_password(password: str) -> str:
    # bcrypt сам генерирует соль и хранит её внутри результата
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    encoded = password.encode("utf-8")
    return len(encoded) <= 72 and bcrypt.checkpw(encoded, password_hash.encode("ascii"))


def session_digest(token: str) -> str:
    return sha256(token.encode("utf-8")).hexdigest()


def new_session_token() -> str:
    return secrets.token_urlsafe(32)
