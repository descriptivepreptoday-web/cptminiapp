#!/usr/bin/env python3
"""Merge one day's channel quizzes into data/archive.json (canonical shape).

Daily refresh flow (21:20 IST, after the day's last 21:00 poll):
  1. Muse prepares the day's 14 quizzes as a JSON file: a list of
     {stem, options[5], answerIndex, explanation, optionExplanations[5],
      topic, time:"HH:00"} — options/explanations recovered from the cited
     Guidely set, per-option texts copied verbatim from the CPT Explainer
     bot's saved posts. Never invent options or explanations.
  2. Run:  python3 scripts/merge-daily-archive.py YYYY-MM-DD day.json
     This replaces that date in data/archive.json (other dates untouched).
  3. Upload the changed data/archive.json to GitHub
     (descriptivepreptoday-web/cptminiapp). Railway auto-redeploys; on boot
     the server syncs bundled archive dates into Postgres, so the new date
     appears in the app in ~1-2 minutes. No env or DB change needed.
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
ARCHIVE = ROOT / "data" / "archive.json"
TOPICS = {
    "history", "banking-tech", "abbreviations", "ms-office", "internet",
    "security", "database", "networking", "os", "memory", "programming",
    "numbers", "hardware", "emerging", "fundamentals",
}


def fail(msg):
    print(f"ERROR: {msg}", file=sys.stderr)
    sys.exit(1)


def main():
    if len(sys.argv) != 3:
        fail("usage: merge-daily-archive.py YYYY-MM-DD day.json")
    date, day_file = sys.argv[1], pathlib.Path(sys.argv[2])
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date):
        fail(f"bad date {date!r}")
    raw = json.loads(day_file.read_text(encoding="utf-8"))
    questions = raw["questions"] if isinstance(raw, dict) else raw
    if not isinstance(questions, list) or not (1 <= len(questions) <= 20):
        fail("day file must contain 1-20 questions")

    cleaned = []
    for i, q in enumerate(questions, 1):
        stem = str(q.get("stem", "")).strip()
        options = [str(o) for o in q.get("options", [])]
        answer = q.get("answerIndex")
        if not stem:
            fail(f"Q{i}: empty stem")
        if not (2 <= len(options) <= 6) or any(not o.strip() for o in options):
            fail(f"Q{i}: options must be 2-6 non-blank strings")
        if not isinstance(answer, int) or not (0 <= answer < len(options)):
            fail(f"Q{i}: answerIndex out of range")
        topic = q.get("topic", "fundamentals")
        if topic not in TOPICS:
            fail(f"Q{i}: unknown topic {topic!r}")
        entry = {
            "stem": stem,
            "options": options,
            "answerIndex": answer,
            "explanation": str(q.get("explanation", "")),
            "topic": topic,
            "time": str(q.get("time", "")),
        }
        per = q.get("optionExplanations")
        if per is not None:
            if not isinstance(per, list) or len(per) > 6:
                fail(f"Q{i}: optionExplanations must be a list of <=6 strings")
            entry["optionExplanations"] = [
                str(per[j]) if j < len(per) else "" for j in range(len(options))
            ]
            # Keep original key order: optionExplanations before topic.
            entry = {
                "stem": entry["stem"], "options": entry["options"],
                "answerIndex": entry["answerIndex"],
                "explanation": entry["explanation"],
                "optionExplanations": entry["optionExplanations"],
                "topic": entry["topic"], "time": entry["time"],
            }
        cleaned.append(entry)

    cleaned.sort(key=lambda q: q["time"])
    archive = json.loads(ARCHIVE.read_text(encoding="utf-8"))
    replaced = date in archive["days"]
    archive["days"][date] = cleaned
    archive["days"] = dict(sorted(archive["days"].items()))
    ARCHIVE.write_text(json.dumps(archive, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    total = sum(len(v) for v in archive["days"].values())
    print(f"{'REPLACED' if replaced else 'ADDED'} {date}: {len(cleaned)} questions")
    print(f"archive now: {len(archive['days'])} dates, {total} questions")
    print("Next: upload data/archive.json to GitHub; Railway redeploys and the date appears.")


if __name__ == "__main__":
    main()
