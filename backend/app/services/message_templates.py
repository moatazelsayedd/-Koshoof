import random

VERSE_POOLS = {
    "effort": [
        ("وَأَن لَّيْسَ لِلْإِنسَانِ إِلَّا مَا سَعَىٰ", "النجم", "39"),
        ("إِنَّ اللَّهَ لَا يُضَيِّعُ أَجْرَ الْمُحْسِنِينَ", "التوبة", "120"),
        ("فَإِنَّ مَعَ الْعُسْرِ يُسْرًا", "الشرح", "5"),
    ],
    "patience": [
        ("إِنَّ اللَّهَ مَعَ الصَّابِرِينَ", "البقرة", "153"),
        ("وَلَا تَيْأَسُوا مِن رَّوْحِ اللَّهِ", "يوسف", "87"),
        ("وَبَشِّرِ الصَّابِرِينَ", "البقرة", "155"),
    ],
    "knowledge": [
        ("يَرْفَعِ اللَّهُ الَّذِينَ آمَنُوا مِنكُمْ وَالَّذِينَ أُوتُوا الْعِلْمَ دَرَجَاتٍ", "المجادلة", "11"),
        ("وَقُل رَّبِّ زِدْنِي عِلْمًا", "طه", "114"),
    ],
    "gratitude": [
        ("لَئِن شَكَرْتُمْ لَأَزِيدَنَّكُمْ", "إبراهيم", "7"),
        ("وَمَا بِكُم مِّن نِّعْمَةٍ فَمِنَ اللَّهِ", "النحل", "53"),
    ],
    "comfort": [
        ("أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ", "الرعد", "28"),
        ("حَسْبُنَا اللَّهُ وَنِعْمَ الْوَكِيلُ", "آل عمران", "173"),
    ],
    "provision": [
        ("وَمَن يَتَّقِ اللَّهَ يَجْعَل لَّهُ مَخْرَجًا وَيَرْزُقْهُ مِنْ حَيْثُ لَا يَحْتَسِبُ", "الطلاق", "2-3"),
        ("وَاللَّهُ يَرْزُقُ مَن يَشَاءُ بِغَيْرِ حِسَابٍ", "البقرة", "212"),
    ],
}

def get_quran_verse(category: str) -> str:
    pool = VERSE_POOLS.get(category, VERSE_POOLS["comfort"])
    verse_text, surah, ayah = random.choice(pool)
    return f"﴿ {verse_text} ﴾\n— سورة {surah}، الآية {ayah}"


def format_msg(title: str, body: str, verse_category: str) -> str:
    verse = get_quran_verse(verse_category)
    return f"{title}\n\n{body}\n\n{verse}"

# 1. Attendance
def msg_attendance(student_name: str, course_name: str, status: str) -> tuple[str, str]:
    if status == "present":
        student_msg = format_msg(
            "✅ تسجيل حضور",
            f"عاش يا {student_name}! اتسجل حضورك في حصة {course_name} النهارده. كمل على كده!",
            "effort"
        )
        guardian_msg = format_msg(
            "✅ إشعار حضور",
            f"السلام عليكم، بنطمنك إن {student_name} حضر حصة {course_name} النهارده.",
            "gratitude"
        )
    elif status == "pending_verification":
        student_msg = format_msg(
            "⏳ حضور قيد المراجعة",
            f"يا {student_name}، حضورك في حصة {course_name} متسجل وبانتظار تأكيد الأستاذ.",
            "patience"
        )
        guardian_msg = format_msg(
            "⏳ إشعار حضور",
            f"السلام عليكم، حضور {student_name} في حصة {course_name} قيد المراجعة حالياً.",
            "comfort"
        )
    else: # absent
        student_msg = format_msg(
            "🔔 غياب مسجّل",
            f"يا {student_name}، اتسجّل غيابك النهارده في حصة {course_name}.\nلو في ظرف خاص، كلّم الأستاذ وهيتفاهموا معاك.",
            "patience"
        )
        guardian_msg = format_msg(
            "📋 إشعار غياب",
            f"السلام عليكم،\n{student_name} غاب النهارده عن حصة {course_name}.\nلو محتاج أي توضيح، تواصل مع الإدارة.",
            "patience"
        )
    return student_msg, guardian_msg


