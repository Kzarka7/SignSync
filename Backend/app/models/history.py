from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

ConversationType = Literal["medical", "school", "government", "other"]


# Mirrors Frontend/src/types/session.ts -> SavedSession. Messages are kept
# as plain objects (see src/types/message.ts) so new optional fields such
# as `correctedFrom` pass through without a backend change.
class SavedSession(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: str = Field(min_length=1, max_length=200)
    sessionName: str
    conversationType: ConversationType
    startedAt: str  # ISO 8601
    endedAt: str  # ISO 8601
    durationSeconds: int = Field(ge=0)
    messages: list[dict[str, Any]]
    phrasesUsed: list[str]
    avgConfidence: float | None = None


# Mirrors Frontend/src/services/signCorrections.ts -> SignCorrection.
class SignCorrection(BaseModel):
    model_config = ConfigDict(extra="allow")

    messageId: str = Field(min_length=1, max_length=200)
    sessionId: str
    predictedLabel: str
    correctedLabel: str
    confidence: float | None = None
    model: str
    recognizedAt: str
    correctedAt: str
