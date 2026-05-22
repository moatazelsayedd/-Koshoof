from sqlalchemy import Column, String, Integer, DateTime, func
from app.database import Base


class SeedVersion(Base):
    """Tracks which seed steps have completed to avoid re-seeding on restart."""
    __tablename__ = "seed_versions"

    id       = Column(Integer, primary_key=True, autoincrement=True)
    step     = Column(String(100), unique=True, nullable=False)
    seeded_at = Column(DateTime(timezone=True), server_default=func.now())
