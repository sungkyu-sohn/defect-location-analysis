#!/usr/bin/env python3
"""
웨이퍼맵/패널맵 CSV 결정론적 분석.
컬럼: ID(Wafer id/Panel id), Lot(선택), X, Y, Bin value, 구획번호(Die number/Cell number, 선택).
PRD 기반: 불량률 0% 초과 제품 모두 출력, 우선 확인 기준(기본 10%) 이상 긴급·주의, 미만 참고,
불량 없는 제품은 개수만. 방향은 시계 표기(+Y=12시, +X=3시).
"""
import argparse
import json
import re
import sys
import numpy as np
import pandas as pd
from scipy import ndimage

# ID 컬럼 후보: 웨이퍼는 Wafer id, 패널은 Panel id
ID_CANDIDATES = ["wafer id", "waferid", "wafer_id", "wafer", "panel id", "panelid", "panel_id", "panel"]
# 구획 번호 컬럼 후보: 다이 번호는 Die number, 셀 번호는 Cell number
UNIT_CANDIDATES = ["die number", "die_number", "die", "cell number", "cell_number", "cell"]
X_CANDIDATES = ["x"]
Y_CANDIDATES = ["y"]
BIN_CANDIDATES = ["bin value", "bin", "bin_value", "binvalue"]
LOT_CANDIDATES = ["lot", "lot id", "lot_id", "lotid"]


def pick(df, key):
    """컬럼 이름 찾기(공백·대소문자 무시)."""
    low = {c.strip().lower(): c for c in df.columns}
    for cand in {
        "id": ID_CANDIDATES, "unit": UNIT_CANDIDATES,
        "x": X_CANDIDATES, "y": Y_CANDIDATES,
        "bin": BIN_CANDIDATES, "lot": LOT_CANDIDATES,
    }[key]:
        if cand in low:
            return low[cand]
    if key in ("id", "unit"):
        # 필수 아님(선택)
        return None
    sys.exit(f"필수 컬럼 '{key}'을(를) 못 찾았습니다. 실제 컬럼: {list(df.columns)}")


def mad_z(s):
    med = s.median()
    mad = (s - med).abs().median() * 1.4826
    if mad == 0:
        mad = s.std(ddof=0) or 1e-9
    return (s - med) / mad


