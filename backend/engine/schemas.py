from pydantic import BaseModel

class AnalyzeRequest(BaseModel):
    text: str
    stage : str = "1st Year Tier-2/3 CSE"
