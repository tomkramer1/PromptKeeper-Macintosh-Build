# backend/utils/export_csv.py

import csv
import os
from datetime import datetime
from sqlalchemy.orm import Session
from backend.models import Prompt



def write_prompts_to_csv(db: Session, user_id: int = None):


    filename = f"prompt_export_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"
    path = os.path.join("backend", "data", filename)

    query = db.query(Prompt)
    if user_id:
        query = query.filter(Prompt.user_id == user_id)
    prompts = query.all()

    with open(path, mode='w', newline='') as file:
        writer = csv.writer(file)
        writer.writerow(["ID", "User", "Title", "Content", "Version", "Created At"])
        for p in prompts:
            writer.writerow([p.id, p.user, p.title, p.content, p.version, p.created_at])

    return path
