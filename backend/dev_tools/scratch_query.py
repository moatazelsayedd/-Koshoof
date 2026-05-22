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
    db_dir.mkdir(parents=True, exist_ok=True)
    return db_dir / "attendai.db"

def main():
    db_path = get_db_path()
    print("Database Path:", db_path)
    if not db_path.exists():
        print("Database file does not exist!")
        return
        
    conn = sqlite3.connect(str(db_path))
    cursor = conn.cursor()
    
    # Get tables
    cursor.execute("SELECT name FROM sqlite_master WHERE type='table'")
    tables = cursor.fetchall()
    print("Tables:", tables)
    
    for table_tuple in tables:
        table_name = table_tuple[0]
        try:
            cursor.execute(f"SELECT COUNT(*) FROM {table_name}")
            cnt = cursor.fetchone()[0]
            print(f"  Table: {table_name}, Row count: {cnt}")
            if table_name.lower() in ("users", "user"):
                cursor.execute(f"PRAGMA table_info({table_name})")
                cols = [c[1] for c in cursor.fetchall()]
                print(f"    Columns: {cols}")
                cursor.execute(f"SELECT id, email, role, is_active FROM {table_name}")
                rows = cursor.fetchall()
                print("    Rows:")
                for r in rows:
                    print("      ", r)
        except Exception as e:
            print(f"  Error reading {table_name}: {e}")
            
    conn.close()

if __name__ == '__main__':
    main()
