import os
import sys

# Add backend to sys.path
backend_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "backend")
sys.path.append(backend_path)

# Load env before importing other modules
from dotenv import load_dotenv
load_dotenv(os.path.join(backend_path, ".env"))

from bot.telegram_bot import build_application
from app.config import settings

def main():
    token = settings.telegram_bot_token
    if not token:
        print("Error: TELEGRAM_BOT_TOKEN not found in environment.")
        sys.exit(1)
    
    print(f"Starting Telegram Bot (Polling)...")
    app = build_application(token)
    app.run_polling(drop_pending_updates=True)

if __name__ == "__main__":
    main()
