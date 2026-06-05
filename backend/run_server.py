from pathlib import Path
import shutil
import sys

from xhs_note_mvp.server import run


if __name__ == "__main__":
    config_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name("config.json")
    if not config_path.exists():
        example_path = Path(__file__).with_name("config.example.json")
        shutil.copyfile(example_path, config_path)
    run(config_path)