# 2. Grades
def msg_grade_added(student_name: str, course_name: str, grade_title: str, score: float, max_score: float) -> tuple[str, str]:
    percentage = (score / max_score) * 100 if max_score > 0 else 0
    if percentage >= 100:
        student_msg = format_msg(
            "🏆 درجة ممتازة!",
            f"عاش جداً يا {student_name}! قفلت {grade_title} في {course_name} وجبت {score}/{max_score}. استمر يا بطل!",
            "effort"
        )
        guardian_msg = format_msg(
            "🏆 نتيجة تفرح",
            f"السلام عليكم، حابين نبشرك إن {student_name} جاب الدرجة النهائية ({score}/{max_score}) في {grade_title} لمادة {course_name}. فخورين بيه!",
            "gratitude"
        )
    elif percentage >= 50:
        student_msg = format_msg(
            "📊 نتيجة جديدة",
            f"يا {student_name}، درجتك في {grade_title} لمادة {course_name} هي {score}/{max_score}. شد حيلك المرة الجاية عشان توصل للنهائي!",
            "knowledge"
        )
        guardian_msg = format_msg(
            "📊 إشعار بنتيجة",
            f"السلام عليكم، درجة {student_name} في {grade_title} لمادة {course_name} هي {score}/{max_score}.",
            "effort"
        )
    else:
        student_msg = format_msg(
            "⚠️ درجة محتاجة تعويض",
            f"يا {student_name}، درجتك في {grade_title} ({course_name}) هي {score}/{max_score}.\nالدرجة دي مش نهاية المطاف، الأستاذ موجود عشان يساعدك، خلينا نركز ونعوض المرة الجاية.",
            "patience"
        )
        guardian_msg = format_msg(
            "⚠️ تنبيه بمستوى الطالب",
            f"السلام عليكم، نتيجة {student_name} في {grade_title} ({course_name}) هي {score}/{max_score}.\nمحتاجين متابعة الفترة الجاية عشان نرفع المستوى، وإحنا معاه خطوة بخطوة.",
            "comfort"
        )
    return student_msg, guardian_msg


# 3. Fees
def msg_fee_reminder(student_name: str, amount: float, due_date: str, label: str) -> tuple[str, str]:
    body_label = f"\nبخصوص: {label}" if label else ""
    student_msg = format_msg(
        "💳 تذكير بمصروفات",
        f"يا {student_name}، ده تذكير لطيف بميعاد دفع المصروفات ({amount}){body_label}\nالميعاد: {due_date}\n",
        "provision"
    )
    guardian_msg = format_msg(
        "💳 تذكير بدفع مصروفات",
        f"السلام عليكم ولي أمر {student_name}،\nنفكركم بموعد دفع المصروفات المستحقة ({amount}){body_label}\nأقصى موعد: {due_date}",
        "provision"
    )
    return student_msg, guardian_msg

def msg_fee_paid(student_name: str, amount: float, label: str) -> tuple[str, str]:
    body_label = f" ({label})" if label else ""
    student_msg = format_msg(
        "✅ تم الدفع",
        f"يا {student_name}، استلمنا دفع المصروفات بنجاح بقيمة {amount}{body_label}. شكراً لالتزامك!",
        "gratitude"
    )
    guardian_msg = format_msg(
        "✅ تأكيد استلام",
        f"السلام عليكم، نؤكد استلام مصروفات {student_name} بقيمة {amount}{body_label}. شكراً لكم.",
        "provision"
    )
    return student_msg, guardian_msg


# 4. Appeals
def msg_appeal_response(student_name: str, status: str, reason: str) -> tuple[str, str]:
    body_reason = f"\nالسبب: {reason}" if reason else ""
    if status == "approved":
        student_msg = format_msg(
            "✅ قبول التظلم",
            f"يا {student_name}، الأستاذ راجع تظلمك ووافق عليه!{body_reason}",
            "knowledge"
        )
        guardian_msg = format_msg(
            "📝 تحديث بخصوص التظلم",
            f"السلام عليكم، تم مراجعة وقبول التظلم المقدم من {student_name}.{body_reason}",
            "comfort"
        )
    else:
        student_msg = format_msg(
            "❌ رد التظلم",
            f"يا {student_name}، الأستاذ راجع تظلمك وللأسف تم رفضه.{body_reason}\nمتزعلش، وعوض في الجاي!",
            "patience"
        )
        guardian_msg = format_msg(
            "📝 تحديث بخصوص التظلم",
            f"السلام عليكم، تم مراجعة التظلم المقدم من {student_name} وتم رفضه من قبل الإدارة.{body_reason}",
            "comfort"
        )
    return student_msg, guardian_msg


# 5. Password Reset
def msg_password_reset(student_name: str, reset_link: str) -> tuple[str, str]:
    student_msg = format_msg(
        "🔐 استعادة كلمة المرور",
        f"يا {student_name}، طلبنا إنك تغير الباسورد بتاعك.\n\n👉 <b><a href='{reset_link}'>اضغط هنا عشان تكتب باسورد جديد</a></b>\n\nالرابط ده شغال لمدة ساعة واحدة بس. لو مش إنت اللي طلبت كده، كبر دماغك ولا كأنك شفت حاجة.",
        "comfort"
    )
    guardian_msg = format_msg(
        "🔐 استعادة كلمة المرور",
        f"السلام عليكم ولي أمر {student_name}،\n\nبناءً على طلبكم، ده رابط عشان تغيروا كلمة المرور الخاصة بالحساب:\n\n👉 <b><a href='{reset_link}'>اضغط هنا لتغيير كلمة المرور</a></b>\n\nالرابط صالح لمدة ساعة، لو مطلبتوش التغيير تجاهلوا الرسالة تماماً.",
        "comfort"
    )
    return student_msg, guardian_msg
