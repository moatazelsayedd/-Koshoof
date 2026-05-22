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

db_path = get_db_path()
print(f"Database path: {db_path}")

if not db_path.exists():
    # Try looking in the local directory
    db_path = Path("attendai.db")
    print(f"Fallback to local db: {db_path}")

conn = sqlite3.connect(str(db_path))
cursor = conn.cursor()

# Get users
cursor.execute("SELECT id, full_name, email, role, is_active FROM users")
users = cursor.fetchall()
print("\n=== USERS ===")
for u in users:
    print(f"ID: {u[0]}, Name: {u[1]}, Email: {u[2]}, Role: {u[3]}, Active: {u[4]}")

conn.close()
