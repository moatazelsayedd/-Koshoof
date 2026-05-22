import { TKey } from "../i18n";

/**
 * Maps raw backend error detail to i18n translation keys.
 * Handles both structured errors ({ error_code, message }) and legacy plain strings.
 * If no mapping is found, returns 'err_generic'.
 */
export const mapBackendErrorToKey = (detail: any): TKey => {
  if (!detail) return 'err_generic';

  let str = '';

  // Handle array-style validation errors (FastAPI 422)
  if (Array.isArray(detail) && detail.length > 0) {
    // Usually detail[0].msg
    str = detail[0].msg || '';
  }
  // Handle structured errors: { error_code: "err_session_permission", message: "..." }
  else if (typeof detail === 'object' && detail.error_code) {
    const knownCodes: string[] = ['err_session_permission'];
    if (knownCodes.includes(detail.error_code)) {
      return detail.error_code as TKey;
    }
    return 'err_generic';
  }
  else if (typeof detail === 'string') {
    str = detail;
  }

  // 1. Course Deletion Errors
  if (str.includes('linked attendance sessions')) return 'err_course_has_sessions';
  if (str.includes('students are still enrolled')) return 'err_course_has_students';
  if (str.includes('doctors are still assigned')) return 'err_course_has_doctors';

  // 2. Doctor Deletion Errors
  if (str.includes('sessions created by them')) return 'err_doctor_has_sessions';
  if (str.includes('still assigned to') && str.includes('courses')) return 'err_doctor_has_courses';

  // 3. Admin/Generic Deletion
  if (str.includes('Cannot delete admin accounts')) return 'err_delete_admin';
  if (str.includes('linked sessions, students, or assignments')) return 'err_delete_linked';

  // 4. Session Deletion Errors
  if (str.includes('Cannot delete session') && str.includes('attendance')) return 'err_session_has_attendance';
  if (str.includes('Cannot delete an open session')) return 'err_delete_open_session';
  if (str.includes('Course not found')) return 'err_course_not_found';
  if (str.includes('Hall not found')) return 'err_hall_not_found';
  if (str.includes('Session not found')) return 'err_session_not_found';

  // 5. Session Creation Errors
  if (str.includes('already an active session')) return 'err_session_active';
  if ((str.includes('invalid reference') || str.includes('foreign key')) && !str.includes('Cannot delete session')) return 'err_invalid_reference';
  if (str.includes('only create sessions for courses you are assigned')) return 'err_doctor_not_assigned_to_course';

  // 6. Auth & Access Errors
  if (str.includes('User not found')) return 'err_user_not_found';
  if (str.includes('Only admins')) return 'err_access_denied';
  if (str.includes('Invalid email or password')) return 'invalid_credentials';
  if (str.includes('Password must be at least 8 characters')) return 'err_password_strength';

  // 7. Student Creation/Update/Deletion Errors
  if (str.includes('Student code') && (str.includes('already registered') || str.includes('already in use'))) return 'err_student_code_exists';
  if (str.includes('Email') && (str.includes('already registered') || str.includes('already in use'))) return 'err_email_exists';
  
  // If backend sent a user-friendly Arabic message, pass it through
  if (str.includes('لا يمكن حذف الطالب') || str.includes('لا يمكن مسح الطالب') || str.includes('لا يمكن حذف الطلاب') || str.includes('لا يمكن مسح الطلاب')) return str as TKey;
  
  if (str.includes('attendance history') || str.includes('enrolled in courses')) return 'err_delete_student_linked';
  
  // 8. Attendance & QR Errors
  if (str.includes('QR code has expired')) return 'qr_expired';
  if (str.includes('Session is closed') || str.includes('already closed')) return 'err_session_closed';
  if (str.includes('already recorded')) return 'already_recorded';
  if (str.includes('هذا الجهاز سجّل حضوراً بالفعل') || str.includes('device has already recorded') || str.includes('من نفس الجهاز')) return 'err_device_already_used';
  if (str.includes('Student code') && str.includes('not found')) return 'no_student_with_code';

  return 'err_generic';
};
