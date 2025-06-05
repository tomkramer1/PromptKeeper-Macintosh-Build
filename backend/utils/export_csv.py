import csv
import os
from datetime import datetime

def write_prompts_to_csv(prompts):
    # ✅ Ensure directory exists
    export_dir = os.path.join("backend", "data")
    os.makedirs(export_dir, exist_ok=True)

    # 📄 Generate timestamped filename
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    filename = f"prompt_export_{timestamp}.csv"
    file_path = os.path.join(export_dir, filename)

    # 🚫 Handle empty prompt list
    if not prompts:
        raise ValueError("No prompts to export.")

    # ✍️ Write to CSV
    with open(file_path, mode='w', newline='', encoding='utf-8') as file:
        writer = csv.writer(file)
        writer.writerow(["id", "user", "title", "content", "created_at"])
        for p in prompts:
            writer.writerow([
                getattr(p, 'id', ''),
                getattr(p, 'user', ''),
                getattr(p, 'title', ''),
                getattr(p, 'content', ''),
                getattr(p, 'created_at', '')
            ])

    return file_path
