from pathlib import Path
from streamlit.testing.v1 import AppTest


def test_dashboard_runs_custom_scenario():
    app=AppTest.from_file(str(Path(__file__).resolve().parents[1]/"testing_lab"/"app.py"),default_timeout=60).run()
    assert not app.exception
    app.radio(key="mode").set_value("Kustom").run()
    app.multiselect(key="patterns").set_value(["stable"]).run()
    app.multiselect(key="days").set_value([90]).run()
    app.multiselect(key="horizons").set_value([7]).run()
    app.multiselect(key="seeds").set_value([42]).run()
    app.button(key="run").click().run(timeout=60)
    assert not app.exception
    assert app.metric[0].value=="1/1"
    assert app.metric[1].value=="0"
    assert app.session_state["suite"]["cases"][0]["status"]=="ok"
