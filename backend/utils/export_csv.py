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
        writer.writerow(["id", "title", "content", "tags", "version", "created_at"])
        for p in prompts:
            # Handle tags properly - convert list to comma-separated string
            tags = getattr(p, 'tags', [])
            if isinstance(tags, list):
                tags_str = ", ".join(tags)
            else:
                tags_str = str(tags) if tags else ""
            
            writer.writerow([
                getattr(p, 'id', ''),
                getattr(p, 'title', ''),
                getattr(p, 'content', ''),
                tags_str,
                getattr(p, 'version', 1),
                getattr(p, 'created_at', '')
            ])

    return file_path
