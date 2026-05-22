import os
import asyncio
import httpx
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

TOKEN = os.getenv("TELEGRAM_BOT_TOKEN")
API_BASE_URL = os.getenv("BACKEND_URL", "http://127.0.0.1:8000")

if not TOKEN:
    print("❌ Error: TELEGRAM_BOT_TOKEN not found in .env")
    exit(1)

# Clean token (remove quotes if present)
TOKEN = TOKEN.strip('"').strip("'")

async def run_bot():
    print(f"🤖 Telegram Bot Listener Started...")
    print(f"🔗 Connecting to backend at: {API_BASE_URL}")
    
    offset = 0
    timeout = 30
    
    async with httpx.AsyncClient(timeout=timeout + 5) as client:
        # Get bot info to verify token
        try:
            me_res = await client.get(f"https://api.telegram.org/bot{TOKEN}/getMe")
            me_data = me_res.json()
            if not me_data.get("ok"):
                print(f"❌ Invalid Token: {me_data.get('description')}")
                return
            print(f"✅ Logged in as: @{me_data['result']['username']}")
        except Exception as e:
            print(f"❌ Connection Error: {e}")
            return

        while True:
            try:
                # Poll for updates
                url = f"https://api.telegram.org/bot{TOKEN}/getUpdates?offset={offset}&timeout={timeout}"
                response = await client.get(url)
                
                if response.status_code != 200:
                    print(f"⚠️ Telegram API error: {response.status_code}")
                    await asyncio.sleep(5)
                    continue
                    
                updates = response.json().get("result", [])
                
                for update in updates:
                    offset = update["update_id"] + 1
                    
                    if "message" not in update:
                        continue
                        
                    message = update["message"]
                    chat_id = str(message["chat"]["id"])
                    text = message.get("text", "")
                    
                    if text.startswith("/start"):
                        parts = text.split()
                        if len(parts) > 1:
                            code = parts[1]
                            print(f"📩 Linking request: {code} for chat_id {chat_id}")
                            
                            # Call backend to link
                            try:
                                link_res = await client.post(
                                    f"{API_BASE_URL}/telegram/link",
                                    json={"code": code, "chat_id": chat_id}
                                )
                                
                                if link_res.status_code == 200:
                                    res_data = link_res.json()
                                    student_name = res_data.get("student", "Student")
                                    
                                    msg = (
                                        f"✅ تم ربط الحساب بنجاح!\n\n"
                                        f"مرحباً {student_name}، ستصلك الآن إشعارات الحضور والغياب والدرجات هنا مباشرة."
                                    )
                                    await client.post(f"https://api.telegram.org/bot{TOKEN}/sendMessage", json={
                                        "chat_id": chat_id,
                                        "text": msg
                                    })
                                    print(f"✅ Linked {student_name} successfully")
                                else:
                                    error_msg = link_res.json().get("detail", "Unknown error")
                                    await client.post(f"https://api.telegram.org/bot{TOKEN}/sendMessage", json={
                                        "chat_id": chat_id,
                                        "text": f"❌ خطأ في الربط: {error_msg}\nيرجى التأكد من الكود والمحاولة مرة أخرى."
                                    })
                                    print(f"❌ Backend error: {error_msg}")
                            except Exception as e:
                                print(f"❌ Failed to contact backend: {e}")
                    elif text.startswith("/unlink"):
                        print(f"🔄 Unlink request for chat_id {chat_id}")
                        try:
                            res = await client.post(
                                f"{API_BASE_URL}/telegram/unlink-chat",
                                json={"chat_id": chat_id}
                            )
                            if res.status_code == 200:
                                await client.post(f"https://api.telegram.org/bot{TOKEN}/sendMessage", json={
                                    "chat_id": chat_id,
                                    "text": "✅ تم إلغاء ربط هذا الحساب بنجاح. لن تصلك إشعارات بعد الآن."
                                })
                            else:
                                err = res.text
                                print(f"❌ Backend error during unlink: {err}")
                                await client.post(f"https://api.telegram.org/bot{TOKEN}/sendMessage", json={
                                    "chat_id": chat_id,
                                    "text": f"❌ حدث خطأ أثناء محاولة إلغاء الربط: {res.status_code}"
                                })
                        except Exception as e:
                            print(f"❌ Failed to unlink: {e}")

                    else:
                        # Welcome message without code
                        welcome = (
                            "👋 أهلاً بك في نظام الحضور الذكي!\n\n"
                            "لربط حسابك، يرجى الحصول على كود الربط من صفحتك الشخصية في لوحة التحكم، "
                            "ثم إرسال الكود هنا بالشكل التالي:\n"
                            "`/start YOUR-CODE-HERE` \n\n"
                            "لإلغاء ربط الحساب الحالي، أرسل: `/unlink`"
                        )
                        await client.post(f"https://api.telegram.org/bot{TOKEN}/sendMessage", json={
                            "chat_id": chat_id,
                            "text": welcome,
                            "parse_mode": "Markdown"
                        })
                            
            except Exception as e:
                print(f"⚠️ Loop Error: {e}")
                await asyncio.sleep(5)

if __name__ == "__main__":
    try:
        asyncio.run(run_bot())
    except KeyboardInterrupt:
        print("\n👋 Bot listener stopped.")
