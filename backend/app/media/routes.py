from io import BytesIO
from pathlib import PurePath

import cloudinary.uploader
from cloudinary.exceptions import Error
from fastapi import APIRouter, Depends, HTTPException, UploadFile

from ..accounts.security import current_user
from ..config import settings

router = APIRouter(prefix="/api/media", tags=["media"], dependencies=[Depends(current_user)])
MAX_BYTES = 15 * 1024 * 1024
TYPES = {
    ".jpg": {"image/jpeg"}, ".jpeg": {"image/jpeg"}, ".png": {"image/png"},
    ".webp": {"image/webp"}, ".gif": {"image/gif"}, ".avif": {"image/avif"},
    ".pdf": {"application/pdf"}, ".txt": {"text/plain"}, ".csv": {"text/csv", "application/vnd.ms-excel"},
    ".doc": {"application/msword"}, ".docx": {"application/vnd.openxmlformats-officedocument.wordprocessingml.document"},
    ".xls": {"application/vnd.ms-excel"}, ".xlsx": {"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"},
    ".ppt": {"application/vnd.ms-powerpoint"}, ".pptx": {"application/vnd.openxmlformats-officedocument.presentationml.presentation"},
    ".zip": {"application/zip", "application/x-zip-compressed"},
    ".webm": {"audio/webm", "video/webm"}, ".ogg": {"audio/ogg", "application/ogg"},
    ".wav": {"audio/wav", "audio/x-wav", "audio/wave"}, ".mp3": {"audio/mpeg"},
    ".m4a": {"audio/mp4", "audio/x-m4a"}, ".mp4": {"audio/mp4"},
}


@router.post("/upload")
def upload(file: UploadFile):
    name = PurePath((file.filename or "").replace("\\", "/")).name
    mime = (file.content_type or "").split(";")[0].strip().lower()
    extension = PurePath(name).suffix.lower()
    if mime not in TYPES.get(extension, ()):
        raise HTTPException(415, "This file type is unsupported")
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Files must be 15 MB or smaller")
    if not data:
        raise HTTPException(400, "The selected file is empty")
    if not all((settings.cloudinary_cloud_name, settings.cloudinary_api_key, settings.cloudinary_api_secret)):
        raise HTTPException(503, "Media uploads need Cloudinary configuration")
    stream = BytesIO(data)
    stream.name = f"attachment{extension}"
    try:
        result = cloudinary.uploader.upload(
            stream, folder="private-chat", resource_type="auto", timeout=30,
            cloud_name=settings.cloudinary_cloud_name, api_key=settings.cloudinary_api_key,
            api_secret=settings.cloudinary_api_secret,
        )
    except Error:
        raise HTTPException(502, "Cloudinary could not store this file")
    return {
        "url": result["secure_url"], "public_id": result["public_id"],
        "resource_type": result["resource_type"], "format": result.get("format", extension[1:]),
        "bytes": len(data), "original_filename": name,
    }
