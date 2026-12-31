"""Private, atomic local outputs shared by the expert and developer tools."""
import os
from pathlib import Path
from tempfile import NamedTemporaryFile


def write_private(target, text):
    # Create privately from the first byte; replacing also fixes old file modes.
    tmp = NamedTemporaryFile(dir=target.parent, mode='w', encoding='utf8', delete=False)
    try:
        with tmp:
            tmp.write(text)
        os.replace(tmp.name, target)
    finally:
        Path(tmp.name).unlink(missing_ok=True)