def clock_dir(dx, dy, rmax):
    """시계 방향(+Y=12시, +X=3시). 치우침이 작을 땐 None."""
    if rmax == 0:
        return None
    ang = (np.degrees(np.arctan2(dx, dy)) + 90) % 360  # +Y=12시 기준
    names = ["12시", "1시", "2시", "3시", "4시", "5시", "6시", "7시", "8시", "9시", "10시", "11시"]
    idx = int(((ang + 15) % 360) // 30) % 12
    return names[idx]


def boundary_fraction(x, y, grid_xmin, grid_xmax, grid_ymin, grid_ymax, cx, cy):
    """
    데이터 구획의 바깥 경계 기준 가장자리/중앙 판정.
    각 점이 경계에서 얼마나 가까운지: 경계까지 최소거리 / 중심까지 거리.
    경계에 가까우면 가장자리, 경계에서 멀고 중심에 가까우면 중앙.
    """
    dx_edge = min(x - grid_xmin, grid_xmax - x)
    dy_edge = min(y - grid_ymin, grid_ymax - y)
    dist_to_edge = min(dx_edge, dy_edge)
    dist_to_center = np.hypot(x - cx, y - cy) or 1.0
    # 경계까지 거리가 중심까지 거리의 일정 비율 이하면 가장자리
    if dist_to_edge / dist_to_center < 0.30:
        return "edge"
    if dist_to_edge / dist_to_center > 0.70:
        return "center"
    return "middle"


def compass_text(dx, dy):
    """방위 텍스트(동북 등). 시계 표기와 함께 참고용으로."""
    if dx == 0 and dy == 0:
        return ""
    ang = (np.degrees(np.arctan2(dy, dx)) + 360) % 360
    if ang < 22.5:
        return "동(+X)"
    if ang < 67.5:
        return "북동"
    if ang < 112.5:
        return "북(+Y)"
    if ang < 157.5:
        return "북서"
    if ang < 202.5:
        return "서(-X)"
    if ang < 247.5:
        return "남서"
    if ang < 292.5:
        return "남(-Y)"
    if ang < 337.5:
        return "남동"
    return "동(+X)"


def clock_text(dx, dy):
    """시계 방향 텍스트. +Y=12시, +X=3시. 치우침이 매우 작으면 빈 문자열."""
    if dx == 0 and dy == 0:
        return ""
    rmax = np.hypot(dx, dy)
    if rmax == 0:
        return ""
    # arctan2(dy, dx): dy>0,dx=0 → 90도(+Y), dx>0,dy=0 → 0도(+X)
    ang = np.degrees(np.arctan2(dy, dx))
    # 시계 방향 변환: +Y(90도) → 12시(0도), +X(0도) → 3시(90도)
    ang_clock = (90 - ang) % 360
    names = ["12시", "1시", "2시", "3시", "4시", "5시", "6시", "7시", "8시", "9시", "10시", "11시"]
    idx = int(((ang_clock + 15) % 360) // 30) % 12
    # 치우침이 작으면(약한 편향) 표시 안 함
    return names[idx]


def build_anomalies(row, df_prod, repeat_pos_by_xy, repeat_xy_set, lot_mean_rates, gxmin, gxmax, gymin, gymax, cx, cy, a, n):
    """제품별 이상 징후 목록. flag_level과 무관하게 생성."""
    anomalies = []
    nf = int(row["fails"])
    if nf == 0:
        return anomalies

    # ── 군집 ──
    if row["largest_cluster"] is not None and row["largest_cluster"] >= 5 and row["cluster_p"] is not None and row["cluster_p"] <= a.cluster_p:
        # 군집 중심 찾기 (grid_fail에서 가장 큰 라벨의 중심)
        H = int(gymax - gymin + 1)
        W = int(gxmax - gxmin + 1)
        grid_fail = np.zeros((H, W), bool)
        for _, r_ in df_prod.iterrows():
            if r_["bin_int"] != 1:
                grid_fail[int(r_["y"]) - gymin, int(r_["x"]) - gxmin] = True
        st = np.ones((3, 3), int)
        from scipy import ndimage
        lab, n = ndimage.label(grid_fail, structure=st)
        if n > 0:
            sizes = np.bincount(lab.ravel())[1:]
            biggest_label = sizes.argmax() + 1
            ys, xs = np.where(lab == biggest_label)
            if len(xs) > 0:
                cluster_cx = xs.mean() + gxmin
                cluster_cy = ys.mean() + gymin
                dir_dx = cluster_cx - cx
                dir_dy = cluster_cy - cy
                dist_to_center = np.hypot(dir_dx, dir_dy)
                grid_diag = np.hypot(gxmax - gxmin, gymax - gymin)
                # 군집 중심이 제품 중심에 가까우면(거리 < 제품 크기의 20%) '중앙' 표시
                if dist_to_center < grid_diag * 0.20:
                    clock = "중앙"
                    compass = ""
                else:
                    clock = clock_text(dir_dx, dir_dy) if dist_to_center > 0 else None
                    compass = compass_text(dir_dx, dir_dy) if dist_to_center > 0 else ""
                anomalies.append(dict(
                    type="cluster",
                    text=f"군집 {int(sizes.max())}셀 (중심 X{int(cluster_cx)} Y{int(cluster_cy)}{', '+clock if clock else ''}{', '+compass if compass else ''})",
                    evidence=dict(size=int(sizes.max()), center_x=round(float(cluster_cx), 1), center_y=round(float(cluster_cy), 1),
                                  p=round(float(row["cluster_p"]), 4), clock=clock, compass=compass),
                ))

    # ── 영역 몰림 (MAD z-score 비교 방식) ──
    # df_prod에서 직접 계산하여 제품별 영역별 셀 수, 불량 수, 불량률 산출
    # 경계 기준: dist_to_edge/dist_to_center < 0.30 → edge, > 0.70 → center, 나머지 → middle
    edge_fails = edge_counts = center_fails = center_counts = middle_fails = middle_counts = 0
    for _, r_ in df_prod.iterrows():
        x, y = int(r_["x"]), int(r_["y"])
        dist_to_edge = min(x - gxmin, gxmax - x, y - gymin, gymax - y)
        dist_to_center = np.hypot(x - cx, y - cy) or 1.0
        frac = dist_to_edge / dist_to_center
        is_fail = int(r_["bin_int"]) != 1
        if frac < 0.30:
            edge_counts += 1
            if is_fail:
                edge_fails += 1
        elif frac > 0.70:
            center_counts += 1
            if is_fail:
                center_fails += 1
        else:
            middle_counts += 1
            if is_fail:
                middle_fails += 1
    # 영역별 불량률 (z-score 비교용)
    zone_fail_rate = {"가장자리": (edge_fails / edge_counts) if edge_counts else 0,
                      "중앙": (center_fails / center_counts) if center_counts else 0,
                      "중간": (middle_fails / middle_counts) if middle_counts else 0}
    zone_cell_share = {"가장자리": edge_counts / n if n else 0,
                       "중앙": center_counts / n if n else 0,
                       "중간": middle_counts / n if n else 0}
    # 각 영역별 전체 제품 분포의 평균·MAD 계산 (z-score용)
    # build_anomalies 호출 전에 전체 제품의 zone_fail_rate 분포를 계산해야 함
    # → main()에서 계산해서 build_anomalies에 전달
    # 여기서는 제품별 zone_fail_rate dict만 사용하고, z-score는 main에서 계산 후 판정
    # build_anomalies는 zone_fail_rate dict만 row에 저장하고, 실제 판정은 main에서 수행
    # (build_anomalies는 row['zone_fail_rate']만 저장, 판정은 main에서)
    # ── 방향 몰림 ──
    # 방향 이상 징후는 제거: 시계 방향 위치는 cluster 문구 안에만 남김

    # ── 반복 위치 ── (제품 개별 anomalies에서는 제외: 전체 공통 정보)
    # 반복 위치는 모든 제품에 공통으로 나타나는 정보이므로 제품별로는 의미가 적음
    # 필요하면 repeat_positions 필드에서 확인 가능

    # ── 로트 몰림 ──
    # (제품 개별 anomalies에서는 제외: 로트별 목록에서 한 번만 출력)
    # 제품에는 is_lot_biased 플래그만 추가 (로트 평균/다른 로트 평균 >= 2.0)

    return anomalies


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("csv")
    ap.add_argument("--pass-bins", default="1", help="양품 Bin 값(쉼표). 기본 1")
    ap.add_argument("--lot-regex", default=None, help="ID에서 로트를 뽑는 정규식(그룹1). Lot 컬럼이 있으면 불필요")
    ap.add_argument("--rate-z", type=float, default=3.0, help="불량률 이상 기준(MAD z)")
    ap.add_argument("--cluster-p", type=float, default=0.005, help="군집 유의수준")
    ap.add_argument("--repeat-rate", type=float, default=0.5, help="반복 불량 위치 기준(불량 제품 비율)")
    ap.add_argument("--alert-rate", type=float, default=0.10, help="우선 확인 기준(기본 0.10=10%% 미만. 이상인 제품 전부 나열")
    ap.add_argument("--perms", type=int, default=1000)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--top", type=int, default=3)
    ap.add_argument("--out", default="wafer_result.json")
    a = ap.parse_args()

    # 인코딩 판별(UTF-16 BOM, UTF-8-sig, cp949)
    raw = open(a.csv, "rb").read(4)
    enc = "utf-16" if raw[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig"
    try:
        df = pd.read_csv(a.csv, sep=None, engine="python", encoding=enc)
    except UnicodeDecodeError:
        df = pd.read_csv(a.csv, sep=None, engine="python", encoding="cp949")

    # 컬럼 매핑: ID, 구획번호(선택), X, Y, Bin, Lot(선택)
    cid = pick(df, "id")
    cunit = pick(df, "unit")  # 선택
    cx = pick(df, "x")
    cy = pick(df, "y")
    cb = pick(df, "bin")
    cl = pick(df, "lot")  # 선택

    if cid is None:
        sys.exit("ID 컬럼(Wafer id/Panel id)을 못 찾았습니다. 실제 컬럼: " + str(list(df.columns)))

    df = df.rename(columns={cid: "id", cx: "x", cy: "y", cb: "bin"})
    if cunit:
        df = df.rename(columns={cunit: "unit"})
    if cl:
        df = df.rename(columns={cl: "lot"})
    else:
        df["lot"] = "NONE"

    df = df[["id", "x", "y", "bin", "lot"] + (["unit"] if cunit else [])]
    df = df.dropna(subset=["id", "x", "y", "bin"])
    df["x"] = df["x"].astype(int)
    df["y"] = df["y"].astype(int)
    df["id"] = df["id"].astype(str)
    df["bin"] = df["bin"].astype(str).str.replace(r"\.0$", "", regex=True)

    passes = {s.strip() for s in a.pass_bins.split(",")}
    df["fail"] = ~df["bin"].isin(passes)

    # 중복 행 처리: 같은 (ID, X, Y)가 여러 번 나오면 하나로 합침(하나라도 불량이면 불량)
    # 내용이 다른 중복(같은 XYZ인데 Bin이 다름)은 오류로 보고 별도 표시
    n_raw = len(df)
    dup_check = df.groupby(["id", "x", "y"]).bin.nunique()
    n_conf = int((dup_check > 1).sum())
    if n_conf > 0:
        print(f"경고: 같은 (ID, X, Y)에 Bin 값이 다른 경우 {n_conf}곳 있음. 첫 Bin을 기준으로 처리.", file=sys.stderr)

    df = df.sort_values("fail", ascending=False, kind="stable")
    df = df.drop_duplicates(["id", "x", "y"], keep="first").sort_values(["id", "x", "y"]).reset_index(drop=True)
    n_dup = n_raw - len(df)

    # Lot 처리
    if "lot" in df.columns:
        lotmap = df.groupby("id")["lot"].first().astype(str)
    elif a.lot_regex:
        lotmap = pd.Series({
            w: (re.search(a.lot_regex, w).group(1) if re.search(a.lot_regex, w) else "UNKNOWN")
            for w in df["id"].unique()}, dtype=str)
    else:
        lotmap = pd.Series({w: "NONE" for w in df["id"].unique()}, dtype=str)
    df["lot"] = df["id"].map(lotmap)

    # 웨이퍼/패널 겹침: 같은 (X,Y)에서 반복 불량 (rows 루프 전에 계산)
    pos = df.groupby(["x", "y"]).agg(n=("fail", "size"), fails=("fail", "sum")).reset_index()
    pos["rate"] = pos.fails / pos.n
    lotrate = df.groupby(["x", "y", "lot"]).fail.mean().unstack()
    rep = pos[pos.rate >= a.repeat_rate].copy().sort_values("rate", ascending=False)
    rep["lots_high"] = [int((lotrate.loc[(r.x, r.y)] >= a.repeat_rate).sum()) for r in rep.itertuples()]
    rep["lots_total"] = lotrate.shape[1]
    repeat = rep.round(4).to_dict("records")
    # 반복 불량 좌표 집합 (방향 계산 시 제외용)
    repeat_xy_set = set()
    for r in repeat:
        repeat_xy_set.add((r["x"], r["y"]))

    # 제품별 반복 위치 정보 (어떤 제품이 해당 좌표에서 불량인지)
    repeat_pos_by_xy = {}
    for r in repeat:
        xy = (r["x"], r["y"])
        products_with_defect = set()
        for _, prow in df[df.x == xy[0]].iterrows():
            if prow["y"] == xy[1] and prow["fail"]:
                products_with_defect.add(prow["id"])
        repeat_pos_by_xy[xy] = {"rate": r["rate"], "lots_high": r["lots_high"], "lots_total": r["lots_total"],
                                 "products_with_defect": products_with_defect}

    # 로트 평균 (이상 징후용) — df 기준 (rows 루프 전)
    lot_mean_rates = df.groupby("lot")["fail"].mean().to_dict()

    # 제품별 분석
    rng = np.random.default_rng(a.seed)
    # 데이터 구획의 전체 경계
    gxmin, gxmax = df.x.min(), df.x.max()
    gymin, gymax = df.y.min(), df.y.max()
    cx, cy = (gxmin + gxmax) / 2, (gymin + gymax) / 2

    # 로트 평균 (이상 징후용) — df 기준 (rows 루프 전)
    lot_mean_rates = df.groupby("lot")["fail"].mean().to_dict()

    # 제품별 분석
    rng = np.random.default_rng(a.seed)
    st = np.ones((3, 3), int)

    def largest_cluster(grid):
        lab, n = ndimage.label(grid, structure=st)
        return int(np.bincount(lab.ravel())[1:].max()) if n else 0

    rows = []
    for pid, g in df.groupby("id", sort=True):
        g = g.copy()
        g["bin_int"] = g["bin"].astype(int)
        n = len(g)
        nf = int(g.fail.sum())
        fail_rate = nf / n

        # 경계 기준 영역 판정 (셀 비율용)
        ys = g.y.values
        xs = g.x.values
        edge_mask = np.array([boundary_fraction(x, y, gxmin, gxmax, gymin, gymax, cx, cy) == "edge"
                              for x, y in zip(xs, ys)])
        center_mask = np.array([boundary_fraction(x, y, gxmin, gxmax, gymin, gymax, cx, cy) == "center"
                                for x, y in zip(xs, ys)])
        middle_mask = ~edge_mask & ~center_mask

        # 영역별 셀 수 및 불량 수 계산
        edge_counts = int(edge_mask.sum())
        center_counts = int(center_mask.sum())
        middle_counts = int(middle_mask.sum())
        edge_fails = int((g.loc[edge_mask, "bin_int"] != 1).sum()) if edge_counts else 0
        center_fails = int((g.loc[center_mask, "bin_int"] != 1).sum()) if center_counts else 0
        middle_fails = int((g.loc[middle_mask, "bin_int"] != 1).sum()) if middle_counts else 0

        # 영역별 셀 비율 및 불량률
        zone_cell_share = {"가장자리": edge_counts / n if n else 0,
                           "중앙": center_counts / n if n else 0,
                           "중간": middle_counts / n if n else 0}
        zone_fail_rate = {"가장자리": (edge_fails / edge_counts) if edge_counts else 0,
                          "중앙": (center_fails / center_counts) if center_counts else 0,
                          "중간": (middle_fails / middle_counts) if middle_counts else 0}

        # 기존 계산 (edge_rate, center_rate, middle_rate는 compatibility 위해 유지)
        edge_rate = float(edge_mask.mean()) if n else 0.0
        center_rate = float(center_mask.mean()) if n else 0.0
        middle_rate = float(middle_mask.mean()) if n else 0.0

        # 군집 크기 (진짜 반도체/패널 그리드 위에)
        H = int(gymax - gymin + 1)
        W = int(gxmax - gxmin + 1)
        grid = np.zeros((H, W), bool)
        for x, y in zip(g.x, g.y):
            grid[int(y) - gymin, int(x) - gxmin] = True
        grid_fail = np.zeros((H, W), bool)
        for x, y in zip(g.x[g.fail.values], g.y[g.fail.values]):
            grid_fail[int(y) - gymin, int(x) - gxmin] = True

        obs = largest_cluster(grid_fail)

        # 무작위 배치 대비 군집 검정
        idx_pos = np.argwhere(grid)
        idx_fail = np.argwhere(grid_fail)
        cluster_p = 1.0
        if len(idx_fail) >= 5:
            cnt = 0
            n_pos = len(idx_pos)
            n_fail = len(idx_fail)
            for _ in range(a.perms):
                sel = rng.choice(n_pos, size=n_fail, replace=False)
                gr = np.zeros((H, W), bool)
                gr[idx_pos[sel, 0], idx_pos[sel, 1]] = True
                if largest_cluster(gr) >= obs:
                    cnt += 1
            cluster_p = (cnt + 1) / (a.perms + 1)

        # 방향(치우침) — 불량 제품들의 평균 위치 (repeat_xy_set 제외, 최소 8개)
        direction_clock = None
        direction_text = None
        if nf >= 8:
            df_fail_no_repeat = g[(g["bin_int"] != 1) & ~g.apply(lambda r: (int(r["x"]), int(r["y"])) in repeat_xy_set, axis=1)]
            nf_no_repeat = len(df_fail_no_repeat)
            if nf_no_repeat >= 8:
                fx = df_fail_no_repeat["x"].values
                fy = df_fail_no_repeat["y"].values
                vx, vy = fx.mean() - cx, fy.mean() - cy
                rmax_dir = np.hypot(vx, vy)
                if rmax_dir / np.hypot(gxmax - gxmin, gymax - gymin) > 0.12:
                    direction_clock = clock_text(vx, vy)
                    direction_text = compass_text(vx, vy)

        # 불량 Bin 분포
        top_bin = g.loc[g.fail, "bin"].value_counts().head(3).to_dict() if nf else {}

        df_prod = g
        n = len(g)
        # build_anomalies 호출 (간단한 정보만, 영역 판정은 main에서 수행)
        anomaly_list = build_anomalies(dict(id=pid, lot=lotmap.get(pid, "NONE"), dies=n, fails=nf,
                                             fail_rate=fail_rate,
                                             largest_cluster=obs, cluster_p=round(cluster_p, 4),
                                             direction_clock=direction_clock, direction_text=direction_text,
                                             top_fail_bins={str(k): int(v) for k, v in top_bin.items()}),
                                        df_prod, repeat_pos_by_xy, repeat_xy_set, lot_mean_rates,
                                        gxmin, gxmax, gymin, gymax, cx, cy, a, n)

        rows.append(dict(
            id=pid, lot=lotmap.get(pid, "NONE"), dies=n, fails=nf,
            fail_rate=fail_rate,
            zone_cell_share=zone_cell_share,
            zone_fail_rate=zone_fail_rate,
            largest_cluster=obs, cluster_p=round(cluster_p, 4),
            direction_clock=direction_clock, direction_text=direction_text,
            top_fail_bins={str(k): int(v) for k, v in top_bin.items()},
            anomalies=anomaly_list,
        ))

    W_ = pd.DataFrame(rows)

    # 영역별 불량률(zone_fail_rate)의 전체 제품 분포 계산 (MAD z-score용)
    zone_names = ["가장자리", "중앙", "중간"]
    zone_mean = {}
    zone_mad = {}
    zone_counts_map = {}
    # rows에서 각 영역별 counts/fails 집계
    for zn in zone_names:
        counts = []
        fails_list = []
        for rw in rows:
            zfr = rw.get("zone_fail_rate", {})
            zcs = rw.get("zone_cell_share", {})
            counts.append(zcs.get(zn, 0) * rw["dies"])
            fails_list.append(zfr.get(zn, 0) * zcs.get(zn, 0) * rw["dies"])
        total_counts = sum(counts)
        total_fails = sum(fails_list)
        zone_counts_map[zn] = int(total_counts)
        if total_counts > 0:
            rate = total_fails / total_counts
            zone_mean[zn] = float(rate)
            # MAD 계산 (각 제품의 zone_fail_rate 값들로)
            product_rates = [rw.get("zone_fail_rate", {}).get(zn, 0) for rw in rows if rw.get("zone_fail_rate")]
            if product_rates:
                med = np.median(product_rates)
                mad = np.median(np.abs(np.array(product_rates) - med)) * 1.4826
                zone_mad[zn] = float(mad) if mad > 0 else 1e-9
            else:
                zone_mad[zn] = 1e-9
        else:
            zone_mean[zn] = 0.0
            zone_mad[zn] = 1e-9

    # 로트 몰림 여부 (제품별 flag)
    W_["lot_bias"] = W_.apply(lambda r: lot_mean_rates.get(r.lot, 0) / max(np.mean([v for k, v in lot_mean_rates.items() if k != r.lot and k != "NONE"]), 1e-9) >= 2.0 if r.lot != "NONE" else False, axis=1)

    # 영역 몰림(zone_bias) 판정: MAD z-score 방식 (W_ 생성 후)
    for i, r in enumerate(rows):
        zfr = r.get("zone_fail_rate", {})
        zone_anomalies = []
        dies = r.get("dies", 0)
        zone_cell_share = r.get("zone_cell_share", {})
        for zn in zone_names:
            rate = zfr.get(zn, 0)
            # 제품별 해당 영역 셀 개수 = zone_cell_share * dies
            zone_cell_count = round(zone_cell_share.get(zn, 0) * dies)
            if rate > 0 and zone_cell_count >= 8:
                z_score = (rate - zone_mean[zn]) / zone_mad[zn] if zone_mad[zn] > 0 else 0
                if z_score >= a.rate_z:
                    # 실제 불량 개수 = fail_rate * zone_cell_count
                    actual_fail_count = round(rate * zone_cell_count)
                    zone_anomalies.append(dict(
                        type="zone_bias",
                        zone=zn,
                        fail_rate=round(rate, 4),
                        fail_count=actual_fail_count,
                        zone_cell_count=zone_cell_count,
                        z_score=round(z_score, 2),
                        mean=round(zone_mean[zn], 4),
                    ))
        if zone_anomalies:
            zone_texts = []
            for za in zone_anomalies:
                zone_texts.append(f"{za['zone']} 불량률 {za['fail_rate']:.1%} (불량 {za['fail_count']}개/{za['zone']} 셀 {za['zone_cell_count']}개, 다른 제품 평균 {za['mean']:.1%}, z={za['z_score']:.1f})")
            rows[i]["anomalies"].append(dict(
                type="zone_bias",
                text="영역 몰림: " + "; ".join(zone_texts),
                evidence=dict(zones=zone_anomalies),
            ))

    W_["rate_z"] = mad_z(W_.fail_rate).round(2)
    W_["flag_rate"] = W_.rate_z >= a.rate_z
    W_["flag_cluster"] = (W_.cluster_p <= a.cluster_p) & (W_.fails >= 5)
    W_["score"] = (W_.rate_z.clip(lower=0) + W_.flag_cluster * 3 + W_.flag_rate * 3).round(2)
    W_["flag_count"] = W_.flag_rate.astype(int) + W_.flag_cluster.astype(int)

    W_ = W_.sort_values(["fail_rate"], ascending=False).reset_index(drop=True)
    W_ = W_.astype(object).where(W_.notna(), None)

    # 불량률 0% 초과 제품 전부 (sorted)
    # 우선 확인 기준 이상 → 긴급·주의, 미만 → 참고, 불량 없음 → 개수만
    def flag_level(r):
        if r.fail_rate <= 0:
            return "none"
        if r.fail_rate >= a.alert_rate:
            # 긴급·주의 구분: 불량률이 기준의 2배 이상이거나, 불량률 이상과 위치 군집이
            # 모두 확인되면(flag_count 2) 긴급, 그 외 기준 이상은 주의
            if r.fail_rate >= a.alert_rate * 2 or r.flag_count >= 2:
                return "긴급"
            else:
                return "주의"
        else:
            return "참고"
    W_["flag_level"] = W_.apply(flag_level, axis=1)

    # 로트 비교
    lots = (W_.groupby("lot").agg(
        wafers=("id", "count"),
        mean_fail_rate=("fail_rate", "mean"),
        max_fail_rate=("fail_rate", "max"),
        flagged=("flag_level", lambda s: int((s != "none").sum())),
        긴급=("flag_level", lambda s: int((s == "긴급").sum())),
        주의=("flag_level", lambda s: int((s == "주의").sum())),
        참고=("flag_level", lambda s: int((s == "참고").sum())),
    ).round(4).reset_index().sort_values("mean_fail_rate", ascending=False))

    # 전체 영역별 평균 (경계 기준)
    df["zone"] = df.apply(lambda r: boundary_fraction(r.x, r.y, gxmin, gxmax, gymin, gymax, cx, cy), axis=1)
    zo = df.groupby("zone").fail.mean()
    zone_overall = {str(k): round(float(v), 4) for k, v in zo.items()}
    lot_zone = (df.groupby(["lot", "zone"]).fail.mean().unstack().round(4)
                .reset_index().to_dict("records"))

    # 불량 Bin 비중
    gb = df[df.fail]["bin"].value_counts()
    fail_bin_share = {k: round(float(v / gb.sum()), 4) for k, v in gb.head(5).items()}

    # 우선 확인 기준 이상 제품 (flag_reasons 포함)
    al = W_[W_.fail_rate.astype(float) >= a.alert_rate].sort_values("fail_rate", ascending=False)
    alert_wafers = []
    for r in al.itertuples():
        entry = dict(id=r.id, lot=r.lot, fail_rate=round(float(r.fail_rate), 6),
                     flag_level=r.flag_level,
                     zone_fail_rate=r.zone_fail_rate,
                     direction_clock=r.direction_clock, direction_text=r.direction_text,
                     largest_cluster=r.largest_cluster, cluster_p=round(float(r.cluster_p), 4))
        if r.flag_level in ("긴급", "주의"):
            reasons = []
            if r.fail_rate >= a.alert_rate:
                reasons.append(f"불량률 {r.fail_rate:.1%} (기준 {a.alert_rate:.0%})")
            if r.largest_cluster is not None and r.largest_cluster >= 5:
                reasons.append(f"군집 {r.largest_cluster}셀 (p={r.cluster_p:.4f})")
            if r.direction_clock:
                reasons.append(f"방향 {r.direction_clock}({r.direction_text})")
            if r.anomalies:
                reasons.append(f"이상 징후 {len(r.anomalies)}건: " + "; ".join(a["text"] for a in r.anomalies[:3]))
            entry["flag_reasons"] = reasons
        alert_wafers.append(entry)

    res = dict(
        alert=dict(threshold=a.alert_rate, count=len(alert_wafers), wafers=alert_wafers),
        meta=dict(raw_rows=n_raw, duplicate_rows_removed=n_dup, conflicting_positions=n_conf,
                  wafers=int(W_.shape[0]), dies=int(len(df)), positions=int(len(pos)),
                  pass_bins=sorted(passes),
                  seed=a.seed, perms=a.perms, rate_z=a.rate_z, cluster_p=a.cluster_p,
                  repeat_rate=a.repeat_rate,
                  lot_source="Lot 컬럼" if cl else ("정규식" if a.lot_regex else "없음(NONE)"),
                  grid_xmin=int(gxmin), grid_xmax=int(gxmax), grid_ymin=int(gymin), grid_ymax=int(gymax)),
        all_wafers=[dict(id=r.id, lot=r.lot, fail_rate=round(float(r.fail_rate), 6),
                         zone_cell_share=r.zone_cell_share,
                         zone_fail_rate=r.zone_fail_rate,
                         flag_level=r.flag_level, flag_count=int(r.flag_count),
                         rate_z=round(float(r.rate_z), 2),
                         largest_cluster=r.largest_cluster, cluster_p=round(float(r.cluster_p), 4),
                         direction_clock=r.direction_clock, direction_text=r.direction_text,
                         top_fail_bins=r.top_fail_bins,
                         anomalies=r.anomalies if hasattr(r, "anomalies") else [],
                         has_anomaly=bool(r.anomalies) if hasattr(r, "anomalies") else False,
                         is_lot_biased=bool(r.lot_bias) if hasattr(r, "lot_bias") else False,
                         edge_counts=r.zone_counts_map.get("가장자리", 0) if hasattr(r, "zone_counts_map") else 0,
                         center_counts=r.zone_counts_map.get("중앙", 0) if hasattr(r, "zone_counts_map") else 0,
                         middle_counts=r.zone_counts_map.get("중간", 0) if hasattr(r, "zone_counts_map") else 0)
                    for r in W_.itertuples()],
        top=[dict(id=r.id, lot=r.lot, fail_rate=round(float(r.fail_rate), 6),
                  flag_level=r.flag_level,
                  zone_fail_rate=r.zone_fail_rate,
                  direction_clock=r.direction_clock, direction_text=r.direction_text,
                  largest_cluster=r.largest_cluster, cluster_p=round(float(r.cluster_p), 4))
             for r in W_.head(a.top).itertuples()],
        flagged_wafers=int((W_.flag_count > 0).sum()),
        rate_only=W_[W_.flag_rate & ~W_.flag_cluster].id.tolist(),
        cluster_only=W_[~W_.flag_rate & W_.flag_cluster].id.tolist(),
        both=W_[W_.flag_rate & W_.flag_cluster].id.tolist(),
        lots=lots.to_dict("records"),
        lot_zone_rates=lot_zone,
        repeat_positions=dict(count=len(repeat), items=repeat[:20]),
        zone_overall=zone_overall,
        fail_bin_share=fail_bin_share,
        all_wafers_sorted=None,
        anomaly_products=[dict(id=r.id, lot=r.lot, fail_rate=round(float(r.fail_rate), 6),
                                flag_level=r.flag_level,
                                anomalies=r.anomalies if hasattr(r, "anomalies") else [],
                                is_lot_biased=bool(r.lot_bias) if hasattr(r, "lot_bias") else False)
                           for r in W_.itertuples() if (hasattr(r, "anomalies") and r.anomalies)],
        lot_bias_summary=[dict(lot=lot, mean_fail_rate=round(float(rate), 4),
                                is_biased=bool(rate / other_mean >= 2.0),
                                other_mean=round(float(other_mean), 4),
                                other_lots=other_lots)
                           for lot, rate in lot_mean_rates.items()
                           if lot != "NONE"
                           for other_lots in [[(k, v) for k, v in lot_mean_rates.items() if k != lot and k != "NONE"]]
                           for other_mean in [np.mean([v for _, v in other_lots]) if other_lots else 0]],
    )

    res["all_wafers_sorted"] = sorted(res["all_wafers"], key=lambda x: -x["fail_rate"])

    # 출력 CSV
    out_csv = a.out.rsplit(".", 1)[0] + "_wafers.csv"
    df_out = pd.DataFrame(res["all_wafers"])
    # anomalies를 문자열로 직렬화 (JSON 형태)
    df_out["anomalies_str"] = df_out["anomalies"].apply(lambda x: json.dumps(x, ensure_ascii=False) if x else "")
    df_out = df_out.drop(columns=["anomalies"])
    df_out.to_csv(out_csv, index=False, encoding="utf-8-sig")
    json.dump(res, open(a.out, "w", encoding="utf-8"), ensure_ascii=False, indent=1, default=str)

    # 콘솔 요약
    print(f"제품 {res['meta']['wafers']}개 / 다이(셀) {res['meta']['dies']}개 / 위치 {res['meta']['positions']}곳 / 로트 기준: {res['meta']['lot_source']}")
    print(f"그리드: X {res['meta']['grid_xmin']}~{res['meta']['grid_xmax']}, Y {res['meta']['grid_ymin']}~{res['meta']['grid_ymax']}")
    print(f"원본 {n_raw}행 → 중복 {n_dup}행 제거, 불량/양품 충돌 위치 {n_conf}곳(불량 처리)")
    print(f"불량률 0% 초과 제품: {res['meta']['wafers']}개, 우선 확인 기준 {a.alert_rate:.0%} 이상: {len(alert_wafers)}개")
    print(f"긴급: {int((W_.flag_level == '긴급').sum())}개, 주의: {int((W_.flag_level == '주의').sum())}개, 참고: {int((W_.flag_level == '참고').sum())}개")
    if alert_wafers:
        print(f"우선 확인(제품, 불량률, 판정한 이유):")
        for w_ in alert_wafers:
            reasons = []
            if w_['fail_rate'] >= 0.10:
                reasons.append(f"불량률 {w_['fail_rate']:.1%}")
            if w_['largest_cluster'] >= 5:
                reasons.append(f"최대 군집 {w_['largest_cluster']}개")
            if w_['direction_clock']:
                reasons.append(f"방향 {w_['direction_clock']}({w_['direction_text']})")
            print(f"  - {w_['id']} (로트 {w_['lot']}) 불량률 {w_['fail_rate']:.1%} / zone_fail_rate {w_['zone_fail_rate']} / 방향 {w_['direction_clock']}({w_['direction_text']})")
    print(f"반복 불량 위치 {len(repeat)}곳 (기준 {a.repeat_rate:.0%}):", end=" ")
    print([(r['x'], r['y'], round(r['rate'], 2), f"{r['lots_high']}/{r['lots_total']}로트") for r in repeat[:5]])
    print("영역별 평균 불량률:", zone_overall)
    print("상위 불량 Bin 비중:", fail_bin_share)
    print("로트별:", [(r['lot'], r['wafers'], round(r['mean_fail_rate'], 4), int(r['긴급']), int(r['주의']), int(r['참고'])) for r in lots.to_dict('records')])
    print("저장:", a.out)


if __name__ == "__main__":
    main()
