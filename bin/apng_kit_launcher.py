#!/usr/bin/env python3
"""apng-kit 启动器：隔离模式下自行注入源码路径，再进入 CLI。"""

import sys
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src"
sys.path.insert(0, str(SRC))

from apng_kit.cli import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())
