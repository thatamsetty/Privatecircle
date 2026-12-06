from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext

from ..config import jwt_secret
from ..database import get_db
from .models import User

passwords = CryptContext(schemes=["bcrypt"])
bearer = OAuth2PasswordBearer(tokenUrl="/api/auth/login")


def make_token(user_id):
    return jwt.encode({
        "sub": str(user_id),
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }, jwt_secret, algorithm="HS256")


def read_claims(token):
    try:
        claims = jwt.decode(token or "", jwt_secret, algorithms=["HS256"], options={"require_exp": True})
        return int(claims["sub"]), int(claims["exp"])
    except (JWTError, KeyError, ValueError, TypeError):
        return None


def current_user(token=Depends(bearer), db=Depends(get_db)):
    claims = read_claims(token)
    user = db.get(User, claims[0]) if claims else None
    if user is None:
        raise HTTPException(401, "Please sign in again", headers={"WWW-Authenticate": "Bearer"})
    return user
