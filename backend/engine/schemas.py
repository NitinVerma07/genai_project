from pydantic import BaseModel

class AnalyzeRequest(BaseModel):
    text: str
    stage: str = "1st Year Tier-2/3 CSE"
    name: str = "Student"  # <-- ADD: Optional student first/full name
    age: int | None = None  # <-- ADD: Optional student age
