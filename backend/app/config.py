import os

DATABASE_URL = os.environ.get("DATABASE_URL", "postgresql://postgres@localhost:5432/valuedb")

# Classifier
CLAUDE_MODEL = os.environ.get("CLAUDE_MODEL", "claude-opus-5-5")
CLAUDE_EFFORT = os.environ.get("CLAUDE_EFFORT", "low")  # classification rarely needs more; raise if evals show it
PROMPT_VERSION = "task-mapper-v1"

# Entries at/above this confidence are auto-approved; below -> PENDING_APPROVAL for a human
AUTO_APPROVE_CONFIDENCE = float(os.environ.get("AUTO_APPROVE_CONFIDENCE", "0.85"))
# Guard rail: the LLM may never claim more than this many units for one event
MAX_VOLUME_PER_EVENT = float(os.environ.get("MAX_VOLUME_PER_EVENT", "500"))
MAX_ATTEMPTS = 3
