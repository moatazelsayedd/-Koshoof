@echo off
TITLE Project Dependencies Installer
COLOR 0B

echo ---------------------------------------------------------
echo    STUDENT ATTENDANCE SYSTEM - INSTALLER
echo ---------------------------------------------------------
echo.

:: 0. Prerequisite Check
python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Python is not installed or not in your PATH.
    echo Please install Python from python.org and try again.
    pause
    exit /b 1
)

call npm --version >nul 2>&1
if %errorlevel% neq 0 (
    echo [ERROR] Node.js ^(npm^) is not installed or not in your PATH.
    echo Please install Node.js from nodejs.org and try again.
    pause
    exit /b 1
)

:: 1. Backend Setup
echo [1/3] Setting up Backend...
cd backend

:: Create .env if not exists
if not exist .env (
    echo [INFO] .env not found. Copying from .env.example...
    copy .env.example .env
    
    echo [INFO] Auto-generating secure keys for SECRET_KEY...
    python -c "import secrets; txt = open('.env', 'r', encoding='utf-8').read().replace('SECRET_KEY=<CHANGE_ME>', f'SECRET_KEY={secrets.token_hex(64)}'); open('.env', 'w', encoding='utf-8').write(txt)"
    
    echo ============================================================
    echo  [ACTION REQUIRED]
    echo  A new .env file has been automatically created in 'backend/'.
    echo  Security keys were auto-generated for you!
    echo.
    echo  Please open backend\.env in Notepad and replace the remaining
    echo  ^<CHANGE_ME^> with your PostgreSQL password for DATABASE_URL.
    echo ============================================================
    notepad .env
    echo Please save the .env file and close Notepad.
    pause
)

:: Create Virtual Environment
if not exist .venv\Scripts\activate.bat (
    if exist .venv (
        echo [WARNING] Corrupt or partial virtual environment found.
        echo [INFO] Attempting to repair by recreating .venv...
        rmdir /s /q .venv >nul 2>&1
        if exist .venv (
            echo [ERROR] Could not delete corrupt .venv folder.
            echo Please close all running programs and delete 'backend\.venv' manually.
            pause
            exit /b 1
        )
    )
    echo [INFO] Creating virtual environment ^(.venv^)...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create virtual environment!
        pause
        exit /b 1
    )
)

:: Install Python Dependencies
echo [INFO] Installing Python requirements...
call .venv\Scripts\activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Failed to install Python dependencies!
    echo Please check your internet connection or requirements.txt.
    pause
    exit /b 1
)

:: Create Database if not exists
echo [INFO] Ensuring database exists...
echo import os, psycopg2 > create_db.py
echo from psycopg2.extensions import ISOLATION_LEVEL_AUTOCOMMIT >> create_db.py
echo from urllib.parse import urlparse >> create_db.py
echo from dotenv import load_dotenv >> create_db.py
echo load_dotenv() >> create_db.py
echo db_url = os.getenv("DATABASE_URL") >> create_db.py
echo if not db_url or "CHANGE_ME" in db_url: >> create_db.py
echo     print("[ERROR] Please configure DATABASE_URL in .env properly.") >> create_db.py
echo     exit(1) >> create_db.py
echo result = urlparse(db_url) >> create_db.py
echo try: >> create_db.py
echo     conn = psycopg2.connect(dbname='postgres', user=result.username, password=result.password, host=result.hostname, port=result.port) >> create_db.py
echo     conn.set_isolation_level(ISOLATION_LEVEL_AUTOCOMMIT) >> create_db.py
echo     cursor = conn.cursor() >> create_db.py
echo     cursor.execute(f"SELECT 1 FROM pg_catalog.pg_database WHERE datname = '{result.path[1:]}'") >> create_db.py
echo     if not cursor.fetchone(): >> create_db.py
echo         cursor.execute(f'CREATE DATABASE "{result.path[1:]}"') >> create_db.py
echo         print(f"[INFO] Database '{result.path[1:]}' created successfully!") >> create_db.py
echo     else: >> create_db.py
echo         print(f"[INFO] Database '{result.path[1:]}' already exists.") >> create_db.py
echo     cursor.close() >> create_db.py
echo     conn.close() >> create_db.py
echo except Exception as e: >> create_db.py
echo     print(f"[ERROR] Failed to check or create database: {e}") >> create_db.py
echo     exit(1) >> create_db.py

python create_db.py
if %errorlevel% neq 0 (
    echo [ERROR] Database creation step failed. Please check your credentials in .env.
    del create_db.py
    pause
    exit /b %errorlevel%
)
del create_db.py

:: Database Migrations
echo [INFO] Running database migrations...
call .venv\Scripts\activate
python -m alembic upgrade head
if %errorlevel% neq 0 (
    echo [ERROR] Migration failed. Check logs above.
    pause
    exit /b 1
)

:: Database Seeding
echo [INFO] Ensuring schema is clean for seeding...
python -c "import os; from sqlalchemy import create_engine, text; from dotenv import load_dotenv; load_dotenv(); engine=create_engine(os.getenv('DATABASE_URL')); conn=engine.connect(); conn.execute(text('ALTER TABLE devices DROP COLUMN IF EXISTS device_secret')); conn.commit(); print('[OK] Legacy columns removed.')"

echo [INFO] Checking if seeding is needed...
python -c "import sys; from sqlalchemy import create_engine, text; from sqlalchemy.orm import sessionmaker; import os; from dotenv import load_dotenv; load_dotenv(); engine=create_engine(os.getenv('DATABASE_URL')); Session=sessionmaker(bind=engine); session=Session(); count=session.execute(text('SELECT count(*) FROM users')).scalar(); sys.exit(0 if count == 0 else 1)"
if %errorlevel% equ 0 (
    echo [INFO] Seeding database with initial data...
    echo.
    echo Enter a password for the Admin and Doctor accounts:
    set /p SEED_PASSWORD="Seed Password: "
    python seed_db.py
    if errorlevel 1 (
        echo [WARNING] Seeding failed. You may need to run it manually.
        pause
    )
    set SEED_PASSWORD=
) else if %errorlevel% equ 1 (
    echo [INFO] Users table already has data. Skipping seeding.
) else (
    echo [ERROR] Failed to check database state. Please check your credentials in .env.
    pause
)

cd ..

:: 2. Frontend Setup
echo.
echo [2/3] Setting up Frontend...
cd frontend

:: Create .env if not exists
if not exist .env (
    echo [INFO] .env not found. Copying from .env.example...
    copy .env.example .env
)

:: Install Node packages
echo [INFO] Installing Node.js packages (npm install)...
call npm install
if errorlevel 1 (
    echo [ERROR] Failed to install Node.js dependencies!
    pause
    exit /b 1
)

cd ..

:: 3. Finish
echo.
echo ---------------------------------------------------------
echo    SUCCESS: Installation completed!
echo.
echo    Next Steps:
echo    1. Ensure PostgreSQL is running and 'attendance_db' is created.
echo    2. Verify credentials in backend/.env
echo    3. Run the project using 'start_project.bat'
echo ---------------------------------------------------------
pause

