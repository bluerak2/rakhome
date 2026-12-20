#!/usr/bin/env python3
"""락홈(RakHome) 금리·물가 자동 갱신 — 공개 자료만 수집한다(개인정보 0).

GitHub Actions(.github/workflows/update-macro.yml)가 매일 09:15 KST에 실행해서
`data/macro_latest.json`을 갱신한다. 비밀 키 없이 누구나 볼 수 있는 공개 자료만 쓴다.

지표별 출처(키 불필요):
- 기준금리  : 한국은행 「한국은행 기준금리 추이」 공식 표 (실패 시 ECOS 722Y001/M)
- 물가 상승률: OECD SDMX (한국 소비자물가 전년동월비) (실패 시 세계은행 연간)
- 예금 금리 : 한국은행 ECOS 121Y002/M 정기예금(6개월~1년 미만) 신규취급액
- 원/달러   : 한국은행 ECOS 731Y001/D 매매기준율 (실패 시 Frankfurter / ExchangeRate-API)

값을 가져오지 못한 지표는 이전 파일에 값이 있으면 그대로 두고(기준일 유지),
없으면 value=null 로 남긴다. 값을 지어내지 않는다.
"""
import argparse
import csv
import io
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))
UA = "Mozilla/5.0 (compatible; RakHomeMacroBot/1.0; +https://bluerak2.github.io/rakhome/)"
TIMEOUT = 25
ECOS_BASE = "https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/1/10"

THRESHOLDS = {"tight_cpi": 3.0, "tight_base_rate": 3.5, "easing_cpi": 2.5}
SOURCES = {
    "base_rate": "한국은행 기준금리",
    "cpi_yoy": "OECD · 한국 소비자물가 상승률(전년동월비)",
    "deposit_rate": "한국은행 ECOS · 예금은행 정기예금(6개월~1년 미만) 신규취급액",
    "usd_krw": "한국은행 ECOS · 원/미국달러 매매기준율",
}


def log(msg):
    print(f"[update-macro] {msg}", file=sys.stderr, flush=True)


def fetch(url, timeout=TIMEOUT, tries=2):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
                enc = r.headers.get_content_charset() or "utf-8"
                return raw.decode(enc, "replace")
        except Exception as e:  # noqa: BLE001
            last = e
            if i + 1 < tries:
                time.sleep(1.2)
    raise last


def fetch_json(url):
    return json.loads(fetch(url))


def month_shift(yyyymm, delta):
    y, m = int(yyyymm[:4]), int(yyyymm[4:6])
    m2 = m - 1 + delta
    y += m2 // 12
    m2 = m2 % 12 + 1
    return f"{y:04d}{m2:02d}"


def to_float(v):
    try:
        f = float(str(v).replace(",", "").strip())
        return f
    except Exception:  # noqa: BLE001
        return None


def round2(v):
    return None if v is None else round(float(v) + 1e-9, 2)


# ── 기준금리: 한국은행 공식 표 ───────────────────────────────
def base_rate_from_bok_html():
    url = "https://www.bok.or.kr/portal/singl/baseRate/list.do?dataSeCd=01&menuNo=200643"
    html = fetch(url)
    rows = []
    for m in re.finditer(r"<tr[^>]*>(.*?)</tr>", html, re.S | re.I):
        text = re.sub(r"<[^>]+>", " ", m.group(1))
        text = re.sub(r"&nbsp;", " ", text)
        text = re.sub(r"\s+", " ", text).strip()
        mm = re.search(r"(\d{4})\s+(\d{1,2})월\s+(\d{1,2})일\s+([0-9.]+)", text)
        if mm:
            y, mo, d, rate = int(mm.group(1)), int(mm.group(2)), int(mm.group(3)), to_float(mm.group(4))
            if rate is not None and 1990 <= y <= 2100:
                rows.append((f"{y:04d}-{mo:02d}-{d:02d}", rate))
    if not rows:
        raise RuntimeError("BOK 표에서 기준금리 행을 찾지 못함")
    rows.sort(key=lambda x: x[0], reverse=True)
    latest_date, latest = rows[0]
    prev = rows[1][1] if len(rows) > 1 else None
    return {"value": latest, "prev": prev, "unit": "%", "source": SOURCES["base_rate"], "as_of": latest_date}


