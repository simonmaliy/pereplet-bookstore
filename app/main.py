"""Серверное приложение книжного магазина «Переплёт»."""
from contextlib import asynccontextmanager
from typing import Annotated
import os
import re
import sqlite3

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StringConstraints, field_validator

from . import config, db
from .security import hash_password, new_session_token, verify_password
from .seed import seed


@asynccontextmanager
async def lifespan(app: FastAPI):
    seed()  # создаёт таблицы и наполняет каталог при первом запуске
    yield


app = FastAPI(
    lifespan=lifespan,
    title="Переплёт — API книжного магазина",
    description="Каталог книг, учётные записи, список «Прочитать позже» и заказы.",
    version="1.0.0",
)

SESSION_COOKIE = "pereplet_session"
TrimmedName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=60)]
Address = Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=250)]


def validate_new_password(value: str) -> str:
    if not value.strip() or len(value.encode("utf-8")) > 72:
        raise ValueError("Пароль должен содержать непробельные символы и занимать не более 72 байт")
    return value


@app.middleware("http")
async def protect_api(request: Request, call_next):
    if not request.url.path.startswith("/api/"):
        return await call_next(request)
    origin = request.headers.get("origin")
    if (request.method not in {"GET", "HEAD", "OPTIONS"} and origin
            and origin != f"{request.url.scheme}://{request.url.netloc}"):
        response = JSONResponse(status_code=403, content={"detail": "Недопустимый источник запроса"})
    else:
        response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[A-Za-z]{2,}$"


# ---------- Модели запросов ----------

class RegisterRequest(BaseModel):
    email: str = Field(pattern=EMAIL_PATTERN, max_length=120)
    name: TrimmedName
    password: str = Field(min_length=8, max_length=72)
    _validate_password = field_validator("password")(validate_new_password)


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=72)
    new_password: str = Field(min_length=8, max_length=72)
    _validate_password = field_validator("new_password")(validate_new_password)


class LoginRequest(BaseModel):
    email: str = Field(max_length=120)
    password: str = Field(max_length=72)


class ReadingListRequest(BaseModel):
    book_id: int = Field(gt=0)


class OrderItem(BaseModel):
    book_id: int = Field(gt=0)
    quantity: int = Field(gt=0, le=db.MAX_BOOK_QUANTITY)


class OrderRequest(BaseModel):
    items: list[OrderItem] = Field(min_length=1, max_length=50)
    address: Address
    phone: Annotated[str, StringConstraints(strip_whitespace=True, max_length=32)]

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str) -> str:
        if not re.fullmatch(r"\+?[0-9 ()-]+", value) or not 10 <= sum(c.isdigit() for c in value) <= 15:
            raise ValueError("Введите телефон из 10–15 цифр")
        return value


class FeedbackRequest(BaseModel):
    name: TrimmedName
    email: str = Field(pattern=EMAIL_PATTERN, max_length=120)
    topic: str = Field(min_length=1, max_length=40)
    message: str = Field(min_length=10, max_length=1000)


# ---------- Общие обработчики ----------

@app.exception_handler(RequestValidationError)
def validation_error_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    fields = [str(err["loc"][-1]) for err in exc.errors()]
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={"detail": f"Некорректные данные в полях: {', '.join(fields)}", "fields": fields},
    )


def current_user(request: Request) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    user = db.get_user_by_token(token) if token else None
    if not user:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Требуется вход в учётную запись")
    return user


CurrentUser = Annotated[dict, Depends(current_user)]


# ---------- Каталог ----------

@app.get("/api/genres", tags=["Каталог"], summary="Список жанров")
def get_genres() -> list[dict]:
    return db.list_genres()


@app.get("/api/books", tags=["Каталог"], summary="Список книг с фильтрами")
def get_books(
    genre: str | None = None,
    q: Annotated[str | None, Query(max_length=60)] = None,
    min_price: Annotated[int | None, Query(ge=0)] = None,
    max_price: Annotated[int | None, Query(ge=0)] = None,
    sort: Annotated[str, Query(pattern="^(title|price_asc|price_desc|year_desc)$")] = "title",
    featured: bool | None = None,
    year: Annotated[int | None, Query(ge=1, le=9999)] = None,
    binding: Annotated[str | None, Query(max_length=30)] = None,
    in_stock: bool = False,
    ids: Annotated[str | None, Query(pattern=r"^\d+(,\d+)*$")] = None,
) -> list[dict]:
    id_list = [int(x) for x in ids.split(",")] if ids else None
    return db.list_books(genre, q, min_price, max_price, sort, featured, id_list,
                         year=year, binding=binding, in_stock=in_stock)


@app.get("/api/books/{book_id}", tags=["Каталог"], summary="Одна книга по идентификатору")
def get_book(book_id: int) -> dict:
    book = db.get_book(book_id)
    if not book:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Книга не найдена")
    return book


# ---------- Учётные записи ----------

@app.post("/api/auth/register", tags=["Учётные записи"], status_code=status.HTTP_201_CREATED,
          summary="Регистрация")
