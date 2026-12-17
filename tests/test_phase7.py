import numpy as np
from backend.ml.forecast import train
from testing_lab.engine import generate_rows

def test_trend_candidate_and_legacy_replay():
    rows=generate_rows("growth",365,42)
    new=train({"rows":rows,"horizon":30})
    old=train({"rows":rows,"horizon":30},legacy=True)
    assert len(old["metrics"]["experiment"]["candidates"])==3
    assert any(c["id"]=="trend" for c in new["metrics"]["experiment"]["candidates"])
    assert np.mean([r["quantity"] for r in new["predictions"]])>50

def test_holdout_cannot_change_trend_selection():
    rows=generate_rows("decline",180,11)
    before=train({"rows":rows,"horizon":14})
    for r in rows[-30:]:
        r["quantity"]+=500
    after=train({"rows":rows,"horizon":14})
    assert before["metrics"]["experiment"]==after["metrics"]["experiment"]
