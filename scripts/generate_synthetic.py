#!/usr/bin/env python3
"""
합성 웨이퍼맵/패널맵 CSV 생성 스크립트.
numpy seed 고정 → 재실행 시 같은 CSV 생성.
실제 수업·기업 데이터는 사용하지 않음.
"""
import csv
import numpy as np

OUT_COLS = ["End time", "Lot", "Wafer id", "Bin value", "Die number", "X", "Y"]
DISP_COLS = ["End time", "Lot", "Panel id", "Bin value", "Cell number", "X", "Y"]

LOT_LIST = ["7010100", "7020200", "7030300", "7040400", "7050500", "7060600"]
DISP_LOT_LIST = ["8010100", "8020200", "8030300", "8040400", "8050500", "8060600"]

# 반도체: 타원형 다이 배치 (중심 15.5, 20.0, X반경 20.0, Y반경 17.0, margin 1.08)
# 실제 반도체 웨이퍼 데이터(964개 다이, X:1~30, Y:1~40)와 유사한 타원 형태
WAFER_XY = []
for x in range(1, 31):
    for y in range(1, 41):
        if ((x - 15.5) / 20.0) ** 2 + ((y - 20.0) / 17.0) ** 2 <= 1.08:
            WAFER_XY.append((x, y))
WAFER_XY.sort()
assert len(WAFER_XY) == 962, f"반도체 다이 수 불일치: {len(WAFER_XY)}"

# 디스플레이: 직사각형 40x24
DISP_XY = [(x, y) for x in range(1, 41) for y in range(1, 25)]
assert len(DISP_XY) == 960, f"디스플레이 셀 수 불일치: {len(DISP_XY)}"


def make_datetime(lot_index, die_index):
    base_hour = 2 + (lot_index % 12)
    minute = die_index % 60
    second = die_index % 60
    return f"2026-01-15 {base_hour:02d}:{minute:02d}:{second:02d}"


def draw_ellipse_die_numbers(wafer_xy):
    return {xy: i + 1 for i, xy in enumerate(wafer_xy)}


def wafer_base_prob(defect_bin_probs):
    bins = list(defect_bin_probs.keys())
    probs = np.array([defect_bin_probs[b] for b in bins])
    probs = probs / probs.sum()
    return bins, probs


def gen_semiconductor():
    rng = np.random.default_rng(20261207)
    die_map = draw_ellipse_die_numbers(WAFER_XY)
    cx, cy = 15.5, 20.0
    rx, ry = 20.0, 17.0

    defect_bin_probs = {15: 40, 16: 30, 20: 12, 19: 8, 18: 5, 14: 3}

    rows = []
    lot_product_counts = {
        "7010100": 24, "7020200": 6, "7030300": 24,
        "7040400": 24, "7050500": 24, "7060600": 24,
    }

    for lot in LOT_LIST:
        n_products = lot_product_counts[lot]
        for p in range(1, n_products + 1):
            wafer_id = f"SY{lot}-{p:02d}"
            for die_idx, (x, y) in enumerate(WAFER_XY):
                die_num = die_map[(x, y)]
                dist_norm = (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2) ** 0.5
                is_edge = dist_norm > 0.75
                is_center = dist_norm < 0.35

                base_rate = 0.02
                if lot == "7030300" and is_edge:
                    base_rate = 0.35
                if lot == "7030300":
                    mid_defect_wafers = {1, 5, 9, 13}
                    if p in mid_defect_wafers and is_center:
                        base_rate = 0.70

                repeat_xy = {(8, 12), (22, 30), (15, 6)}
                if (x, y) in repeat_xy:
                    base_rate = 0.95

                prob = min(base_rate, 1.0)
                if rng.random() < prob:
                    bins, probs = wafer_base_prob(defect_bin_probs)
                    bin_val = int(rng.choice(bins, p=probs))
                else:
                    bin_val = 1

                dt = make_datetime(int(lot) % 100000 % 12, die_num)
                rows.append([dt, lot, wafer_id, bin_val, die_num, x, y])
                if lot == "7060600":
                    rows.append([dt, lot, wafer_id, bin_val, die_num, x, y])

    out_path = "synthetic_wafermap_classscale.csv"
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(OUT_COLS)
        w.writerows(rows)
    return out_path, WAFER_XY