def register(data: RegisterRequest, request: Request, response: Response) -> dict:
    email = data.email.lower()
    password_hash = hash_password(data.password)
    try:
        user_id = db.create_user(email, data.name, password_hash)
    except sqlite3.IntegrityError as exc:
        if exc.sqlite_errorname != "SQLITE_CONSTRAINT_UNIQUE":
            raise
        raise HTTPException(status.HTTP_409_CONFLICT, "Пользователь с таким e-mail уже есть") from exc
    start_session(request, response, user_id, password_hash)
    return {"user": {"id": user_id, "email": email, "name": data.name}}


@app.post("/api/auth/login", tags=["Учётные записи"], summary="Вход")
def login(data: LoginRequest, request: Request, response: Response) -> dict:
    user = db.get_user_by_email(data.email.lower())
    # Одинаковый ответ для неизвестного e-mail и неверного пароля
    if not user or not verify_password(data.password, user["password_hash"]):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Неверный e-mail или пароль")
    start_session(request, response, user["id"], user["password_hash"])
    return {"user": {"id": user["id"], "email": user["email"], "name": user["name"]}}


def start_session(request: Request, response: Response, user_id: int, password_hash: str) -> None:
    token = new_session_token()
    if not db.create_session(user_id, token, password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Войдите заново")
    previous = request.cookies.get(SESSION_COOKIE)
    if previous:
        db.delete_session(previous)
    response.set_cookie(
        SESSION_COOKIE, token, httponly=True, samesite="lax",
        secure=request.url.scheme == "https" or os.getenv("RENDER") == "true",
        max_age=config.SESSION_TTL_HOURS * 3600,
    )


@app.post("/api/auth/logout", tags=["Учётные записи"], summary="Выход")
def logout(request: Request, response: Response) -> dict:
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        db.delete_session(token)
    response.delete_cookie(SESSION_COOKIE)
    return {"ok": True}


@app.post("/api/auth/change-password", tags=["Учётные записи"], summary="Смена пароля")
def change_password(data: PasswordChangeRequest, user: CurrentUser, response: Response) -> dict:
    account = db.get_user_by_email(user["email"])
    if not account or not verify_password(data.current_password, account["password_hash"]):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Текущий пароль неверен")
    if data.current_password == data.new_password:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Новый пароль должен отличаться от текущего")
    if not db.change_password(user["id"], account["password_hash"], hash_password(data.new_password)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Пароль уже изменился. Войдите заново")
    response.delete_cookie(SESSION_COOKIE)
    return {"ok": True}


@app.get("/api/me", tags=["Учётные записи"], summary="Профиль текущего пользователя")
def me(user: CurrentUser) -> dict:
    return user


# ---------- «Прочитать позже» ----------

@app.get("/api/reading-list", tags=["Прочитать позже"], summary="Мой список")
def get_reading_list(user: CurrentUser) -> list[dict]:
    return db.get_reading_list(user["id"])


@app.post("/api/reading-list", tags=["Прочитать позже"], status_code=status.HTTP_201_CREATED,
          summary="Добавить книгу в список")
def add_reading_list(data: ReadingListRequest, user: CurrentUser) -> dict:
    if not db.get_book(data.book_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Книга не найдена")
    db.add_to_reading_list(user["id"], data.book_id)
    return {"ok": True}


@app.delete("/api/reading-list/{book_id}", tags=["Прочитать позже"], summary="Убрать книгу из списка")
def delete_reading_list(book_id: int, user: CurrentUser) -> dict:
    if not db.remove_from_reading_list(user["id"], book_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Этой книги нет в списке")
    return {"ok": True}


# ---------- Заказы ----------

@app.get("/api/order-policy", tags=["Заказы"], summary="Условия доставки")
def order_policy() -> dict:
    return {"delivery_price": db.DELIVERY_PRICE, "free_from": db.FREE_DELIVERY_FROM}


@app.post("/api/orders", tags=["Заказы"], status_code=status.HTTP_201_CREATED,
          summary="Оформить заказ из корзины")
def create_order(data: OrderRequest, user: CurrentUser) -> dict:
    items: dict[int, int] = {}
    for item in data.items:
        items[item.book_id] = items.get(item.book_id, 0) + item.quantity
    try:
        return db.create_order(user["id"], items, data.address, data.phone)
    except LookupError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc))
    except ValueError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc))


@app.post("/api/orders/{order_id}/cancel", tags=["Заказы"], summary="Отменить свой новый заказ")
def cancel_order(order_id: int, user: CurrentUser) -> dict:
    try:
        db.cancel_order(user["id"], order_id)
    except LookupError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status.HTTP_409_CONFLICT, str(exc)) from exc
    return {"ok": True}


@app.get("/api/orders", tags=["Заказы"], summary="Мои заказы")
def get_orders(user: CurrentUser) -> list[dict]:
    return db.list_orders(user["id"])


# ---------- Обратная связь ----------

@app.post("/api/feedback", tags=["Обратная связь"], status_code=status.HTTP_201_CREATED,
          summary="Отправить сообщение")
def send_feedback(data: FeedbackRequest) -> dict:
    feedback_id = db.save_feedback(data.name.strip(), data.email.lower(), data.topic, data.message.strip())
    return {"id": feedback_id}


@app.api_route("/api/{path:path}", methods=["GET", "POST", "PUT", "DELETE"], include_in_schema=False)
def unknown_api(path: str) -> None:
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Такого адреса в API нет")


# Статические страницы сайта; для несуществующих адресов отдаётся 404.html
app.mount("/", StaticFiles(directory=config.STATIC_DIR, html=True), name="static")
