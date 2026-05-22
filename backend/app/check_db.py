from sqlalchemy import text
from app.database import engine
import sys

try:
    with engine.connect() as conn:
        # Check current version
        try:
            result = conn.execute(text("SELECT version_num FROM alembic_version"))
            version = result.scalar()
            print(f"Current Alembic Version: {version}")
        except Exception as e:
            print(f"Alembic version table error: {e}")

        # Check columns in students
        print("Checking students table columns...")
        result = conn.execute(text("PRAGMA table_info('students')"))
        columns = [row[1] for row in result]
        print(f"Columns in students table: {columns}")

        # Check if quizzes table exists
        result = conn.execute(text("SELECT name FROM sqlite_master WHERE type='table' AND name='quizzes'"))
        exists = result.fetchone() is not None
        print(f"Quizzes table exists: {exists}")

except Exception as e:
    print(f"Connection error: {e}")
    sys.exit(1)
