"""Local, independent Streamlit interface for testing the Salestra ML engine."""
import json
import sys
from pathlib import Path
import streamlit as st
import plotly.graph_objects as go
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from testing_lab.engine import (PATTERNS, DAYS, HORIZONS, SEEDS, build_scenarios,
                                run_suite, report_frames, excel_bytes)

st.set_page_config(page_title="Salestra | Testing Lab", page_icon="🧪", layout="wide")
st.title("Salestra Testing Lab")
st.caption("Pengujian algoritma XGBoost · lingkungan lokal · data sintetis")
st.info("Lab tidak terhubung ke MongoDB. Hasil simulasi bukan bukti akurasi penjualan UMKM nyata.")

with st.sidebar:
    st.header("Konfigurasi eksperimen")
    mode=st.radio("Mode",["Cepat","Lengkap (162)","Kustom"],key="mode")
    if mode=="Kustom":
        patterns=st.multiselect("Pola penjualan",list(PATTERNS),default=list(PATTERNS),format_func=PATTERNS.get,key="patterns")
        days=st.multiselect("Hari histori",DAYS,default=[90],key="days")
        horizons=st.multiselect("Horizon (hari)",HORIZONS,default=[7],key="horizons")
        seeds=st.multiselect("Seed data",SEEDS,default=[42],key="seeds")
    elif mode=="Cepat":
        patterns,days,horizons,seeds=list(PATTERNS),[90],[7],[42]
    else:
        patterns,days,horizons,seeds=list(PATTERNS),DAYS,HORIZONS,SEEDS
    cases=build_scenarios(patterns,days,horizons,seeds)
    st.write(f"**{len(cases)} skenario**")
    run=st.button("Jalankan pengujian",type="primary",disabled=not cases,key="run",width="stretch")
    st.caption("Model diproses berurutan dengan dua thread XGBoost. Hasil baru menggantikan hasil di layar; unduh laporan sebelum menjalankan ulang.")

if run:
    bar=st.progress(0,text="Menyiapkan skenario...")
    def progress(i,total,result):
        bar.progress(i/total,text=f"{i}/{total} · {result['id']} · {result['status']}")
    st.session_state["suite"]=run_suite(cases,progress)
    st.session_state["excel"]=excel_bytes(st.session_state["suite"])
    bar.empty()

suite=st.session_state.get("suite")
if suite is None:
    st.subheader("Siap menjalankan eksperimen")
    st.write("Pilih mode dan jalankan pengujian. Bandingkan hasil holdout kronologis serta prediksi pada lanjutan data sintetis yang belum dilihat model.")
    st.table(pd.DataFrame({"Pola":PATTERNS.values(),"Karakteristik":["Relatif konsisten","Tren naik","Tren turun","Pola akhir pekan","Promosi acak","Fluktuasi dan nol"]}))
    st.stop()

frames=report_frames(suite)
all_cases=suite["cases"]
ok=[x for x in all_cases if x["status"]=="ok"]
errors=len(all_cases)-len(ok)
unavailable=sum(not x["holdout"]["available"] for x in ok)
edge_failed=sum(not x["passed"] for x in suite["edge_checks"])
m1,m2,m3,m4=st.columns(4)
m1.metric("Skenario selesai",f"{len(ok)}/{len(all_cases)}")
m2.metric("Error model",errors)
m3.metric("Holdout tidak tersedia",unavailable)
m4.metric("Durasi total",f"{suite['metadata']['elapsed_seconds']:.1f} s")
if errors or edge_failed:
    st.error(f"{errors} skenario error dan {edge_failed} validasi data gagal. Periksa tabel sebelum menarik kesimpulan.")
else:
    st.success("Semua skenario selesai tanpa error; seluruh validasi data lulus. Ini tidak berarti seluruh model lebih akurat.")
if unavailable:
    st.warning(f"{unavailable} skenario tidak memiliki blok holdout yang cukup untuk horizon tersebut. Evaluasi masa depan sintetis tetap tersedia.")