def base_rate_from_ecos(today):
    end = today.strftime("%Y%m")
    start = month_shift(end, -8)
    url = f"{ECOS_BASE}/722Y001/M/{start}/{end}/0101000"
    d = fetch_json(url)
    rows = d.get("StatisticSearch", {}).get("row", []) if isinstance(d, dict) else []
    vals = [(r.get("TIME"), to_float(r.get("DATA_VALUE"))) for r in rows if to_float(r.get("DATA_VALUE")) is not None]
    vals.sort(key=lambda x: x[0])
    if not vals:
        raise RuntimeError("ECOS 722Y001 응답에 값 없음")
    latest_time, latest = vals[-1]
    prev = None
    for _, v in reversed(vals[:-1]):
        if abs(v - latest) > 1e-9:
            prev = v
            break
    return {"value": latest, "prev": prev, "unit": "%", "source": "한국은행 ECOS · 기준금리(월)", "as_of": f"{latest_time[:4]}-{latest_time[4:6]}"}


# ── 물가 상승률: OECD SDMX (전년동월비) ───────────────────────────────
def cpi_from_oecd(today):
    start = f"{today.year - 2}-01"
    url = ("https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL,1.0/"
           f"KOR.M.N.CPI.PA._T.N.GY?startPeriod={start}&format=csv")
    txt = fetch(url)
    rows = []
    for r in csv.DictReader(io.StringIO(txt)):
        if r.get("REF_AREA") not in (None, "", "KOR"):
            continue
        val = to_float(r.get("OBS_VALUE"))
        if val is not None and r.get("TIME_PERIOD"):
            rows.append((r["TIME_PERIOD"], val))
    rows.sort(key=lambda x: x[0])
    if not rows:
        raise RuntimeError("OECD 응답에 값 없음")
    latest_time, latest = rows[-1]
    prev = rows[-2][1] if len(rows) > 1 else None
    return {"value": round2(latest), "prev": round2(prev), "unit": "%", "source": SOURCES["cpi_yoy"], "as_of": latest_time}


def cpi_from_worldbank():
    url = "https://api.worldbank.org/v2/country/KOR/indicator/FP.CPI.TOTL.ZG?format=json&per_page=6"
    d = fetch_json(url)
    rows = [(str(x.get("date")), to_float(x.get("value"))) for x in (d[1] if isinstance(d, list) and len(d) > 1 else []) if x.get("value") is not None]
    rows = [(y, v) for y, v in rows if v is not None]
    rows.sort(key=lambda x: x[0])
    if not rows:
        raise RuntimeError("세계은행 응답에 값 없음")
    latest_year, latest = rows[-1]
    prev = rows[-2][1] if len(rows) > 1 else None
    return {"value": round2(latest), "prev": round2(prev), "unit": "%", "source": "세계은행 · 소비자물가 상승률(연간)", "as_of": latest_year}


# ── 예금 금리: 한국은행 ECOS 121Y002 (정기예금 6개월~1년 미만) ───────────────
def deposit_from_ecos(today):
    end = today.strftime("%Y%m")
    start = month_shift(end, -9)
    url = f"{ECOS_BASE}/121Y002/M/{start}/{end}/BEABAA2112"
    d = fetch_json(url)
    rows = d.get("StatisticSearch", {}).get("row", []) if isinstance(d, dict) else []
    vals = [(r.get("TIME"), to_float(r.get("DATA_VALUE"))) for r in rows if to_float(r.get("DATA_VALUE")) is not None]
    vals.sort(key=lambda x: x[0])
    if not vals:
        raise RuntimeError("ECOS 121Y002 응답에 값 없음")
    latest_time, latest = vals[-1]
    prev = vals[-2][1] if len(vals) > 1 else None
    return {"value": latest, "prev": prev, "unit": "%", "source": SOURCES["deposit_rate"], "as_of": f"{latest_time[:4]}-{latest_time[4:6]}"}


# ── 원/달러 환율: 한국은행 ECOS 731Y001 매매기준율 ───────────────
def fx_from_ecos(today):
    start = (today - timedelta(days=11)).strftime("%Y%m%d")
    end = today.strftime("%Y%m%d")
    url = f"{ECOS_BASE}/731Y001/D/{start}/{end}/0000001"
    d = fetch_json(url)
    rows = d.get("StatisticSearch", {}).get("row", []) if isinstance(d, dict) else []
    vals = [(r.get("TIME"), to_float(r.get("DATA_VALUE"))) for r in rows if to_float(r.get("DATA_VALUE")) is not None]
    vals.sort(key=lambda x: x[0])
    if not vals:
        raise RuntimeError("ECOS 731Y001 응답에 값 없음")
    latest_time, latest = vals[-1]
    prev = vals[-2][1] if len(vals) > 1 else None
    return {"value": latest, "prev": prev, "unit": "원", "source": SOURCES["usd_krw"], "as_of": f"{latest_time[:4]}-{latest_time[4:6]}-{latest_time[6:8]}"}


