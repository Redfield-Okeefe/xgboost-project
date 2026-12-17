import json
import subprocess
import sys
import pandas as pd
import pytest
from testing_lab.engine import generate_rows

def execute(tmp_path,rows):
    path=tmp_path/'data.csv'
    pd.DataFrame(rows).to_csv(path,index=False)
    return subprocess.run([sys.executable,'-m','testing_lab.desktop','--csv',str(path),'--horizon','7','--out',str(tmp_path/'out')],capture_output=True,text=True,timeout=60)

def test_csv_last_week_is_unseen_and_both_models_scored(tmp_path):
    rows=generate_rows('growth',97,42)
    result=execute(tmp_path,rows)
    assert result.returncode==0,result.stderr
    suite=json.loads((tmp_path/'out/results.json').read_text())
    c=suite['cases'][0]
    assert c['training_end']==rows[89]['date']
    assert c['future'][0]['actual']==rows[90]['quantity']
    assert all(c['external'][key]['testCount']==7 for key in ('previous','selected','baseline'))
    assert suite['metadata']['source']=='csv'
    assert 'external_previous_mae' in pd.read_csv(tmp_path/'out/scenarios.csv')
    assert (tmp_path/'out/report.xlsx').exists()

@pytest.mark.parametrize('kind',['gap','negative','short','fraction'])
def test_invalid_csv_fails_before_export(tmp_path,kind):
    rows=generate_rows('stable',105,42)
    if kind=='gap': rows.pop(100)
    if kind=='negative': rows[-1]['quantity']=-1
    if kind=='short': rows=rows[:96]
    if kind=='fraction':rows[-1]['quantity']=1.5
    result=execute(tmp_path,rows)
    assert result.returncode!=0 and 'CSV' in result.stderr
    assert not (tmp_path/'out/results.json').exists()
