# backend/utils/export_csv.py

import csv
from fastapi.responses import FileResponse
from ..models import Prompt

def write_prompts_to_csv(prompts, file_path='data/promptkeeper_export.csv'):
    with open(file_path, mode='w', newline='', encoding='utf-8') as csvfile:
        writer = csv.writer(csvfile)
        writer.writerow(['id', 'user', 'content', 'version', 'parent_id', 'created_at'])
        for p in prompts:
            writer.writerow([p.id, p.user, p.content, p.version, p.parent_id, p.created_at])
    return file_path