def gen_display():
    rng = np.random.default_rng(20261207 + 1000)
    defect_bin_probs = {4: 35, 5: 30, 2: 20, 3: 15}

    rows = []
    lot_product_counts = {
        "8010100": 24, "8020200": 6, "8030300": 24,
        "8040400": 24, "8050500": 24, "8060600": 24,
    }

    for lot in DISP_LOT_LIST:
        n_products = lot_product_counts[lot]
        for p in range(1, n_products + 1):
            panel_id = f"DP{lot}-{p:02d}"
            for cell_idx, (x, y) in enumerate(DISP_XY):
                cell_num = cell_idx + 1
                base_rate = 0.015
                if lot == "8030300" and 1 <= p <= 18 and y >= 20:
                    base_rate = 0.80
                if lot == "8040400" and 1 <= p <= 12 and x >= 31 and y <= 7:
                    base_rate = 0.75
                if lot == "8030300" and 19 <= p <= 24 and 14 <= x <= 27 and 8 <= y <= 15:
                    central_high_panels = {19, 20, 21, 22, 23, 24}
                    if p in central_high_panels:
                        base_rate = 0.85
                repeat_xy = {(6, 5), (27, 12), (34, 20)}
                if (x, y) in repeat_xy:
                    base_rate = 0.95

                prob = min(base_rate, 1.0)
                if rng.random() < prob:
                    bins, probs = list(defect_bin_probs.keys()), list(defect_bin_probs.values())
                    probs = np.array(probs) / sum(probs)
                    bin_val = int(rng.choice(bins, p=probs))
                else:
                    bin_val = 1

                dt = make_datetime(int(lot) % 100000 % 12, cell_num)
                rows.append([dt, lot, panel_id, bin_val, cell_num, x, y])
                if lot == "8060600":
                    rows.append([dt, lot, panel_id, bin_val, cell_num, x, y])

    out_path = "synthetic_display_classscale.csv"
    with open(out_path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(DISP_COLS)
        w.writerows(rows)
    return out_path, DISP_XY


def count_duplicates(rows):
    from collections import defaultdict
    xy_rows = defaultdict(list)
    for r in rows:
        xy = (r["X"], r["Y"])
        xy_rows[xy].append(r)
    dup_xy = {xy: len(rs) for xy, rs in xy_rows.items() if len(rs) > 1}
    return dup_xy


def write_answer(wafer_csv_path, answer_path, id_col_name, lot_col_name,
                 x_col, y_col, bin_col, xy_set):
    import csv
    import sys
    import numpy as np
    from collections import defaultdict

    rows = []
    with open(wafer_csv_path, newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            rows.append(row)

    wafer_bins = defaultdict(list)
    wafer_xy_set = defaultdict(set)
    for row in rows:
        wf = row[id_col_name]
        wafer_bins[wf].append(int(row[bin_col]))
        wafer_xy_set[wf].add((int(row[x_col]), int(row[y_col])))

    wafer_fail_rate = {}
    for wf, bins in wafer_bins.items():
        fail = sum(1 for b in bins if b != 1)
        wafer_fail_rate[wf] = fail / len(bins)

    xy_seen = set()
    unique_products = set()
    for row in rows:
        xy = (int(row[x_col]), int(row[y_col]))
        xy_seen.add(xy)
        unique_products.add(row[id_col_name])
    n_products_after_dedup = len(unique_products)

    wafer_lot = {}
    for row in rows:
        wafer_lot[row[id_col_name]] = row[lot_col_name]

    # 그리드 경계 계산
    gxmin = min(int(row[x_col]) for row in rows)
    gxmax = max(int(row[x_col]) for row in rows)
    gymin = min(int(row[y_col]) for row in rows)
    gymax = max(int(row[y_col]) for row in rows)
    cx = (gxmin + gxmax) / 2.0
    cy = (gymin + gymax) / 2.0

    lot_fr = defaultdict(list)
    for wf, fr in wafer_fail_rate.items():
        lot_fr[wafer_lot[wf]].append(fr)

    lines = []
    lines.append(f"[{wafer_csv_path}]")
    lines.append(f"제품 수(합치기 전 행 기준 XY 고유): {len(xy_seen)}")
    lines.append(f"중복 행 병합 후 제품 수: {n_products_after_dedup}")
    lines.append("")

    lines.append("=== 제품별 불량률 순위 (높은 순) ===")
    lines.append(f"{'순위':>4s} {'제품ID':<20s} {'로트':>10s} {'불량률':>8s} {'불량개수/전체':>12s} {'비고'}")
    for i, (wf, fr) in enumerate(sorted(wafer_fail_rate.items(), key=lambda x: -x[1]), 1):
        fail_count = sum(1 for b in wafer_bins[wf] if b != 1)
        total = len(wafer_bins[wf])
        lot = wafer_lot[wf]
        note = ""
        if lot == "7030300":
            note = "로트7030300"
        elif lot == "7060600":
            note = "로트7060600(중복)"
        elif lot == "8030300":
            note = "로트8030300"
        elif lot == "8040400":
            note = "로트8040400"
        elif lot == "8060600":
            note = "로트8060600(중복)"
        lines.append(f"{i:>4d} {wf:<20s} {lot:>10s} {fr:>8.4f} {fail_count:>5d}/{total:<5d} {note}")
    lines.append("")

    lines.append("=== 영역별 평균 불량률 (경계 기준) ===")
    # 분석 스크립트와 동일한 방식: 중복 제거 후 행별 fail rate grouped by zone
    seen = set()
    zone_fail = {"center": 0, "middle": 0, "edge": 0}
    zone_total = {"center": 0, "middle": 0, "edge": 0}
    for row in rows:
        xy = (int(row[x_col]), int(row[y_col]))
        key = (row[id_col_name], xy)
        if key in seen:
            continue
        seen.add(key)
        x, y = xy
        dist_to_edge = min(x - gxmin, gxmax - x, y - gymin, gymax - y)
        dist_to_center = np.hypot(x - cx, y - cy) or 1.0
        frac = dist_to_edge / dist_to_center
        if frac < 0.30:
            zone_name = "edge"
        elif frac > 0.70:
            zone_name = "center"
        else:
            zone_name = "middle"
        zone_total[zone_name] += 1
        if int(row[bin_col]) != 1:
            zone_fail[zone_name] += 1
    for zone_name in ["center", "middle", "edge"]:
        rate = zone_fail[zone_name] / zone_total[zone_name] if zone_total[zone_name] > 0 else 0.0
        lines.append(f"  {zone_name}: {zone_fail[zone_name]}/{zone_total[zone_name]} = {rate*100:.2f}%")
    lines.append("")
    lines.append("=== 로트별 평균 불량률 ===")
    for lot in sorted(lot_fr.keys()):
        fr_list = lot_fr[lot]
        lines.append(f"  로트 {lot}: {len(fr_list)}개 제품, 평균 {sum(fr_list)/len(fr_list):.4f}, 최대 {max(fr_list):.4f}, 최소 {min(fr_list):.4f}")
    lines.append("")

    lines.append("=== 심은 패턴: 반복 불량 좌표 ===")
    # 중복 행 제거 후 제품 126개 기준 계산
    seen = set()
    repeat_xy = None
    sample_wf = rows[0][id_col_name] if rows else ""
    if "SY" in sample_wf or any("SY" in k for k in list(wafer_bins.keys())[:3]):
        repeat_xy = {(8, 12), (22, 30), (15, 6)}
        lines.append(f"  예상 반복 좌표: {repeat_xy}")
        for xy in repeat_xy:
            product_defect = set()
            product_total = set()
            for row in rows:
                rx = int(row[x_col])
                ry = int(row[y_col])
                rb = int(row[bin_col])
                wf = row[id_col_name]
                if rx == xy[0] and ry == xy[1]:
                    product_total.add(wf)
                    if rb != 1:
                        product_defect.add(wf)
            total_products = len(product_total)
            defect_products = len(product_defect)
            rate = defect_products / total_products * 100 if total_products > 0 else 0
            lines.append(f"    ({xy[0]}, {xy[1]}): 불량 {defect_products}/{total_products} ({rate:.1f}%)")
    else:
        repeat_xy = {(6, 5), (27, 12), (34, 20)}
        lines.append(f"  예상 반복 좌표: {repeat_xy}")
        for xy in repeat_xy:
            product_defect = set()
            product_total = set()
            for row in rows:
                rx = int(row[x_col])
                ry = int(row[y_col])
                rb = int(row[bin_col])
                wf = row[id_col_name]
                if rx == xy[0] and ry == xy[1]:
                    product_total.add(wf)
                    if rb != 1:
                        product_defect.add(wf)
            total_products = len(product_total)
            defect_products = len(product_defect)
            rate = defect_products / total_products * 100 if total_products > 0 else 0
            lines.append(f"    ({xy[0]}, {xy[1]}): 불량 {defect_products}/{total_products} ({rate:.1f}%)")
    lines.append("")

    # 실제 ID 컬럼 값으로 디스플레이 판별 (id_col_name이 "Panel id"여도 동작)
    sample_wf2 = rows[0][id_col_name] if rows else ""
    if "DP" in sample_wf2 or any("DP" in k for k in list(wafer_bins.keys())[:3]):
        lines.append("=== 심은 패턴: 디스플레이 모서리 군집 (로트 8040400 패널 1~12, x>=31, y<=7) ===")
        edge_bins, edge_total = [], 0
        for row in rows:
            if row[lot_col_name] == "8040400":
                wf = row[id_col_name]
                p_num = int(wf.split("-")[1])
                if 1 <= p_num <= 12:
                    x, y = int(row[x_col]), int(row[y_col])
                    if x >= 31 and y <= 7:
                        edge_total += 1
                        if int(row[bin_col]) != 1:
                            edge_bins.append(row[bin_col])
        lines.append(f"  로트8040400 패널1~12 모서리(x>=31,y<=7): 전체 {edge_total}셀, 불량 {len(edge_bins)}개, 불량률 {len(edge_bins)/edge_total*100:.2f}%")
        lines.append("")

        lines.append("=== 심은 패턴: 로트 8030300 패널 19~24의 중앙 구역(x14~27, y8~15) 불량 패널 ===")
        central_zone_panels = {}
        for row in rows:
            if row[lot_col_name] == "8030300":
                wf = row[id_col_name]
                p_num = int(wf.split("-")[1])
                if 19 <= p_num <= 24:
                    x, y = int(row[x_col]), int(row[y_col])
                    if 14 <= x <= 27 and 8 <= y <= 15:
                        if wf not in central_zone_panels:
                            central_zone_panels[wf] = {"total": 0, "defect": 0}
                        central_zone_panels[wf]["total"] += 1
                        if int(row[bin_col]) != 1:
                            central_zone_panels[wf]["defect"] += 1
        for wf in sorted(central_zone_panels.keys()):
            info = central_zone_panels[wf]
            rate = info["defect"] / info["total"] * 100 if info["total"] > 0 else 0
            lines.append(f"  {wf}: 중앙 구역 {info['total']}셀 중 불량 {info['defect']}개, 불량률 {rate:.1f}%")
        lines.append("")

    # 실제 웨이퍼 ID 값으로 반도체/디스플레이 판별
    sample_wf = rows[0][id_col_name] if rows else ""
    if "SY" in sample_wf or any("SY" in k for k in list(wafer_bins.keys())[:3]):
        repeat_xy = {(8, 12), (22, 30), (15, 6)}
        lines.append("=== 심은 패턴: 반도체 로트7030300 중앙 불량 제품 (일부 웨이퍼 중앙 70%) ===")
        cx, cy = 15.5, 20.5
        rx, ry = 14.0, 13.0
        for wf, fr in sorted(wafer_fail_rate.items(), key=lambda x: -x[1]):
            lot = wafer_lot[wf]
            if lot == "7030300":
                center_fail = 0
                center_total = 0
                for row in rows:
                    if row[id_col_name] == wf:
                        x, y = int(row[x_col]), int(row[y_col])
                        if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 0.35 ** 2:
                            center_total += 1
                            if int(row[bin_col]) != 1:
                                center_fail += 1
                if center_total > 0:
                    lines.append(f"  {wf} (로트{lot}): 중앙 불량률 {center_fail}/{center_total} = {center_fail/center_total*100:.1f}%")
        lines.append("")

    with open(answer_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def main():
    sc_path, w_xy = gen_semiconductor()
    print(f"반도체 CSV 생성: {sc_path}, 행 수: {sum(1 for _ in open(sc_path)) - 1}")
    dup = count_duplicates(list(csv.DictReader(open(sc_path, newline="", encoding="utf-8"))))
    print(f"반도체 중복 XY 수: {len(dup)}, 중복 행 예시: {list(dup.items())[:3]}")
    write_answer(sc_path, "synthetic_wafermap_classscale_정답.txt",
                 "Wafer id", "Lot", "X", "Y", "Bin value", w_xy)
    print("반도체 정답표 생성 완료")

    dp_path, d_xy = gen_display()
    print(f"디스플레이 CSV 생성: {dp_path}, 행 수: {sum(1 for _ in open(dp_path)) - 1}")
    dup = count_duplicates(list(csv.DictReader(open(dp_path, newline="", encoding="utf-8"))))
    print(f"디스플레이 중복 XY 수: {len(dup)}, 중복 행 예시: {list(dup.items())[:3]}")
    write_answer(dp_path, "synthetic_display_classscale_정답.txt",
                 "Panel id", "Lot", "X", "Y", "Bin value", d_xy)
    print("디스플레이 정답표 생성 완료")


if __name__ == "__main__":
    main()