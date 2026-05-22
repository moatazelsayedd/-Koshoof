from fastapi import UploadFile, HTTPException, status
from PIL import Image
import io
import os
import logging

logger = logging.getLogger(__name__)

# ── Configuration ──────────────────────────────────────────────
MAX_FILE_SIZE = 2 * 1024 * 1024  # 2MB
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}

def validate_image(file: UploadFile) -> None:
    """
    Hardens image upload security by verifying:
    1. File size (Max 2MB)
    2. Extension whitelist
    3. Deep content verification (Pillow) to prevent script injection in images.
    """
    
    # ── 1. Check Extension ────────────────────────────────────
    filename = file.filename or ""
    extension = os.path.splitext(filename)[1].lower()
    if extension not in ALLOWED_EXTENSIONS:
        logger.warning(f"Validation failed: Invalid extension {extension} for file {filename}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid file extension. Allowed: {', '.join(ALLOWED_EXTENSIONS)}"
        )

    # ── 2. Check File Size ────────────────────────────────────
    # FastAPI's UploadFile calculates size during reading
    # We can check the actual size if it's already been fully read, 
    # but for a standard request we might need to seek or trust spooled file size.
    try:
        file.file.seek(0, 2)  # Seek to end
        file_size = file.file.tell()
        file.file.seek(0)      # Reset to beginning
        
        if file_size > MAX_FILE_SIZE:
            logger.warning(f"Validation failed: File {filename} exceeds size limit: {file_size} bytes")
            raise HTTPException(
                status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                detail=f"File too large. Maximum size allowed is {MAX_FILE_SIZE // (1024*1024)}MB."
            )
    except Exception as e:
        if isinstance(e, HTTPException): raise e
        # Fallback if seek is not supported (rare for SpooledTemporaryFile)
        pass

    # ── 3. Deep Content Verification (Pillow) ─────────────────
    try:
        # Read a small chunk to verify it's a valid image
        content = file.file.read()
        file.file.seek(0)  # Reset for subsequent usage by router
        
        image = Image.open(io.BytesIO(content))
        image.verify()  # Verify it's a valid image without loading entire data into memory
        
        # Double check format vs extension (optional but safer)
        if image.format.lower() not in ["jpeg", "png", "webp"]:
             raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="File content does not match allowed image formats."
            )
            
    except Exception as e:
        logger.error(f"Image validation failed: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid image file. The uploaded content is either corrupted or not a valid image."
        )
