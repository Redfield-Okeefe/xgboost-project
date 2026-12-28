import numpy as np
from backend.ml.forecast import train, MODEL_PARAMS, MODEL_VERSION
from research.archive.forecast_f5 import train as train_f5
from testing_lab.engine import generate_rows

def test_single_model_and_archived_replay():
    rows=generate_rows("growth",365,42)
    new=train({"rows":rows,"horizon":30})
    old=train_f5({"rows":rows,"horizon":30},legacy=True)
    assert len(old["metrics"]["experiment"]["candidates"])==3
    assert new["metrics"]["experiment"]["modelVersion"]==MODEL_VERSION
    assert new["metrics"]["experiment"]["parameters"]==MODEL_PARAMS
    assert "candidates" not in new["metrics"]["experiment"]
    assert np.mean([r["quantity"] for r in new["predictions"]])>50

def test_holdout_cannot_change_fixed_configuration():
    rows=generate_rows("decline",180,11)
    before=train({"rows":rows,"horizon":14})
    for r in rows[-30:]:
        r["quantity"]+=500
    after=train({"rows":rows,"horizon":14})
    assert before["metrics"]["experiment"]==after["metrics"]["experiment"]
