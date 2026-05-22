import os
import sys
import sqlite3
from pathlib import Path

def get_db_path() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("APPDATA", Path.home()))
    else:
        base = Path.home() / ".attendai"
    db_dir = base / "AttendAI"
    return db_dir / "attendai.db"

def main():
    db_path = get_db_path()
    conn = sqlite3.connect(str(db_path))
    cursor = conn.cursor()
    cursor.execute("SELECT id, full_name, student_code, email, is_account_activated FROM students")
    rows = cursor.fetchall()
    print("Students in DB:")
    for r in rows:
        print("  ", r)
    conn.close()

if __name__ == '__main__':
    main()
