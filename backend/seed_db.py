import sys
import os
import uuid

# Ensure current directory is in sys.path for app imports
# This allows running the script from the backend/ directory
sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), ".")))

from sqlalchemy.orm import Session
from app.database import SessionLocal, engine, Base
from app.models.user import User, UserRole
from app.models.course import Course
from app.models.course_assignment import CourseAssignment, StudentCourse
from app.models.student import Student, StudentYear
from app.models.session import Session as AttendanceSession, SessionStatus
from app.models.attendance import Attendance, CheckInMethod, AttendanceStatus
from app.core.security import hash_password

def seed_data():
    """Populate the database with initial trial data."""

    # ── Security: read seed password from environment ──────────
    password = os.environ.get("SEED_PASSWORD")
    if not password:
        raise RuntimeError(
            "SEED_PASSWORD env var is required. Set it before seeding.\n"
            "  Example: set SEED_PASSWORD=MyStr0ngPass && python seed_db.py"
        )

    db = SessionLocal()
    try:
        print("---------------------------------------------------------")
        print("   SEEDING DATABASE WITH INITIAL DATA")
        print("---------------------------------------------------------")

        # 1. Create Admin
        admin_email = "admin@admin.com"
        admin = db.query(User).filter(User.email == admin_email).first()
        if not admin:
            admin = User(
                full_name="System Admin",
                email=admin_email,
                hashed_password=hash_password(password),
                role=UserRole.admin,
                is_active=True
            )
            db.add(admin)
            db.flush()
            print(f"[INFO] Created Admin: {admin_email}")
        else:
            print(f"[INFO] Admin already exists: {admin_email}")

        # 2. Create Teacher
        teacher_email = "teacher@teacher.com"
        teacher = db.query(User).filter(User.email == teacher_email).first()
        if not teacher:
            teacher = User(
                full_name="Dr. Mohamed Ahmed",
                email=teacher_email,
                hashed_password=hash_password(password),
                role=UserRole.teacher,
                is_active=True
            )
            db.add(teacher)
            db.flush()
            print(f"[INFO] Created Teacher: {teacher_email}")
        else:
            print(f"[INFO] Teacher already exists: {teacher_email}")

        # 3. Create Course
        course_code = "CS101"
        course = db.query(Course).filter(Course.code == course_code).first()
        if not course:
            course = Course(
                name="Introduction to Programming",
                code=course_code,
                semester="Fall",
                year=2026
            )
            db.add(course)
            db.flush()
            print(f"[INFO] Created Course: {course_code}")
        else:
            print(f"[INFO] Course already exists: {course_code}")

        # 4. Assign Teacher to Course
        if teacher and course:
            assignment = db.query(CourseAssignment).filter(
                CourseAssignment.user_id == teacher.id,
                CourseAssignment.course_id == course.id
            ).first()
            if not assignment:
                assignment = CourseAssignment(
                    user_id=teacher.id,
                    course_id=course.id
                )
                db.add(assignment)
                print(f"[INFO] Assigned Teacher to Course {course_code}")
            else:
                print(f"[INFO] Assignment already exists")

        # 5. Create TA
        ta_email = "ta@fci.tanta.edu.eg"
        ta = db.query(User).filter(User.email == ta_email).first()
        if not ta:
            ta = User(
                full_name="TA Ali",
                email=ta_email,
                hashed_password=hash_password(password),
                role=UserRole.ta,
                is_active=True
            )
            db.add(ta)
            db.flush()
            print(f"[INFO] Created TA: {ta_email}")

        # 6. Create Second Course
        course2_code = "CS102"
        course2 = db.query(Course).filter(Course.code == course2_code).first()
        if not course2:
            course2 = Course(
                name="Data Structures",
                code=course2_code,
                semester="Spring",
                year=2026
            )
            db.add(course2)
            db.flush()
            print(f"[INFO] Created Course: {course2_code}")

        # 7. Create 10 Students and enroll them
        students = []
        for i in range(1, 11):
            s_code = f"2026000{i}"
            student = db.query(Student).filter(Student.student_code == s_code).first()
            if not student:
                student = Student(
                    full_name=f"Student {i}",
                    student_code=s_code,
                    email=f"student{i}@student.com",
                    year=StudentYear.first
                )
                db.add(student)
                db.flush()
            students.append(student)

            # Enroll in courses
            for c in [course, course2]:
                sc = db.query(StudentCourse).filter_by(student_id=student.id, course_id=c.id).first()
                if not sc:
                    db.add(StudentCourse(student_id=student.id, course_id=c.id))

        # 8. Create Session
        session = db.query(AttendanceSession).filter_by(course_id=course.id, status=SessionStatus.closed).first()
        if not session:
            session = AttendanceSession(
                course_id=course.id,
                created_by=teacher.id,
                session_name="Lecture 1",
                status=SessionStatus.closed
            )
            db.add(session)
            db.flush()

        # 9. Create Attendance Records
        for student in students:
            att = db.query(Attendance).filter_by(student_id=student.id, session_id=session.id).first()
            if not att:
                db.add(Attendance(
                    student_id=student.id,
                    session_id=session.id,
                    status=AttendanceStatus.present,
                    check_in_method=CheckInMethod.qr,
                    trust_score=100,
                    location_verified=True
                ))

        db.commit()
        print("---------------------------------------------------------")
        print("   SUCCESS: Database seeding completed!")
        print("---------------------------------------------------------")

    except Exception as e:
        print(f"[ERROR] Seeding failed: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    seed_data()