overview,detail,quality,export=st.tabs(["Ringkasan","Analisis skenario","Validasi data","Ekspor laporan"])
with overview:
    st.subheader("Perbandingan MAE masa depan sintetis")
    st.caption("Rata-rata MAE lintas seed dalam setiap kombinasi pola, periode, dan horizon. Lebih rendah lebih baik; bukan holdout internal.")
    summary=frames["Summary"]
    if not summary.empty:
        st.dataframe(summary.round(3),hide_index=True,width="stretch")
        chart=summary.copy()
        options=sorted(chart.horizon.unique())
        h=st.selectbox("Horizon grafik",options,format_func=lambda n:f"{n} hari")
        history_days=st.selectbox("Histori grafik",sorted(chart.days.unique()),format_func=lambda n:f"{n} hari")
        chart=chart[(chart.horizon==h)&(chart.days==history_days)]
        names=[PATTERNS[x] for x in chart.pattern]
        fig=go.Figure()
        for name,key,color in [("XGBoost terpilih","external_selected_mae","#26796b"),("Baseline mingguan","external_baseline_mae","#7890ad")]:
            fig.add_bar(x=names,y=chart[key],name=name,marker_color=color)
        fig.update_layout(barmode="group",yaxis_title="MAE (unit)",legend=dict(orientation="h",y=-.25),margin=dict(t=10,b=10))
        st.plotly_chart(fig,width="stretch")
    st.subheader("Hasil seluruh skenario")
    st.dataframe(frames["Scenarios"],hide_index=True,width="stretch")

with detail:
    if not ok:
        st.warning("Tidak ada skenario berhasil.")
    else:
        lookup={r["id"]:r for r in ok}
        selected=lookup[st.selectbox("Pilih skenario",list(lookup))]
        st.write(f"Model: **{selected['selected']}** · histori sampai {selected['training_end']} · {selected['elapsed_seconds']} detik")
        st.caption("Prediksi dibuat setelah model dilatih pada seluruh histori skenario. Aktual pada grafik merupakan data sintetis yang sengaja ditahan.")
        future=pd.DataFrame(selected["future"])
        fig=go.Figure()
        for key,name,color,dash in [("actual","Aktual sintetis","#8190ac","solid"),("predicted","XGBoost","#26796b","solid"),("baseline","Baseline","#b38a5d","dash")]:
            fig.add_scatter(x=future.date,y=future[key],mode="lines+markers",name=name,line=dict(color=color,dash=dash))
        fig.update_layout(yaxis_title="Unit",legend=dict(orientation="h",y=-.25),margin=dict(t=10,b=10))
        st.plotly_chart(fig,width="stretch")
        st.write("**Evaluasi data masa depan sintetis**")
        st.dataframe(pd.DataFrame(selected["external"]).T, width="stretch")
        st.write("**Holdout internal (rekursif)**")
        if selected["holdout"]["available"]:
            st.dataframe(pd.DataFrame({k:selected["holdout"][k] for k in ("original","alternative","xgboost","baseline") if k in selected["holdout"]}).T,width="stretch")
        else:
            st.warning(selected["holdout"]["reason"])
        st.write("**Konfigurasi model**")
        exp=selected["experiment"]
        if exp.get("parameters"):
            st.json(exp["parameters"])
        elif exp.get("candidates"):
            st.dataframe(pd.DataFrame([{"model":c["id"],"validation_mae":c["mae"]} for c in exp["candidates"]]),hide_index=True)
        st.write("**Feature importance (gain)**")
        st.dataframe(pd.DataFrame(selected["feature_importance"]),hide_index=True)

with quality:
    st.subheader("Validasi data")
    st.dataframe(frames["Edge cases"],hide_index=True,width="stretch")
    st.subheader("Metadata reproduksi")
    st.dataframe(frames["Metadata"],hide_index=True,width="stretch")

with export:
    st.subheader("Unduh hasil eksperimen")
    st.caption("Excel berisi ringkasan, semua skenario, prediksi harian, validasi data, dan metadata. JSON menyimpan histori dan rincian lengkap.")
    st.download_button("Unduh Excel",st.session_state["excel"],"salestra-testing-report.xlsx","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    st.download_button("Unduh CSV",frames["Scenarios"].to_csv(index=False).encode("utf-8-sig"),"salestra-scenarios.csv","text/csv")
    st.download_button("Unduh JSON",json.dumps(suite,ensure_ascii=False,allow_nan=False,indent=2),"salestra-results.json","application/json")
