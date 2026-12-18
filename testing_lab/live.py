"""Load the chosen project's current model before importing the experiment engine."""
from pathlib import Path
import sys
from types import ModuleType


def load_model(project):
    source = (Path(project) / "backend/ml/forecast.py").resolve(strict=True)
    # Compile the file we just read. VS Code can save twice within one timestamp tick.
    module = ModuleType("backend.ml.forecast")
    module.__file__ = str(source)
    module.__package__ = "backend.ml"
    sys.modules[module.__name__] = module
    exec(compile(source.read_bytes(), str(source), "exec"), module.__dict__)


if __name__ == "__main__":
    load_model(sys.argv.pop(1))
    from .desktop import main
    sys.exit(main())
