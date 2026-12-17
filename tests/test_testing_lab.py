from pathlib import Path
import json
import numpy as np
import pytest

from testing_lab.engine import (Scenario, PATTERNS, generate_rows, build_scenarios,
                                run_case, run_suite, report_frames, write_report, edge_checks)


def test_scenario_grid_has_162_unique_cases():
    cases = build_scenarios()
    assert len(cases) == len(set(cases)) == 162

@pytest.mark.parametrize("pattern", list(PATTERNS))
def test_generation_reproducible_and_calendar_complete(pattern):
    a = generate_rows(pattern, 90, 42)
    assert a == generate_rows(pattern, 90, 42)
    assert len(a) == 90
    assert all(isinstance(r['quantity'], int) and r['quantity'] >= 0 for r in a)
    dates = np.array([r['date'] for r in a], dtype='datetime64[D]')
    assert np.all(np.diff(dates) == np.timedelta64(1, 'D'))


def test_future_prefix_remains_identical():
    assert generate_rows('growth', 90, 42) == generate_rows('growth', 120, 42)[:90]


def test_real_model_unavailable_holdout_without_invented_metrics():
    r = run_case(Scenario('stable', 90, 30, 42))
    assert r['status'] == 'ok'
    assert not r['holdout']['available']
    assert len(r['future']) == 30
    assert r['external']['selected']['testCount'] == 30
    assert r['external']['baseline']['testCount'] == 30
    assert all(p['date'] > r['training_end'] for p in r['future'])
    assert r['external']['selected']['mae'] == round(float(np.mean([abs(p['actual']-p['predicted']) for p in r['future']])), 2)


def test_report_serializes_real_results(tmp_path):
    suite = run_suite([Scenario('seasonal',90,7,11)])
    paths = write_report(suite, tmp_path)
    assert all(p.is_file() for p in paths)
    assert json.loads((tmp_path/'results.json').read_text())['cases'][0]['status'] == 'ok'
    assert len(report_frames(suite)['Summary']) == 1
    from openpyxl import load_workbook
    workbook=load_workbook(tmp_path/'report.xlsx', read_only=True)
    assert {'Summary','Scenarios','Predictions','Edge cases','Metadata'} <= set(workbook.sheetnames)


def test_invalid_data_rejected_and_zero_metrics_undefined():
    checks = edge_checks()
    assert len(checks) >= 6
    assert all(c['passed'] for c in checks)
