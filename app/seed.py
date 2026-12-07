"""Создание таблиц и начальное наполнение базы. Запуск: python -m app.seed"""
from . import config, db
from .security import hash_password
from .seed_data import BOOKS, GENRES


def seed() -> None:
    db.init_schema()
    with db.connect() as conn:
        conn.execute("BEGIN IMMEDIATE")
        conn.executemany("INSERT OR IGNORE INTO genres (slug, name) VALUES (?, ?)", GENRES)
        genre_ids = {row["slug"]: row["id"] for row in conn.execute("SELECT id, slug FROM genres")}
        present = {(row["title"], row["author"]) for row in conn.execute("SELECT title, author FROM books")}
        missing_books = []
        for number, (genre, title, author, year, pages, price, binding, stock,
                     featured, description) in enumerate(BOOKS, start=1):
            if (title, author) in present:
                continue
            missing_books.append((genre_ids[genre], title, author, year, pages, price, binding,
                                  stock, int(featured), f"img/covers/{number}.svg", description))
        if missing_books:
            conn.executemany(
                "INSERT INTO books (genre_id, title, author, year, pages, price, binding, stock, "
                "featured, cover, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                missing_books,
            )
            print(f"Добавлено книг: {len(missing_books)}")

    if config.DEMO_USER_EMAIL and config.DEMO_USER_PASSWORD:
        if not db.get_user_by_email(config.DEMO_USER_EMAIL):
            db.create_user(config.DEMO_USER_EMAIL, "Тестовый читатель",
                           hash_password(config.DEMO_USER_PASSWORD))
            print(f"Создана тестовая учётная запись {config.DEMO_USER_EMAIL}")


if __name__ == "__main__":
    seed()