def fx_from_frankfurter():
    d = fetch_json("https://api.frankfurter.dev/v1/latest?base=USD&symbols=KRW")
    v = to_float((d.get("rates") or {}).get("KRW"))
    if v is None:
        raise RuntimeError("Frankfurter KRW 없음")
    return {"value": round(v, 2), "prev": None, "unit": "원", "source": "Frankfurter(ECB) · USD/KRW", "as_of": d.get("date")}


def fx_from_erapi():
    d = fetch_json("https://open.er-api.com/v6/latest/USD")
    v = to_float((d.get("rates") or {}).get("KRW"))
    if v is None:
        raise RuntimeError("ER-API KRW 없음")
    stamp = (d.get("time_last_update_utc") or "")[:16]
    try:
        dt = datetime.strptime(stamp, "%a, %d %b %Y")
        as_of = dt.strftime("%Y-%m-%d")
    except Exception:  # noqa: BLE001
        as_of = None
    return {"value": round(v, 2), "prev": None, "unit": "원", "source": "ExchangeRate-API · USD/KRW", "as_of": as_of}


def as_of_sort_key(s):
    if not s:
        return ""
    return (s + "-00")[:10]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/macro_latest.json")
    args = ap.parse_args()

    now_kst = datetime.now(KST)
    today = now_kst.date()
    updated_at = today.isoformat()
    fetched_at = now_kst.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    prev_doc = {}
    try:
        with open(args.out, encoding="utf-8") as f:
            prev_doc = json.load(f) or {}
    except Exception:  # noqa: BLE001
        prev_doc = {}
    prev_ind = prev_doc.get("indicators") if isinstance(prev_doc.get("indicators"), dict) else {}

    fetchers = {
        "base_rate": [lambda: base_rate_from_bok_html(), lambda: base_rate_from_ecos(today)],
        "cpi_yoy": [lambda: cpi_from_oecd(today), lambda: cpi_from_worldbank()],
        "deposit_rate": [lambda: deposit_from_ecos(today)],
        "usd_krw": [lambda: fx_from_ecos(today), lambda: fx_from_frankfurter(), lambda: fx_from_erapi()],
    }

    indicators = {}
    failed = []
    for key, chain in fetchers.items():
        got = None
        last_err = None
        for fn in chain:
            try:
                got = fn()
                if got and got.get("value") is not None:
                    break
            except Exception as e:  # noqa: BLE001
                last_err = e
                log(f"{key}: 시도 실패 — {e}")
                got = None
        if got and got.get("value") is not None:
            got["updated_at"] = updated_at
            indicators[key] = got
            log(f"{key}: {got['value']}{got['unit']} (기준일 {got['as_of']}) ← {got['source']}")
        else:
            failed.append(key)
            old = prev_ind.get(key) if isinstance(prev_ind.get(key), dict) else None
            if old and old.get("value") is not None:
                carried = dict(old)
                carried["updated_at"] = old.get("updated_at") or updated_at
                carried["stale"] = True
                indicators[key] = carried
                log(f"{key}: 이전 값 유지 {carried['value']} (기준일 {carried.get('as_of')}) — 이번 수집 실패: {last_err}")
            else:
                indicators[key] = {
                    "value": None, "prev": None, "unit": "%" if key in ("base_rate", "cpi_yoy", "deposit_rate") else "원",
                    "source": SOURCES[key], "as_of": None, "updated_at": updated_at,
                }
                log(f"{key}: 값을 가져오지 못해 null 로 남김 — {last_err}")

    ok_count = sum(1 for k in SOURCES if indicators.get(k, {}).get("value") is not None and not indicators[k].get("stale"))
    total = len(SOURCES)
    fetch_status = "ok" if ok_count == total else ("partial" if ok_count > 0 else "stale")

    dated = [(as_of_sort_key(indicators[k].get("as_of")), indicators[k].get("as_of")) for k in indicators if indicators[k].get("value") is not None and indicators[k].get("as_of")]
    dated.sort(key=lambda x: x[0])
    as_of = dated[-1][1] if dated else None

    doc = {
        "as_of": as_of,
        "fetched_at": fetched_at,
        "updated_at": updated_at,
        "fetch_status": fetch_status,
        "indicators": indicators,
        "thresholds": dict(THRESHOLDS),
        "benefits": [],
        "notes": "",
        "failed": failed,
        "source_note": "공개 자료 자동 수집(한국은행·OECD·세계은행·ECB/ExchangeRate-API). 개인정보 없음.",
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(doc, f, ensure_ascii=False, indent=2)
        f.write("\n")
    log(f"저장: {args.out} · fetch_status={fetch_status} · as_of={as_of} · failed={failed}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
